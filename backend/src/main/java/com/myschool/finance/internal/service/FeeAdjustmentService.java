package com.myschool.finance.internal.service;

import static com.myschool.finance.FinanceAuditActions.INSTALLMENT_CORRECTED;
import static com.myschool.finance.FinanceAuditActions.STAFF_FAMILY_MARKED;
import static com.myschool.finance.FinanceAuditActions.STAFF_FAMILY_UNMARKED;
import static com.myschool.finance.FinanceAuditActions.STUDENT_DISCOUNT_CREATED;
import static com.myschool.finance.FinanceAuditActions.STUDENT_DISCOUNT_ENDED;
import static com.myschool.student.StudentAuditActions.TARGET_FAMILY;
import static com.myschool.student.StudentAuditActions.TARGET_STUDENT;

import com.myschool.academic.AcademicStructureApi;
import com.myschool.academic.AcademicYearRef;
import com.myschool.api.model.DiscountValue;
import com.myschool.api.model.IndividualDiscountChild;
import com.myschool.api.model.IndividualDiscountRequest;
import com.myschool.api.model.InstallmentCorrectionRequest;
import com.myschool.api.model.StaffMarkRequest;
import com.myschool.api.model.StudentDiscountEndRequest;
import com.myschool.api.model.StudentDiscountList;
import com.myschool.finance.internal.domain.Fee;
import com.myschool.finance.internal.domain.FeeReview.Type;
import com.myschool.finance.internal.domain.Installment;
import com.myschool.finance.internal.domain.Installment.DiscountType;
import com.myschool.finance.internal.domain.InstallmentCorrection;
import com.myschool.finance.internal.domain.InstallmentCorrectionRepository;
import com.myschool.finance.internal.domain.InstallmentStore;
import com.myschool.finance.internal.domain.StaffFamily;
import com.myschool.finance.internal.domain.StaffFamilyRepository;
import com.myschool.finance.internal.domain.StudentDiscount;
import com.myschool.finance.internal.domain.StudentDiscountRepository;
import com.myschool.finance.internal.domain.StudentFeeFile;
import com.myschool.finance.internal.domain.StudentFeeFileRepository;
import com.myschool.finance.internal.service.InstallmentPlanner.Change;
import com.myschool.finance.internal.service.InstallmentPlanner.Result;
import com.myschool.finance.internal.service.StudentFeeEngine.Account;
import com.myschool.shared.audit.AuditEntry;
import com.myschool.shared.audit.AuditLog;
import com.myschool.shared.persistence.DataIntegrity;
import com.myschool.shared.persistence.Transactions;
import com.myschool.shared.security.EstablishmentAccess;
import com.myschool.shared.tenant.TenantContext;
import com.myschool.shared.web.ApiProblem.FieldError;
import com.myschool.shared.web.ApiProblemException;
import com.myschool.shared.web.FieldValidationException;
import com.myschool.shared.web.ProblemCodes;
import com.myschool.student.EnrolledStudent;
import com.myschool.student.StudentApi;
import com.myschool.student.VisibleStudent;
import jakarta.persistence.EntityManager;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.function.Supplier;
import lombok.RequiredArgsConstructor;
import org.jspecify.annotations.Nullable;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;

/**
 * What OWNER and DIRECTOR decide for one family: individual discounts, the staff mark, one corrected amount
 * (F-104 AC-27, AC-28, AC-40). Reasons are free text: never logged nor audited.
 */
@Service
@RequiredArgsConstructor
public class FeeAdjustmentService {

    static final String[] MANAGE = {"OWNER", "DIRECTOR"};
    static final String UNIQUE_MARK = "uq_staff_family_open";
    private static final int MARK_MONTHS = 12;

    private final FeePlanService plans;
    private final FeePlanViews planViews;
    private final StudentFeeEngine engine;
    private final StudentFeeViews views;
    private final FeeReviews reviews;
    private final InstallmentStore store;
    private final InstallmentCorrectionRepository correctionRepository;
    private final InstallmentMoney money;
    private final StudentDiscountRepository discountRepository;
    private final StudentFeeFileRepository fileRepository;
    private final StaffFamilyRepository staffRepository;
    private final AcademicStructureApi academic;
    private final StudentApi studentApi;
    private final EstablishmentAccess access;
    private final Transactions transactions;
    private final TenantContext tenantContext;
    private final AuditLog auditLog;
    private final EntityManager entityManager;

