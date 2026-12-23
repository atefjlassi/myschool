package com.myschool.finance.internal.service;

import static com.myschool.finance.FinanceAuditActions.DISCOUNT_RULE_UPDATED;
import static com.myschool.finance.FinanceAuditActions.FEE_CREATED;
import static com.myschool.finance.FinanceAuditActions.FEE_DELETED;
import static com.myschool.finance.FinanceAuditActions.FEE_PLAN_CREATED;
import static com.myschool.finance.FinanceAuditActions.FEE_PLAN_UPDATED;
import static com.myschool.finance.FinanceAuditActions.FEE_STOPPED;
import static com.myschool.finance.FinanceAuditActions.FEE_UPDATED;
import static com.myschool.finance.FinanceAuditActions.TARGET_FEE_PLAN;

import com.myschool.academic.AcademicStructureApi;
import com.myschool.academic.AcademicYearRef;
import com.myschool.academic.OfferedLevelRef;
import com.myschool.academic.TermRef;
import com.myschool.api.model.DiscountRulesInput;
import com.myschool.api.model.DiscountRulesRequest;
import com.myschool.api.model.DiscountValue;
import com.myschool.api.model.FeeCreateRequest;
import com.myschool.api.model.FeeInput;
import com.myschool.api.model.FeePeriodInput;
import com.myschool.api.model.FeePlanChangeEffect;
import com.myschool.api.model.FeePlanChangePreviewRequest;
import com.myschool.api.model.FeePlanCreateRequest;
import com.myschool.api.model.FeePlanCreated;
import com.myschool.api.model.FeePlanMonthRequest;
import com.myschool.api.model.FeePlanUpdateRequest;
import com.myschool.api.model.FeePriceInput;
import com.myschool.api.model.FeeReplaceRequest;
import com.myschool.api.model.SiblingDiscountRule;
import com.myschool.finance.internal.domain.DiscountRule;
import com.myschool.finance.internal.domain.DiscountRuleRepository;
import com.myschool.finance.internal.domain.DiscountRuleType;
import com.myschool.finance.internal.domain.Fee;
import com.myschool.finance.internal.domain.FeeKind;
import com.myschool.finance.internal.domain.FeePeriod;
import com.myschool.finance.internal.domain.FeePeriodRepository;
import com.myschool.finance.internal.domain.FeePlan;
import com.myschool.finance.internal.domain.FeePlanRepository;
import com.myschool.finance.internal.domain.FeePlanStatus;
import com.myschool.finance.internal.domain.FeePrice;
import com.myschool.finance.internal.domain.FeePriceRepository;
import com.myschool.finance.internal.domain.FeeRepository;
import com.myschool.finance.internal.domain.FeeRhythm;
import com.myschool.finance.internal.domain.InstallmentStore;
import com.myschool.finance.internal.domain.SchoolServiceRepository;
import com.myschool.finance.internal.service.StudentFeeEngine.PlanEffect;
import com.myschool.platform.EstablishmentApi;
import com.myschool.shared.audit.AuditEntry;
import com.myschool.shared.audit.AuditLog;
import com.myschool.shared.persistence.DataIntegrity;
import com.myschool.shared.persistence.ReferenceProbe;
import com.myschool.shared.persistence.Transactions;
import com.myschool.shared.tenant.TenantContext;
import com.myschool.shared.web.ApiProblem.FieldError;
import com.myschool.shared.web.ApiProblemException;
import com.myschool.shared.web.FieldValidationException;
import com.myschool.shared.web.ProblemCodes;
import jakarta.persistence.EntityManager;
import jakarta.persistence.LockModeType;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.function.BiFunction;
import java.util.function.Function;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import lombok.RequiredArgsConstructor;
import org.jspecify.annotations.Nullable;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

/**
 * Fee plan of an establishment for a school year: fees, prices, automatic discounts (F-104 AC-1..AC-11,
 * AC-24, AC-27). The controller checks the establishment scope. Every change locks the plan row and bumps its
 * version; in an active plan it also changes the installments of the students, in the same transaction.
 */
@Service
@RequiredArgsConstructor
public class FeePlanService {

    static final int MAX_FEES = 40;
    static final short DEFAULT_DUE_DAY = 5;
    static final String UNIQUE_PLAN = "uq_fee_plan_year";
    static final String UNIQUE_SERVICE = "uq_fee_plan_service";
    static final List<Integer> CHILD_RANKS = List.of(2, 3, 4);

