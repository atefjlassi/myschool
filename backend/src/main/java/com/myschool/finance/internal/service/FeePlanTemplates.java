package com.myschool.finance.internal.service;

import com.myschool.academic.AcademicStructureApi;
import com.myschool.academic.AcademicYearRef;
import com.myschool.academic.OfferedLevelRef;
import com.myschool.academic.TermRef;
import com.myschool.api.model.FeePlanRef;
import com.myschool.finance.SchoolServiceType;
import com.myschool.finance.internal.domain.DiscountRule;
import com.myschool.finance.internal.domain.DiscountRuleRepository;
import com.myschool.finance.internal.domain.Fee;
import com.myschool.finance.internal.domain.FeeKind;
import com.myschool.finance.internal.domain.FeePeriod;
import com.myschool.finance.internal.domain.FeePeriodRepository;
import com.myschool.finance.internal.domain.FeePlan;
import com.myschool.finance.internal.domain.FeePlanRepository;
import com.myschool.finance.internal.domain.FeePrice;
import com.myschool.finance.internal.domain.FeePriceRepository;
import com.myschool.finance.internal.domain.FeeRepository;
import com.myschool.finance.internal.domain.FeeRhythm;
import com.myschool.finance.internal.domain.SchoolService;
import com.myschool.finance.internal.domain.SchoolServiceRepository;
import com.myschool.shared.security.EstablishmentAccess;
import com.myschool.shared.web.ApiProblemException;
import com.myschool.shared.web.ProblemCodes;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.jspecify.annotations.Nullable;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Component;

/** What a new fee plan starts with (F-104 AC-1, AC-8): the usual fees, or another plan. */
@Component
@RequiredArgsConstructor
class FeePlanTemplates {

    private final FeePlanRepository planRepository;
    private final FeeRepository feeRepository;
    private final FeePeriodRepository periodRepository;
    private final FeePriceRepository priceRepository;
    private final DiscountRuleRepository ruleRepository;
    private final SchoolServiceRepository serviceRepository;
    private final AcademicStructureApi academic;
    private final EstablishmentAccess access;
    private final FeePlanViews views;

    /** Registration, tuition and one fee per active service, without prices. Names are data, edited freely. */
    List<String> usualFees(FeePlan plan, AcademicYearRef year) {
        int order = 1;
        Fee registration = fee(plan, FeeKind.REGISTRATION, null, "Frais d'inscription", "معلوم الترسيم", order++);
        registration.setRhythm(FeeRhythm.ONCE);
        savePeriods(
                feeRepository.save(registration),
                List.of(new FeePeriods.Period(FeePeriods.ONCE, year.startDate(), year.endDate(), null)));
        Fee tuition = fee(plan, FeeKind.TUITION, null, "Scolarité", "معلوم الدراسة", order++);
        // AC-24: discounts are on tuition unless the school says otherwise
        tuition.setSiblingDiscount(true);
        tuition.setStaffDiscount(true);
        savePeriods(feeRepository.save(tuition), everyMonth(plan, year));
        for (SchoolService service : serviceRepository.findByEstablishmentIdAndActiveTrueOrderBySortOrderAscIdAsc(
                plan.getEstablishmentId())) {
            Fee fee = fee(plan, FeeKind.SERVICE, service.getId(), service.getNameFr(), service.getNameAr(), order++);
            savePeriods(feeRepository.save(fee), everyMonth(plan, year));
        }
        return List.of();
    }

    /** The plan to copy: the caller may change it (403), it exists (404). */
    FeePlan source(FeePlanRef ref) {
        if (!access.can(ref.getEstablishmentId(), "OWNER", "DIRECTOR")) {
            throw new AccessDeniedException("Fee plan outside the caller's establishments");
        }
        return planRepository
                .findByEstablishmentIdAndAcademicYearId(ref.getEstablishmentId(), ref.getAcademicYearId())
                .orElseThrow(() -> ApiProblemException.notFound(ProblemCodes.FEE_PLAN_NOT_FOUND));
    }