    // ------------------------------------------------------------------------------------- one amount

    /** AC-40, rule 8: also after the year has ended. */
    public com.myschool.api.model.Installment correct(
            UUID establishmentId, UUID installmentId, InstallmentCorrectionRequest request) {
        return write(INSTALLMENT_CORRECTED, TARGET_STUDENT, null, () -> {
            plans.requireEstablishment(establishmentId);
            studentApi.lockStudentForUpdate(
                    findInstallment(establishmentId, installmentId).studentId());
            Installment first = findInstallment(establishmentId, installmentId);
            // keeps price changes out
            engine.activePlan(establishmentId, first.academicYearId(), true);
            Installment row = findInstallment(establishmentId, installmentId);
            if (!Objects.equals(row.version(), request.getVersion())) {
                throw ApiProblemException.conflict(ProblemCodes.RESOURCE_CONFLICT);
            }
            String refusal = correctionRefusal(row);
            if (refusal != null) {
                throw ApiProblemException.conflict(refusal);
            }
            BigDecimal amount = money(request.getAmount());
            String reason = reason(request.getReason());
            store.update(List.of(row.correctedTo(amount)));
            // F-105 AC-33: below what is paid, the difference is credit of the family that paid
            money.release(establishmentId, Map.of(row.id(), amount), InstallmentMoney.CORRECTED);
            correctionRepository.saveAndFlush(InstallmentCorrection.builder()
                    .installmentId(row.id())
                    .amountBefore(row.amount())
                    .amountAfter(amount)
                    .reason(reason)
                    .build());
            auditLog.record(entry(INSTALLMENT_CORRECTED, TARGET_STUDENT, row.studentId()));
            return views.installments(
                            establishmentId,
                            row.academicYearId(),
                            List.of(findInstallment(establishmentId, installmentId)))
                    .getFirst();
        });
    }

    @Nullable
    String correctionRefusal(Installment row) {
        return row.active() ? null : ProblemCodes.INSTALLMENT_CANCELLED;
    }

    Installment findInstallment(UUID establishmentId, UUID installmentId) {
        return store.find(installmentId, establishmentId)
                .orElseThrow(() -> ApiProblemException.notFound(ProblemCodes.INSTALLMENT_NOT_FOUND));
    }

    // ------------------------------------------------------------------------------------- individual discounts

    /** AC-28, AC-29: all or none. */
    public StudentDiscountList give(UUID familyId, IndividualDiscountRequest request) {
        return write(STUDENT_DISCOUNT_CREATED, TARGET_STUDENT, null, () -> {
            requireManagedFamily(familyId);
            String reason = reason(request.getReason());
            BigDecimal[] value = value(request.getValue(), "value");
            List<IndividualDiscountChild> children = request.getChildren();
            children.stream()
                    .map(IndividualDiscountChild::getStudentId)
                    .distinct()
                    .sorted()
                    .forEach(studentApi::lockStudentForUpdate);
            List<StudentDiscount> given = new ArrayList<>();
            List<com.myschool.api.model.StudentDiscount> content = new ArrayList<>();
            for (int i = 0; i < children.size(); i++) {
                IndividualDiscountChild child = children.get(i);
                String field = "children[" + i + "]";
                EnrolledStudent student = studentApi
                        .findEnrolled(child.getStudentId(), child.getAcademicYearId())
                        .filter(known -> known.familyId().equals(familyId))
                        .orElseThrow(() -> new FieldValidationException(
                                field + ".studentId", ProblemCodes.SUBSCRIPTION_NOT_ENROLLED));
                if (!access.can(student.establishmentId(), MANAGE)) {
                    throw new AccessDeniedException("Out of write scope");
                }
                AcademicYearRef year = plans.requireOpenYear(student.establishmentId(), child.getAcademicYearId());
                Account account = engine.account(student, year.id(), true)
                        .orElseThrow(() -> ApiProblemException.conflict(ProblemCodes.FEE_PLAN_NOT_ACTIVE));
                LocalDate from = FeePeriods.monthOf(year, request.getFromMonth(), "fromMonth");
                LocalDate to = SubscriptionService.lastMonth(year, request.getToMonth(), from, null, "toMonth");
                requireFee(account, child.getFeeId(), field + ".feeId");
                if (overlaps(account.rights(), child.getFeeId(), from, to)) {
                    throw ApiProblemException.conflict(
                            ProblemCodes.STUDENT_DISCOUNT_OVERLAP,
                            List.of(new FieldError(field, ProblemCodes.STUDENT_DISCOUNT_OVERLAP)));
                }
                StudentDiscount discount = individual(account, child.getFeeId(), value, from, to, reason);
                discountRepository.saveAndFlush(discount);
                given.add(discount);
                engine.write(List.of(planGive(account, discount)));
                auditLog.record(entry(STUDENT_DISCOUNT_CREATED, TARGET_STUDENT, child.getStudentId()));
                content.add(views.discount(discount, account.file(), account.prices()));
            }
            return new StudentDiscountList().content(content);
        });
    }