    private final FeePlanRepository planRepository;
    private final FeeRepository feeRepository;
    private final FeePeriodRepository periodRepository;
    private final FeePriceRepository priceRepository;
    private final DiscountRuleRepository ruleRepository;
    private final SchoolServiceRepository serviceRepository;
    private final FeePlanTemplates templates;
    private final FeePlanViews views;
    private final AcademicStructureApi academic;
    private final EstablishmentApi establishmentApi;
    private final ReferenceProbe referenceProbe;
    private final Transactions transactions;
    private final TenantContext tenantContext;
    private final AuditLog auditLog;
    private final EntityManager entityManager;
    private final StudentFeeEngine engine;
    private final InstallmentStore installmentStore;

    public com.myschool.api.model.FeePlan get(UUID establishmentId, UUID academicYearId) {
        return transactions.readOnly(() -> {
            AcademicYearRef year = requireYear(establishmentId, academicYearId);
            return views.plan(find(year), year);
        });
    }

    /** AC-1, AC-8: a draft with the usual fees, or copied from another plan. */
    public FeePlanCreated create(UUID establishmentId, UUID academicYearId, FeePlanCreateRequest request) {
        return auditLog.guard(
                entry(FEE_PLAN_CREATED, null),
                () -> transactions.inTransaction(() -> {
                    AcademicYearRef year = requireOpenYear(establishmentId, academicYearId);
                    if (planRepository
                            .findByEstablishmentIdAndAcademicYearId(establishmentId, academicYearId)
                            .isPresent()) {
                        throw ApiProblemException.conflict(ProblemCodes.FEE_PLAN_ALREADY_EXISTS);
                    }
                    FeePlan source = request.getCopyFrom() == null ? null : templates.source(request.getCopyFrom());
                    FeePlan plan;
                    try {
                        plan = planRepository.saveAndFlush(FeePlan.builder()
                                .establishmentId(establishmentId)
                                .academicYearId(academicYearId)
                                .status(FeePlanStatus.DRAFT)
                                .billingStartMonth(year.startDate().withDayOfMonth(1))
                                .dueDay(source == null ? DEFAULT_DUE_DAY : source.getDueDay())
                                .build());
                    } catch (DataIntegrityViolationException e) {
                        if (DataIntegrity.isUniqueViolation(e, UNIQUE_PLAN)) {
                            throw ApiProblemException.conflict(ProblemCodes.FEE_PLAN_ALREADY_EXISTS);
                        }
                        throw e;
                    }
                    List<String> notCopied =
                            source == null ? templates.usualFees(plan, year) : templates.copy(source, plan, year);
                    auditLog.record(entry(FEE_PLAN_CREATED, plan.getId()));
                    return new FeePlanCreated().plan(views.plan(plan, year)).notCopied(notCopied);
                }));
    }

    /** AC-3, AC-5. */
    public com.myschool.api.model.FeePlan update(
            UUID establishmentId, UUID academicYearId, FeePlanUpdateRequest request, Set<String> present) {
        return change(establishmentId, academicYearId, request.getVersion(), FEE_PLAN_UPDATED, (plan, year) -> {
            List<FieldError> errors = new ArrayList<>();
            if (present.contains("billingStartMonth") && request.getBillingStartMonth() == null) {
                errors.add(new FieldError("billingStartMonth", ProblemCodes.VALIDATION_REQUIRED));
            }
            if (present.contains("dueDay") && request.getDueDay() == null) {
                errors.add(new FieldError("dueDay", ProblemCodes.VALIDATION_REQUIRED));
            }
            throwIfAny(errors);
            if (request.getBillingStartMonth() != null) {
                LocalDate start = FeePeriods.parse(request.getBillingStartMonth())
                        .filter(FeePeriods.months(year)::contains)
                        .map(month -> month.atDay(1))
                        .orElseThrow(() ->
                                new FieldValidationException("billingStartMonth", ProblemCodes.FEE_MONTH_INVALID));
                if (!start.equals(plan.getBillingStartMonth())) {
                    requireDraft(plan);
                    plan.setBillingStartMonth(start);
                }
            }
            if (request.getDueDay() != null
                    && request.getDueDay() != plan.getDueDay().intValue()) {
                plan.setDueDay(request.getDueDay().shortValue());
                moveDueDates(plan, year);
                entityManager.flush();
                installmentStore.moveDueDates(plan.getId(), views.today());
            }
            return PlanEffect.NONE;
        });
    }