    /** Copies fees, latest prices and latest rules; returns the names that have no match here. */
    List<String> copy(FeePlan source, FeePlan plan, AcademicYearRef year) {
        LocalDate first = year.startDate().withDayOfMonth(1);
        LocalDate end = LocalDate.MAX;
        List<String> notCopied = new ArrayList<>();
        Map<UUID, UUID> levels = matchLevels(source, year, notCopied);
        Map<UUID, SchoolService> sourceServices =
                serviceRepository.findByEstablishmentIdOrderBySortOrderAscIdAsc(source.getEstablishmentId()).stream()
                        .collect(Collectors.toMap(SchoolService::getId, Function.identity()));
        Map<ServiceKey, SchoolService> services =
                serviceRepository
                        .findByEstablishmentIdAndActiveTrueOrderBySortOrderAscIdAsc(plan.getEstablishmentId())
                        .stream()
                        .collect(Collectors.toMap(ServiceKey::of, Function.identity()));
        List<Fee> fees = feeRepository.findByFeePlanIdOrderBySortOrderAscIdAsc(source.getId());
        List<UUID> feeIds = fees.stream().map(Fee::getId).toList();
        Map<UUID, List<FeePeriod>> periods = periodRepository.findByFeeIdInOrderByStartDateAsc(feeIds).stream()
                .collect(Collectors.groupingBy(FeePeriod::getFeeId));
        Map<UUID, List<FeePrice>> prices = priceRepository.findByFeeIdInOrderByFromMonthAsc(feeIds).stream()
                .collect(Collectors.groupingBy(FeePrice::getFeeId));
        List<TermRef> terms = academic.terms(year.id());
        Map<UUID, UUID> copies = new HashMap<>();
        for (Fee old : fees) {
            if (old.getStoppedFrom() != null) {
                continue;
            }
            SchoolService service = null;
            if (old.getKind() == FeeKind.SERVICE) {
                SchoolService sourceService = sourceServices.get(old.getSchoolServiceId());
                service = services.get(ServiceKey.of(sourceService));
                if (service == null) {
                    notCopied.add(sourceService.getNameFr());
                    continue;
                }
            }
            Fee fee = fee(
                    plan,
                    old.getKind(),
                    service == null ? null : service.getId(),
                    old.getNameFr(),
                    old.getNameAr(),
                    old.getSortOrder());
            fee.setRhythm(old.getRhythm());
            fee.setSiblingDiscount(old.getSiblingDiscount());
            fee.setStaffDiscount(old.getStaffDiscount());
            feeRepository.save(fee);
            copies.put(old.getId(), fee.getId());
            savePeriods(
                    fee,
                    periods.getOrDefault(old.getId(), List.of()).stream()
                            .flatMap(period -> samePeriod(old.getRhythm(), period, plan, year, terms).stream())
                            .toList());
            prices.getOrDefault(old.getId(), List.of()).stream()
                    .collect(Collectors.groupingBy(FeePrice::getOfferedLevelId))
                    .forEach((levelId, history) -> {
                        UUID target = levels.get(levelId);
                        if (target != null) {
                            priceRepository.save(FeePrice.builder()
                                    .feeId(fee.getId())
                                    .academicYearId(plan.getAcademicYearId())
                                    .offeredLevelId(target)
                                    .amount(EffectiveValues.price(history, end)
                                            .orElseThrow()
                                            .getAmount())
                                    .fromMonth(first)
                                    .build());
                        }
                    });
        }
        List<DiscountRule> rules = ruleRepository.findByFeePlanIdOrderByFromMonthAscTypeAscChildRankAsc(source.getId());
        if (!rules.isEmpty()) {
            EffectiveValues.rules(rules, end)
                    .forEach(rule -> ruleRepository.save(FeePlanService.rule(
                            plan,
                            rule.getType(),
                            rule.getChildRank() == null
                                    ? null
                                    : rule.getChildRank().intValue(),
                            new FeePlanService.Discount(rule.getRate(), rule.getAmount()),
                            first,
                            rule.getFeeIds().stream()
                                    .map(copies::get)
                                    .filter(Objects::nonNull)
                                    .toList())));
        }
        return notCopied;
    }

    /** Same catalog level and section; only levels that have a price in the source can be missing. */
    private Map<UUID, UUID> matchLevels(FeePlan source, AcademicYearRef year, List<String> notCopied) {
        record CatalogKey(UUID level, @Nullable UUID section) {}
        Map<CatalogKey, UUID> here = academic.offeredLevels(year.id()).stream()
                .filter(OfferedLevelRef::active)
                .collect(Collectors.toMap(
                        level -> new CatalogKey(level.catalogLevelId(), level.catalogSectionId()),
                        OfferedLevelRef::id));
        Map<UUID, UUID> matches = new java.util.HashMap<>();
        for (OfferedLevelRef level : academic.offeredLevels(source.getAcademicYearId())) {
            UUID target = here.get(new CatalogKey(level.catalogLevelId(), level.catalogSectionId()));
            if (target != null) {
                matches.put(level.id(), target);
            } else if (level.active()) {
                notCopied.add(level.labelFr());
            }
        }
        return matches;
    }

    /** The same month, term or "once" in the new year. A date for "once" is not copied: it was another year. */
    private static Optional<FeePeriods.Period> samePeriod(
            FeeRhythm rhythm, FeePeriod period, FeePlan plan, AcademicYearRef year, List<TermRef> terms) {
        String key = period.getPeriodKey();
        if (rhythm == FeeRhythm.MONTH) {
            int month = YearMonth.parse(key).getMonthValue();
            key = FeePeriods.months(year).stream()
                    .filter(candidate -> candidate.getMonthValue() == month)
                    .findFirst()
                    .map(YearMonth::toString)
                    .orElse(null);
        }
        return FeePeriods.find(rhythm, key, null, year, terms, plan.getDueDay());
    }

    private static List<FeePeriods.Period> everyMonth(FeePlan plan, AcademicYearRef year) {
        return FeePeriods.months(year).stream()
                .map(month -> FeePeriods.month(month, year, plan.getDueDay()))
                .toList();
    }

    private void savePeriods(Fee fee, List<FeePeriods.Period> periods) {
        periodRepository.saveAll(periods.stream().map(p -> period(fee, p)).toList());
    }

    static FeePeriod period(Fee fee, FeePeriods.Period period) {
        return FeePeriod.builder()
                .feeId(fee.getId())
                .periodKey(period.key())
                .startDate(period.startDate())
                .endDate(period.endDate())
                .dueDate(period.dueDate())
                .build();
    }

    private static Fee fee(
            FeePlan plan, FeeKind kind, @Nullable UUID serviceId, String nameFr, @Nullable String nameAr, int order) {
        return Fee.builder()
                .feePlanId(plan.getId())
                .academicYearId(plan.getAcademicYearId())
                .kind(kind)
                .schoolServiceId(serviceId)
                .nameFr(nameFr)
                .nameAr(nameAr)
                .rhythm(FeeRhythm.MONTH)
                .sortOrder(order)
                .build();
    }

    private record ServiceKey(SchoolServiceType type, String name) {
        static ServiceKey of(SchoolService service) {
            return new ServiceKey(service.getType(), service.getNameFr().toLowerCase(Locale.ROOT));
        }
    }
}