    static StudentDiscount individual(
            Account account,
            UUID feeId,
            BigDecimal[] value,
            LocalDate from,
            @Nullable LocalDate to,
            @Nullable String reason) {
        return StudentDiscount.builder()
                .studentFeeFileId(account.file().getId())
                .academicYearId(account.file().getAcademicYearId())
                .type(DiscountType.INDIVIDUAL)
                .feeId(feeId)
                .rate(value[0])
                .amount(value[1])
                .fromMonth(from)
                .toMonth(to)
                .reason(reason)
                .build();
    }

    static Fee requireFee(Account account, UUID feeId, String field) {
        return account.prices().fees().stream()
                .filter(fee -> fee.getId().equals(feeId))
                .findFirst()
                .orElseThrow(() -> new FieldValidationException(field, ProblemCodes.VALIDATION_INVALID));
    }

    static boolean overlaps(Rights rights, UUID feeId, LocalDate from, @Nullable LocalDate to) {
        return rights.discounts().stream()
                .filter(known -> known.getType() == DiscountType.INDIVIDUAL
                        && known.getFeeId().equals(feeId))
                .anyMatch(known -> !known.neverApplied()
                        && (known.getToMonth() == null || !known.getToMonth().isBefore(from))
                        && (to == null || !known.getFromMonth().isAfter(to)));
    }

    /** @param discount not in the account yet */
    Result planGive(Account account, StudentDiscount discount) {
        return engine.plan(
                account.with(account.rights().with(discount)),
                new Change.Discounts(
                        discount.getFromMonth(), discount.getFeeId() == null ? null : Set.of(discount.getFeeId())));
    }

    // ------------------------------------------------------------------------------------- end a discount

    public com.myschool.api.model.StudentDiscount end(
            UUID establishmentId, UUID studentDiscountId, StudentDiscountEndRequest request) {
        return write(STUDENT_DISCOUNT_ENDED, TARGET_STUDENT, null, () -> {
            plans.requireEstablishment(establishmentId);
            StudentDiscount discount = find(establishmentId, studentDiscountId);
            StudentFeeFile file = fileOf(discount);
            AcademicYearRef year = plans.requireOpenYear(establishmentId, file.getAcademicYearId());
            studentApi.lockStudentForUpdate(file.getStudentId());
            entityManager.refresh(discount);
            if (!Objects.equals(discount.getVersion(), request.getVersion())) {
                throw ApiProblemException.conflict(ProblemCodes.RESOURCE_CONFLICT);
            }
            LocalDate last = FeePeriods.parse(request.getLastMonth())
                    .map(month -> month.atDay(1))
                    .orElse(null);
            Account account = end(discount, file, year, last, "lastMonth");
            auditLog.record(entry(STUDENT_DISCOUNT_ENDED, TARGET_STUDENT, file.getStudentId()));
            return views.discount(discount, account.file(), account.prices());
        });
    }

    /**
     * Ends it after {@code last} (the month before its first one = it never applied); the other discounts of the
     * student apply again. The caller has locked the student.
     */
    Account end(
            StudentDiscount discount,
            StudentFeeFile file,
            AcademicYearRef year,
            @Nullable LocalDate last,
            String field) {
        checkLast(discount, year, last, field);
        Account account = account(file);
        Result result = planEnd(account, discount, last);
        discount.setToMonth(last);
        discountRepository.saveAndFlush(discount);
        reviews.removeOf(discount);
        engine.write(List.of(result));
        return account;
    }

    static void checkLast(StudentDiscount discount, AcademicYearRef year, @Nullable LocalDate last, String field) {
        if (last == null
                || last.isBefore(discount.getFromMonth().minusMonths(1))
                || last.isAfter(year.endDate())
                || discount.getToMonth() != null && last.isAfter(discount.getToMonth())) {
            throw new FieldValidationException(field, ProblemCodes.FEE_MONTH_INVALID);
        }
    }