    /** AC-1..AC-3, AC-11. */
    public com.myschool.api.model.FeePlan addFee(UUID establishmentId, UUID academicYearId, FeeCreateRequest request) {
        return change(
                establishmentId,
                academicYearId,
                request.getVersion(),
                FEE_CREATED,
                (plan, year) -> add(plan, year, request.getFee(), request.getFromMonth()));
    }

    private PlanEffect add(FeePlan plan, AcademicYearRef year, FeeInput input, @Nullable String fromMonth) {
        LocalDate from = fromMonth(plan, year, fromMonth, true);
        List<Fee> fees = feeRepository.findByFeePlanIdOrderBySortOrderAscIdAsc(plan.getId());
        if (fees.size() >= MAX_FEES) {
            throw ApiProblemException.conflict(ProblemCodes.COLLECTION_LIMIT_EXCEEDED);
        }
        CheckedFee checked = check(input, plan, year);
        Fee fee = Fee.builder()
                .feePlanId(plan.getId())
                .academicYearId(plan.getAcademicYearId())
                .sortOrder(fees.isEmpty() ? 1 : fees.getLast().getSortOrder() + 1)
                .build();
        apply(fee, checked);
        // AC-24: discounts are on tuition unless the school says otherwise
        fee.setSiblingDiscount(fee.getKind() == FeeKind.TUITION);
        fee.setStaffDiscount(fee.getKind() == FeeKind.TUITION);
        save(fee);
        savePeriods(fee, checked.periods());
        checked.prices().forEach((levelId, amount) -> priceRepository.save(price(fee, levelId, amount, from)));
        if (fee.getKind() == FeeKind.TUITION) {
            ruleRepository
                    .findByFeePlanIdOrderByFromMonthAscTypeAscChildRankAsc(plan.getId())
                    .forEach(rule -> {
                        rule.setFeeIds(Stream.concat(rule.getFeeIds().stream(), Stream.of(fee.getId()))
                                .toList());
                        ruleRepository.save(rule);
                    });
        }
        return engine.planChanged(
                plan,
                from,
                Set.of(fee.getId()),
                checked.prices().keySet().stream()
                        .collect(Collectors.toMap(Function.identity(), level -> LocalDate.MAX)));
    }

    /** AC-2, AC-3, AC-10: everything in a draft; names and prices, from a month, in an active plan. */
    public com.myschool.api.model.FeePlan replaceFee(
            UUID establishmentId, UUID academicYearId, UUID feeId, FeeReplaceRequest request) {
        return change(
                establishmentId,
                academicYearId,
                request.getVersion(),
                FEE_UPDATED,
                (plan, year) -> replace(plan, year, feeId, request.getFee(), request.getFromMonth()));
    }

    private PlanEffect replace(
            FeePlan plan, AcademicYearRef year, UUID feeId, FeeInput input, @Nullable String fromMonth) {
        Fee fee = findFee(plan, feeId);
        CheckedFee checked = check(input, plan, year);
        List<FeePrice> prices = priceRepository.findByFeeIdInOrderByFromMonthAsc(List.of(feeId));
        if (plan.getStatus() == FeePlanStatus.DRAFT) {
            apply(fee, checked);
            save(fee);
            periodRepository.deleteAllInBatch(periodRepository.findByFeeIdInOrderByStartDateAsc(List.of(feeId)));
            savePeriods(fee, checked.periods());
            priceRepository.deleteAllInBatch(prices);
            LocalDate from = year.startDate().withDayOfMonth(1);
            checked.prices().forEach((levelId, amount) -> priceRepository.save(price(fee, levelId, amount, from)));
            return PlanEffect.NONE;
        }
        requireSameShape(fee, checked);
        fee.setNameFr(checked.nameFr());
        fee.setNameAr(checked.nameAr());
        save(fee);
        LocalDate from = changePrices(plan, year, fee, prices, checked.prices(), fromMonth);
        return from == null
                ? PlanEffect.NONE
                : engine.planChanged(
                        plan,
                        from,
                        Set.of(feeId),
                        newPrices(prices, checked.prices().keySet(), from));
    }

    /** AC-11: later periods are cancelled, the fee stays for what is due. */
    public com.myschool.api.model.FeePlan stopFee(
            UUID establishmentId, UUID academicYearId, UUID feeId, FeePlanMonthRequest request) {
        return change(
                establishmentId,
                academicYearId,
                request.getVersion(),
                FEE_STOPPED,
                (plan, year) -> stop(plan, year, feeId, request.getFromMonth()));
    }

    private PlanEffect stop(FeePlan plan, AcademicYearRef year, UUID feeId, String fromMonth) {
        requireActive(plan);
        Fee fee = findFee(plan, feeId);
        LocalDate from = fromMonth(plan, year, fromMonth, true);
        if (fee.getStoppedFrom() != null && from.isAfter(fee.getStoppedFrom())) {
            // the months between were cancelled: a stopped fee does not start again
            throw new FieldValidationException("fromMonth", ProblemCodes.FEE_MONTH_INVALID);
        }
        fee.setStoppedFrom(from);
        save(fee);
        return engine.planChanged(plan, from, Set.of(feeId), Map.of());
    }

    /** Levels whose price now starts earlier than before the change, or for the first time. */
    private static Map<UUID, LocalDate> newPrices(List<FeePrice> before, Set<UUID> levels, LocalDate from) {
        Map<UUID, List<FeePrice>> known = before.stream().collect(Collectors.groupingBy(FeePrice::getOfferedLevelId));
        return levels.stream()
                .collect(Collectors.toMap(
                        Function.identity(),
                        level -> EffectiveValues.first(known.getOrDefault(level, List.of()))
                                .map(FeePrice::getFromMonth)
                                .orElse(LocalDate.MAX)))
                .entrySet()
                .stream()
                .filter(entry -> entry.getValue().isAfter(from))
                .collect(Collectors.toMap(Map.Entry::getKey, Map.Entry::getValue));
    }

    /** AC-10: exactly one change, measured on every student. */
    public FeePlanChangeEffect previewChange(
            UUID establishmentId, UUID academicYearId, FeePlanChangePreviewRequest request) {
        long changes = java.util.stream.Stream.of(request.getFee(), request.getDiscountRules(), request.getStopFeeId())
                .filter(Objects::nonNull)
                .count();
        if (changes != 1) {
            throw new FieldValidationException("fee", ProblemCodes.VALIDATION_INVALID);
        }
        PlanEffect effect = effect(establishmentId, academicYearId, (plan, year) -> {
            if (request.getStopFeeId() != null) {
                return stop(plan, year, request.getStopFeeId(), request.getFromMonth());
            }
            if (request.getDiscountRules() != null) {
                return rules(plan, year, request.getDiscountRules(), request.getFromMonth());
            }
            return request.getFeeId() == null
                    ? add(plan, year, request.getFee(), request.getFromMonth())
                    : replace(plan, year, request.getFeeId(), request.getFee(), request.getFromMonth());
        });
        return new FeePlanChangeEffect()
                .students(effect.students())
                .difference(FeePlanViews.money(effect.difference()))
                .correctedKept(effect.correctedKept())
                .paidKept(effect.paidKept());
    }

    /** AC-11: only while nothing was charged with it. */
    public com.myschool.api.model.FeePlan deleteFee(
            UUID establishmentId, UUID academicYearId, UUID feeId, Long version) {
        return change(establishmentId, academicYearId, version, FEE_DELETED, (plan, year) -> {
            Fee fee = findFee(plan, feeId);
            if (referenceProbe.isReferenced("fee", feeId, FeePlanViews.FEE_PARTS)) {
                throw ApiProblemException.conflict(ProblemCodes.FEE_IN_USE);
            }
            try {
                feeRepository.delete(fee);
                feeRepository.flush();
            } catch (DataIntegrityViolationException e) {
                throw DataIntegrity.inUseOr(e, ProblemCodes.FEE_IN_USE);
            }
            return PlanEffect.NONE;
        });
    }

    /** AC-10, AC-24, AC-27. A set in an active plan names every rank, so that "no discount" can start later. */
    public com.myschool.api.model.FeePlan replaceRules(
            UUID establishmentId, UUID academicYearId, DiscountRulesRequest request) {
        return change(
                establishmentId,
                academicYearId,
                request.getVersion(),
                DISCOUNT_RULE_UPDATED,
                (plan, year) -> rules(plan, year, request.getRules(), request.getFromMonth()));
    }