    Result planEnd(Account account, StudentDiscount discount, LocalDate last) {
        StudentDiscount known = account.rights().discounts().stream()
                .filter(item -> item.getId().equals(discount.getId()))
                .findFirst()
                .orElseThrow();
        return engine.plan(
                account.with(account.rights().without(known).with(known.endingIn(last))),
                new Change.Discounts(last.plusMonths(1), known.getFeeId() == null ? null : Set.of(known.getFeeId())));
    }

    /** Nested lookup: 404 when it belongs to another establishment. */
    StudentDiscount find(UUID establishmentId, UUID studentDiscountId) {
        return discountRepository
                .findById(studentDiscountId)
                .filter(discount -> fileOf(discount).getEstablishmentId().equals(establishmentId))
                .orElseThrow(() -> ApiProblemException.notFound(ProblemCodes.STUDENT_DISCOUNT_NOT_FOUND));
    }

    StudentFeeFile fileOf(StudentDiscount discount) {
        return fileRepository.findById(discount.getStudentFeeFileId()).orElseThrow();
    }

    Account account(StudentFeeFile file) {
        return account(file, true);
    }

    /** {@code lock}: false for a preview. */
    Account account(StudentFeeFile file, boolean lock) {
        return engine.student(file.getStudentId(), file.getAcademicYearId())
                .flatMap(student -> engine.account(student, file.getAcademicYearId(), lock))
                .orElseThrow();
    }

    // ------------------------------------------------------------------------------------- staff mark

    /** AC-27: at once for the children of the caller's schools; the others are decided there. */
    public void mark(UUID familyId, StaffMarkRequest request) {
        write(STAFF_FAMILY_MARKED, TARGET_FAMILY, familyId, () -> {
            List<UUID> children = requireManagedFamily(familyId);
            LocalDate today = planViews.today();
            LocalDate from = FeePeriods.parse(request.getFromMonth())
                    .filter(month -> Math.abs(YearMonth.from(today).until(month, java.time.temporal.ChronoUnit.MONTHS))
                            <= MARK_MONTHS)
                    .map(month -> month.atDay(1))
                    .orElseThrow(() -> new FieldValidationException("fromMonth", ProblemCodes.FEE_MONTH_INVALID));
            children.stream().sorted().forEach(studentApi::lockStudentForUpdate);
            if (openMark(familyId) != null) {
                throw ApiProblemException.conflict(ProblemCodes.FAMILY_ALREADY_STAFF);
            }
            StaffFamily mark;
            try {
                mark = staffRepository.saveAndFlush(
                        StaffFamily.builder().familyId(familyId).fromMonth(from).build());
            } catch (DataIntegrityViolationException e) {
                if (DataIntegrity.isUniqueViolation(e, UNIQUE_MARK)) {
                    throw ApiProblemException.conflict(ProblemCodes.FAMILY_ALREADY_STAFF);
                }
                throw e;
            }
            for (StudentFeeFile file : runningFiles(children)) {
                if (openStaff(file) != null) {
                    continue; // kept since an earlier mark
                }
                if (access.can(file.getEstablishmentId(), MANAGE)) {
                    giveStaff(file, mark.getFromMonth());
                } else {
                    reviews.staffMarkAdded(file, from);
                }
            }
            reviews.remove(children, Type.STAFF_MARK_REMOVED);
            auditLog.record(entry(STAFF_FAMILY_MARKED, TARGET_FAMILY, familyId));
            return Boolean.TRUE;
        });
    }

    void giveStaff(StudentFeeFile file, LocalDate fromMonth) {
        AcademicYearRef year = academic.findYear(file.getAcademicYearId()).orElseThrow();
        LocalDate first = year.startDate().withDayOfMonth(1);
        Account account = account(file);
        StudentDiscount discount =
                StudentFeeEngine.automatic(DiscountType.STAFF, fromMonth.isAfter(first) ? fromMonth : first, year);
        discount.setStudentFeeFileId(file.getId());
        discountRepository.saveAndFlush(discount);
        engine.write(List.of(planGive(account, discount)));
    }