    private PlanEffect rules(FeePlan plan, AcademicYearRef year, DiscountRulesInput input, @Nullable String fromMonth) {
        LocalDate from = fromMonth(plan, year, fromMonth, true);
        List<FieldError> errors = new ArrayList<>();
        Map<Integer, Discount> sibling = new LinkedHashMap<>();
        for (int i = 0; i < input.getSibling().size(); i++) {
            SiblingDiscountRule rule = input.getSibling().get(i);
            String field = "rules.sibling[" + i + "]";
            Discount discount = discount(rule.getRate(), rule.getAmount(), field, errors);
            if (sibling.putIfAbsent(rule.getChildRank(), discount) != null) {
                errors.add(new FieldError(field + ".childRank", ProblemCodes.VALIDATION_INVALID));
            }
        }
        DiscountValue staffInput = input.getStaff();
        Discount staff = staffInput == null
                ? Discount.NONE
                : discount(staffInput.getRate(), staffInput.getAmount(), "rules.staff", errors);
        List<Fee> fees = feeRepository.findByFeePlanIdOrderBySortOrderAscIdAsc(plan.getId());
        Set<UUID> known = fees.stream().map(Fee::getId).collect(Collectors.toSet());
        checkKnown(input.getSiblingFeeIds(), known, "rules.siblingFeeIds", errors);
        checkKnown(input.getStaffFeeIds(), known, "rules.staffFeeIds", errors);
        throwIfAny(errors);

        for (Fee fee : fees) {
            fee.setSiblingDiscount(input.getSiblingFeeIds().contains(fee.getId()));
            fee.setStaffDiscount(input.getStaffFeeIds().contains(fee.getId()));
        }
        ruleRepository.deleteAllInBatch(
                ruleRepository.findByFeePlanIdOrderByFromMonthAscTypeAscChildRankAsc(plan.getId()).stream()
                        .filter(rule -> plan.getStatus() == FeePlanStatus.DRAFT
                                || !rule.getFromMonth().isBefore(from))
                        .toList());
        CHILD_RANKS.forEach(rank -> ruleRepository.save(rule(
                plan,
                DiscountRuleType.SIBLING,
                rank,
                sibling.getOrDefault(rank, Discount.NONE),
                from,
                List.copyOf(input.getSiblingFeeIds()))));
        ruleRepository.save(rule(plan, DiscountRuleType.STAFF, null, staff, from, List.copyOf(input.getStaffFeeIds())));
        return engine.planChanged(plan, from, null, Map.of());
    }

    // ------------------------------------------------------------------------------ change and lookups

    /** A change of the plan; its effect on the students is {@code NONE} in a draft. */
    @FunctionalInterface
    interface Work {
        PlanEffect apply(FeePlan plan, AcademicYearRef year);
    }

    /** Reads the plan of a year (404 when there is none). */
    <T> T read(UUID establishmentId, UUID academicYearId, BiFunction<FeePlan, AcademicYearRef, T> view) {
        return transactions.readOnly(() -> {
            AcademicYearRef year = requireYear(establishmentId, academicYearId);
            return view.apply(find(year), year);
        });
    }

    /** AC-10: makes the change, measures it, undoes it: the preview cannot differ from the change. */
    private PlanEffect effect(UUID establishmentId, UUID academicYearId, Work work) {
        return transactions.rolledBack(() -> {
            AcademicYearRef year = requireOpenYear(establishmentId, academicYearId);
            FeePlan plan = find(year);
            entityManager.refresh(plan, LockModeType.PESSIMISTIC_WRITE);
            requireActive(plan);
            return work.apply(plan, year);
        });
    }

    /** Locks the plan, checks the version, applies, bumps the version once, audits. */
    com.myschool.api.model.FeePlan change(
            UUID establishmentId, UUID academicYearId, Long version, String action, Work work) {
        return auditLog.guard(
                entry(action, null),
                () -> transactions.inTransaction(() -> {
                    AcademicYearRef year = requireOpenYear(establishmentId, academicYearId);
                    FeePlan plan = find(year);
                    entityManager.refresh(plan, LockModeType.PESSIMISTIC_WRITE);
                    if (!Objects.equals(plan.getVersion(), version)) {
                        throw new ApiProblemException(
                                HttpStatus.CONFLICT, ProblemCodes.RESOURCE_CONFLICT, "Stale version");
                    }
                    work.apply(plan, year);
                    entityManager.flush();
                    if (Objects.equals(plan.getVersion(), version)) {
                        // only its fees or rules changed: they are part of the plan
                        entityManager.lock(plan, LockModeType.PESSIMISTIC_FORCE_INCREMENT);
                    }
                    auditLog.record(entry(action, plan.getId()));
                    return views.plan(plan, year);
                }));
    }

    void requireEstablishment(UUID establishmentId) {
        if (!establishmentApi.exists(establishmentId)) {
            throw ApiProblemException.notFound(ProblemCodes.ESTABLISHMENT_NOT_FOUND);
        }
    }

    AcademicYearRef requireYear(UUID establishmentId, UUID academicYearId) {
        requireEstablishment(establishmentId);
        return academic.findYear(academicYearId)
                .filter(year -> year.establishmentId().equals(establishmentId))
                .orElseThrow(() -> ApiProblemException.notFound(ProblemCodes.ACADEMIC_YEAR_NOT_FOUND));
    }

    /** AC-9. */
    AcademicYearRef requireOpenYear(UUID establishmentId, UUID academicYearId) {
        AcademicYearRef year = requireYear(establishmentId, academicYearId);
        if (views.closed(year)) {
            throw ApiProblemException.conflict(ProblemCodes.ACADEMIC_YEAR_CLOSED);
        }
        return year;
    }

    private FeePlan find(AcademicYearRef year) {
        return planRepository
                .findByEstablishmentIdAndAcademicYearId(year.establishmentId(), year.id())
                .orElseThrow(() -> ApiProblemException.notFound(ProblemCodes.FEE_PLAN_NOT_FOUND));
    }

    private Fee findFee(FeePlan plan, UUID feeId) {
        return feeRepository
                .findByIdAndFeePlanId(feeId, plan.getId())
                .orElseThrow(() -> ApiProblemException.notFound(ProblemCodes.FEE_NOT_FOUND));
    }

    private static void requireActive(FeePlan plan) {
        if (plan.getStatus() != FeePlanStatus.ACTIVE) {
            throw ApiProblemException.conflict(ProblemCodes.FEE_PLAN_NOT_ACTIVE);
        }
    }

    private static void requireDraft(FeePlan plan) {
        if (plan.getStatus() != FeePlanStatus.DRAFT) {
            throw ApiProblemException.conflict(ProblemCodes.FEE_PLAN_ACTIVE);
        }
    }

    /** First month of a change: the year's first month in a draft, required and charged in an active plan. */
    private static @Nullable LocalDate fromMonth(
            FeePlan plan, AcademicYearRef year, @Nullable String value, boolean required) {
        if (plan.getStatus() == FeePlanStatus.DRAFT) {
            return year.startDate().withDayOfMonth(1);
        }
        if (value == null) {
            if (required) {
                throw new FieldValidationException("fromMonth", ProblemCodes.VALIDATION_REQUIRED);
            }
            return null;
        }
        return FeePeriods.parse(value)
                .filter(FeePeriods.months(year)::contains)
                .map(month -> month.atDay(1))
                .filter(month -> !month.isBefore(plan.getBillingStartMonth()))
                .orElseThrow(() -> new FieldValidationException("fromMonth", ProblemCodes.FEE_MONTH_INVALID));
    }

    // -------------------------------------------------------------------------------------- one fee

    /** A fee as sent, after every check. */
    private record CheckedFee(
            FeeKind kind,
            @Nullable UUID schoolServiceId,
            String nameFr,
            @Nullable String nameAr,
            FeeRhythm rhythm,
            List<FeePeriods.Period> periods,
            Map<UUID, BigDecimal> prices) {}