    /** AC-30: the discounts stay until somebody decides. */
    public void unmark(UUID familyId, Long version) {
        write(STAFF_FAMILY_UNMARKED, TARGET_FAMILY, familyId, () -> {
            List<UUID> children = requireManagedFamily(familyId);
            children.stream().sorted().forEach(studentApi::lockStudentForUpdate);
            StaffFamily mark = openMark(familyId);
            if (mark == null || !Objects.equals(mark.getVersion(), version)) {
                throw ApiProblemException.conflict(ProblemCodes.RESOURCE_CONFLICT);
            }
            LocalDate month = planViews.today().withDayOfMonth(1);
            if (mark.getFromMonth().isAfter(month)) {
                staffRepository.delete(mark);
            } else {
                mark.setToMonth(month);
            }
            staffRepository.flush();
            for (StudentFeeFile file : runningFiles(children)) {
                StudentDiscount discount = openStaff(file);
                if (discount == null) {
                    continue;
                }
                if (reviews.gives(file, discount)) {
                    reviews.askAgain(Type.STAFF_MARK_REMOVED, file, discount, planViews.today());
                } else {
                    // it lowers nothing: a later rule must not wake it up
                    LocalDate before = discount.getFromMonth().minusMonths(1);
                    discount.setToMonth(month.isBefore(before) ? before : month);
                    discountRepository.saveAndFlush(discount);
                }
            }
            reviews.remove(children, Type.STAFF_MARK_ADDED);
            auditLog.record(entry(STAFF_FAMILY_UNMARKED, TARGET_FAMILY, familyId));
            return Boolean.TRUE;
        });
    }

    private @Nullable StaffFamily openMark(UUID familyId) {
        return engine.staffFamilies(List.of(familyId)).get(familyId);
    }

    @Nullable
    StudentDiscount openStaff(StudentFeeFile file) {
        return engine.rights(List.of(file), file.getAcademicYearId()).get(file.getStudentId()).discounts().stream()
                .filter(discount -> discount.getType() == DiscountType.STAFF && discount.getToMonth() == null)
                .findFirst()
                .orElse(null);
    }

    /** Always in the same order: each one locks its plan. */
    private List<StudentFeeFile> runningFiles(List<UUID> studentIds) {
        return fileRepository.findByStudentIdInAndEndedOnIsNull(studentIds).stream()
                .filter(file -> !planViews.closed(
                        academic.findYear(file.getAcademicYearId()).orElseThrow()))
                .sorted(Comparator.comparing(StudentFeeFile::getFeePlanId).thenComparing(StudentFeeFile::getStudentId))
                .toList();
    }

    // ---------------------------------------------------------------------------------- helpers

    /** 404 when the family is not visible, 403 when the caller manages none of its children. */
    private List<UUID> requireManagedFamily(UUID familyId) {
        List<VisibleStudent> children = studentApi
                .visibleFamily(familyId)
                .orElseThrow(() -> ApiProblemException.notFound(ProblemCodes.FAMILY_NOT_FOUND));
        if (children.stream().noneMatch(child -> access.can(child.student().establishmentId(), MANAGE))) {
            throw new AccessDeniedException("Out of write scope");
        }
        return children.stream().map(child -> child.student().id()).toList();
    }

    /** Rate then amount, exactly one. */
    static BigDecimal[] value(@Nullable DiscountValue value, String field) {
        if (value == null || (value.getRate() == null) == (value.getAmount() == null)) {
            throw new FieldValidationException(field, ProblemCodes.DISCOUNT_RATE_OR_AMOUNT);
        }
        return new BigDecimal[] {
            value.getRate() == null ? null : new BigDecimal(value.getRate()),
            value.getAmount() == null ? null : money(value.getAmount())
        };
    }

    static BigDecimal money(String value) {
        return new BigDecimal(value).setScale(PlanPrices.MONEY_SCALE);
    }

    private static String reason(String value) {
        String reason = value.strip();
        if (reason.isEmpty()) {
            throw new FieldValidationException("reason", ProblemCodes.VALIDATION_REQUIRED);
        }
        return reason;
    }

    private <T> T write(String action, String targetType, @Nullable UUID targetId, Supplier<T> work) {
        return auditLog.guard(entry(action, targetType, targetId), () -> transactions.inTransaction(work));
    }

    private AuditEntry entry(String action, String targetType, @Nullable UUID targetId) {
        AuditEntry entry = AuditEntry.builder(action)
                .tenantId(tenantContext.requireTenant())
                .target(targetType, targetId)
                .build();
        return targetType.equals(TARGET_FAMILY) && targetId != null
                ? entry.withContext(TARGET_FAMILY, targetId)
                : entry;
    }
}