    private CheckedFee check(FeeInput input, FeePlan plan, AcademicYearRef year) {
        List<FieldError> errors = new ArrayList<>();
        FeeKind kind = FeeKind.valueOf(input.getKind().getValue());
        FeeRhythm rhythm = FeeRhythm.valueOf(input.getRhythm().getValue());
        UUID serviceId = input.getSchoolServiceId();
        if ((kind == FeeKind.SERVICE) != (serviceId != null)) {
            errors.add(new FieldError("fee.schoolServiceId", ProblemCodes.FEE_SERVICE_REQUIRED));
        } else if (serviceId != null
                && serviceRepository
                        .findByIdAndEstablishmentId(serviceId, plan.getEstablishmentId())
                        .isEmpty()) {
            errors.add(new FieldError("fee.schoolServiceId", ProblemCodes.VALIDATION_INVALID));
        }
        String nameFr = input.getNameFr().strip();
        if (nameFr.isEmpty()) {
            errors.add(new FieldError("fee.nameFr", ProblemCodes.VALIDATION_REQUIRED));
        }
        String nameAr = input.getNameAr() == null || input.getNameAr().isBlank()
                ? null
                : input.getNameAr().strip();

        List<TermRef> terms = rhythm == FeeRhythm.TERM ? academic.terms(year.id()) : List.of();
        Map<String, FeePeriods.Period> periods = new LinkedHashMap<>();
        for (int i = 0; i < input.getPeriods().size(); i++) {
            FeePeriodInput item = input.getPeriods().get(i);
            var period = FeePeriods.find(rhythm, item.getKey(), item.getDueDate(), year, terms, plan.getDueDay());
            if (period.isEmpty() || periods.putIfAbsent(item.getKey(), period.get()) != null) {
                errors.add(new FieldError("fee.periods[" + i + "]", ProblemCodes.FEE_PERIOD_INVALID));
            }
        }
        Set<UUID> levels = academic.offeredLevels(year.id()).stream()
                .map(OfferedLevelRef::id)
                .collect(Collectors.toSet());
        Map<UUID, BigDecimal> prices = new LinkedHashMap<>();
        for (int i = 0; i < input.getPrices().size(); i++) {
            FeePriceInput item = input.getPrices().get(i);
            if (!levels.contains(item.getOfferedLevelId())
                    || prices.putIfAbsent(item.getOfferedLevelId(), new BigDecimal(item.getAmount())) != null) {
                errors.add(new FieldError("fee.prices[" + i + "].offeredLevelId", ProblemCodes.VALIDATION_INVALID));
            }
        }
        throwIfAny(errors);
        return new CheckedFee(kind, serviceId, nameFr, nameAr, rhythm, List.copyOf(periods.values()), prices);
    }

    private static void apply(Fee fee, CheckedFee checked) {
        fee.setKind(checked.kind());
        fee.setSchoolServiceId(checked.schoolServiceId());
        fee.setNameFr(checked.nameFr());
        fee.setNameAr(checked.nameAr());
        fee.setRhythm(checked.rhythm());
    }

    private void save(Fee fee) {
        try {
            feeRepository.saveAndFlush(fee);
        } catch (DataIntegrityViolationException e) {
            if (DataIntegrity.isUniqueViolation(e, UNIQUE_SERVICE)) {
                throw ApiProblemException.conflict(ProblemCodes.FEE_DUPLICATE_SERVICE);
            }
            throw e;
        }
    }

    private void savePeriods(Fee fee, List<FeePeriods.Period> periods) {
        periodRepository.saveAll(periods.stream()
                .map(period -> FeePlanTemplates.period(fee, period))
                .toList());
    }

    private static FeePrice price(Fee fee, UUID offeredLevelId, BigDecimal amount, LocalDate from) {
        return FeePrice.builder()
                .feeId(fee.getId())
                .academicYearId(fee.getAcademicYearId())
                .offeredLevelId(offeredLevelId)
                .amount(amount)
                .fromMonth(from)
                .build();
    }

    /** AC-10: in an active plan, what a fee is and when it is due no longer change. */
    private void requireSameShape(Fee fee, CheckedFee checked) {
        Set<String> keys = periodRepository.findByFeeIdInOrderByStartDateAsc(List.of(fee.getId())).stream()
                .map(FeePeriod::getPeriodKey)
                .collect(Collectors.toSet());
        Set<String> sent =
                checked.periods().stream().map(FeePeriods.Period::key).collect(Collectors.toSet());
        if (fee.getKind() != checked.kind()
                || !Objects.equals(fee.getSchoolServiceId(), checked.schoolServiceId())
                || fee.getRhythm() != checked.rhythm()
                || !keys.equals(sent)) {
            throw ApiProblemException.conflict(ProblemCodes.FEE_PLAN_ACTIVE);
        }
    }

    /**
     * AC-10: a changed price is a new row from {@code fromMonth}; prices already planned for later months give
     * way. A level that has a price keeps one (0 for free): a fee is stopped as a whole (AC-11).
     */
    private @Nullable LocalDate changePrices(
            FeePlan plan,
            AcademicYearRef year,
            Fee fee,
            List<FeePrice> existing,
            Map<UUID, BigDecimal> sent,
            @Nullable String fromMonth) {
        Map<UUID, List<FeePrice>> byLevel =
                existing.stream().collect(Collectors.groupingBy(FeePrice::getOfferedLevelId));
        if (!sent.keySet().containsAll(byLevel.keySet())) {
            throw new FieldValidationException("fee.prices", ProblemCodes.FEE_PRICE_MISSING);
        }
        LocalDate from = fromMonth(plan, year, fromMonth, false);
        LocalDate compared = from == null ? views.today().withDayOfMonth(1) : from;
        sent.forEach((levelId, amount) -> {
            List<FeePrice> prices = byLevel.getOrDefault(levelId, List.of());
            // before its first price, a level is compared with it: untouched, it stays planned
            boolean same = EffectiveValues.price(prices, compared)
                    .or(() -> EffectiveValues.first(prices))
                    .filter(price -> price.getAmount().compareTo(amount) == 0)
                    .isPresent();
            if (same) {
                return;
            }
            if (from == null) {
                throw new FieldValidationException("fromMonth", ProblemCodes.VALIDATION_REQUIRED);
            }
            priceRepository.deleteAllInBatch(prices.stream()
                    .filter(price -> !price.getFromMonth().isBefore(from))
                    .toList());
            priceRepository.save(price(fee, levelId, amount, from));
        });
        return from;
    }

    /** AC-3: the new due day counts for the months not yet due. */
    private void moveDueDates(FeePlan plan, AcademicYearRef year) {
        List<UUID> monthly = feeRepository.findByFeePlanIdOrderBySortOrderAscIdAsc(plan.getId()).stream()
                .filter(fee -> fee.getRhythm() == FeeRhythm.MONTH)
                .map(Fee::getId)
                .toList();
        for (FeePeriod period : periodRepository.findByFeeIdInOrderByStartDateAsc(monthly)) {
            LocalDate due = FeePeriods.month(YearMonth.parse(period.getPeriodKey()), year, plan.getDueDay())
                    .dueDate();
            if (plan.getStatus() == FeePlanStatus.DRAFT
                    || period.getDueDate().isAfter(views.today()) && due.isAfter(views.today())) {
                period.setDueDate(due);
            }
        }
    }

    // -------------------------------------------------------------------------------------- discounts

    /** A rate or an amount; {@link #NONE} is rate 0. */
    record Discount(@Nullable BigDecimal rate, @Nullable BigDecimal amount) {
        static final Discount NONE = new Discount(BigDecimal.ZERO, null);
    }

    private static Discount discount(
            @Nullable String rate, @Nullable String amount, String field, List<FieldError> errors) {
        if ((rate == null) == (amount == null)) {
            errors.add(new FieldError(field, ProblemCodes.DISCOUNT_RATE_OR_AMOUNT));
            return Discount.NONE;
        }
        return new Discount(rate == null ? null : new BigDecimal(rate), amount == null ? null : new BigDecimal(amount));
    }

    static DiscountRule rule(
            FeePlan plan,
            DiscountRuleType type,
            @Nullable Integer rank,
            Discount discount,
            LocalDate from,
            List<UUID> feeIds) {
        return DiscountRule.builder()
                .feePlanId(plan.getId())
                .academicYearId(plan.getAcademicYearId())
                .type(type)
                .childRank(rank == null ? null : rank.shortValue())
                .rate(discount.rate())
                .amount(discount.amount())
                .fromMonth(from)
                .feeIds(feeIds)
                .build();
    }

    private static void checkKnown(List<UUID> ids, Set<UUID> known, String field, List<FieldError> errors) {
        Set<UUID> seen = new HashSet<>();
        for (int i = 0; i < ids.size(); i++) {
            if (!known.contains(ids.get(i)) || !seen.add(ids.get(i))) {
                errors.add(new FieldError(field + "[" + i + "]", ProblemCodes.VALIDATION_INVALID));
            }
        }
    }

    private static void throwIfAny(List<FieldError> errors) {
        if (!errors.isEmpty()) {
            throw new FieldValidationException(errors);
        }
    }

    private AuditEntry entry(String action, @Nullable UUID planId) {
        return AuditEntry.builder(action)
                .tenantId(tenantContext.requireTenant())
                .target(TARGET_FEE_PLAN, planId)
                .build();
    }
}
