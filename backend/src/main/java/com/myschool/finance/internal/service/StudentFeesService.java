package com.myschool.finance.internal.service;

import static com.myschool.finance.FinanceAuditActions.STUDENT_FEES_FIRST_MONTH_CHANGED;
import static com.myschool.student.StudentAuditActions.TARGET_STUDENT;

import com.myschool.academic.AcademicStructureApi;
import com.myschool.academic.AcademicYearRef;
import com.myschool.academic.OfferedLevelRef;
import com.myschool.api.model.FamilyFeeChild;
import com.myschool.api.model.FamilyFees;
import com.myschool.api.model.FormerSchoolFees;
import com.myschool.api.model.OnceFeeChange;
import com.myschool.api.model.StaffMark;
import com.myschool.api.model.StudentFeeAction;
import com.myschool.api.model.StudentFeeEffect;
import com.myschool.api.model.StudentFeeEffectRequest;
import com.myschool.api.model.StudentFees;
import com.myschool.api.model.StudentFirstMonthRequest;
import com.myschool.api.model.StudentStatus;
import com.myschool.finance.internal.domain.Fee;
import com.myschool.finance.internal.domain.FeeKind;
import com.myschool.finance.internal.domain.FeePeriod;
import com.myschool.finance.internal.domain.FeePlan;
import com.myschool.finance.internal.domain.FeeRhythm;
import com.myschool.finance.internal.domain.Installment;
import com.myschool.finance.internal.domain.InstallmentStore;
import com.myschool.finance.internal.domain.StaffFamily;
import com.myschool.finance.internal.domain.StudentDiscount;
import com.myschool.finance.internal.domain.StudentFeeFile;
import com.myschool.finance.internal.domain.StudentFeeFileRepository;
import com.myschool.finance.internal.domain.Subscription;
import com.myschool.finance.internal.service.InstallmentPlanner.Change;
import com.myschool.finance.internal.service.InstallmentPlanner.Result;
import com.myschool.finance.internal.service.PlanPrices.Amount;
import com.myschool.finance.internal.service.StudentFeeEngine.Account;
import com.myschool.platform.EstablishmentApi;
import com.myschool.shared.audit.AuditEntry;
import com.myschool.shared.audit.AuditLog;
import com.myschool.shared.persistence.Transactions;
import com.myschool.shared.security.EstablishmentAccess;
import com.myschool.shared.tenant.TenantContext;
import com.myschool.shared.web.ApiProblemException;
import com.myschool.shared.web.FieldValidationException;
import com.myschool.shared.web.ProblemCodes;
import com.myschool.student.EnrolledStudent;
import com.myschool.student.EnrollmentLifecycle.Key;
import com.myschool.student.EnrollmentLifecycle.LevelChange;
import com.myschool.student.StudentApi;
import com.myschool.student.StudentRef;
import com.myschool.student.VisibleStudent;
import jakarta.persistence.EntityManager;
import jakarta.persistence.LockModeType;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.jspecify.annotations.Nullable;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;

/** What a student and a family have to pay, and the effect of an action before it is confirmed (F-104). */
@Service
@RequiredArgsConstructor
public class StudentFeesService {

    private static final String[] MANAGE = {"OWNER", "DIRECTOR"};
    private static final String[] READ = {"OWNER", "DIRECTOR", "SECRETARY", "ACCOUNTANT"};

    private static final Set<StudentFeeAction> FOR_MANAGERS = Set.of(
            StudentFeeAction.FIRST_MONTH,
            StudentFeeAction.INDIVIDUAL_DISCOUNT,
            StudentFeeAction.END_DISCOUNT,
            StudentFeeAction.CORRECT);

    private final StudentFeeEngine engine;
    private final EnrollmentFees enrollmentFees;
    private final SubscriptionService subscriptions;
    private final FeeAdjustmentService adjustments;
    private final StudentFeeViews views;
    private final FeePlanViews planViews;
    private final FeePlanService plans;
    private final StudentFeeFileRepository fileRepository;
    private final InstallmentStore store;
    private final AcademicStructureApi academic;
    private final StudentApi studentApi;
    private final EstablishmentApi establishmentApi;
    private final EstablishmentAccess access;
    private final Transactions transactions;
    private final TenantContext tenantContext;
    private final AuditLog auditLog;
    private final EntityManager entityManager;

    // ------------------------------------------------------------------------------------- read

    /** AC-16, AC-35: in the establishment and year where the fees were charged. */
    public StudentFees get(UUID establishmentId, UUID academicYearId, UUID studentId) {
        return transactions.readOnly(() -> view(plans.requireYear(establishmentId, academicYearId), studentId));
    }

    private StudentFees view(AcademicYearRef year, UUID studentId) {
        EnrolledStudent student = requireStudent(year, studentId);
        PlanPrices prices = engine.activePlan(year.establishmentId(), year.id(), false)
                .map(engine::prices)
                .orElse(null);
        StudentFeeFile file = fileRepository
                .findByStudentIdAndAcademicYearId(studentId, year.id())
                .orElse(null);
        return views.fees(
                year,
                student,
                prices,
                file,
                store.ofStudents(List.of(studentId), year.id()),
                file == null
                        ? List.of()
                        : engine.rights(List.of(file), year.id()).get(studentId).discounts(),
                engine.subscriptions(List.of(studentId), year.id()).getOrDefault(studentId, List.of()));
    }

    /** AC-16, AC-42: the current school year of each child; out of scope, names and establishment only. */
    public FamilyFees family(UUID familyId) {
        return transactions.readOnly(() -> {
            List<VisibleStudent> children = studentApi
                    .visibleFamily(familyId)
                    .orElseThrow(() -> ApiProblemException.notFound(ProblemCodes.FAMILY_NOT_FOUND));
            BigDecimal total = BigDecimal.ZERO.setScale(PlanPrices.MONEY_SCALE);
            List<FamilyFeeChild> items = new ArrayList<>();
            for (VisibleStudent child : children) {
                StudentRef student = child.student();
                FamilyFeeChild item = new FamilyFeeChild()
                        .inScope(child.inScope())
                        .establishment(views.establishment(student.establishmentId()))
                        .lastNameFr(student.names().lastNameFr())
                        .firstNameFr(student.names().firstNameFr())
                        .lastNameAr(student.names().lastNameAr())
                        .firstNameAr(student.names().firstNameAr());
                if (child.inScope()) {
                    item.id(student.id())
                            .matricule(student.matricule())
                            .status(StudentStatus.fromValue(student.status().name()));
                    total = total.add(charged(student, item)).add(chargedElsewhere(student, item));
                }
                items.add(item);
            }
            StaffFamily mark = engine.staffFamilies(List.of(familyId)).get(familyId);
            return new FamilyFees()
                    .staffMark(
                            mark == null
                                    ? null
                                    : new StaffMark()
                                            .version(mark.getVersion())
                                            .fromMonth(FeePlanViews.month(mark.getFromMonth())))
                    .children(items)
                    .total(FeePlanViews.money(total))
                    .complete(children.stream().allMatch(VisibleStudent::inScope))
                    .canManage(children.stream()
                            .anyMatch(child -> access.can(child.student().establishmentId(), MANAGE)));
        });
    }

    private BigDecimal charged(StudentRef student, FamilyFeeChild item) {
        BigDecimal none = BigDecimal.ZERO.setScale(PlanPrices.MONEY_SCALE);
        Optional<AcademicYearRef> current = academic.currentYear(student.establishmentId(), planViews.today());
        Optional<EnrolledStudent> enrolled = current.flatMap(year -> studentApi.findEnrolled(student.id(), year.id()));
        if (enrolled.isEmpty()) {
            return none;
        }
        AcademicYearRef year = current.get();
        StudentFeeFile file = fileRepository
                .findByStudentIdAndAcademicYearId(student.id(), year.id())
                .orElse(null);
        PlanPrices prices = engine.activePlan(year.establishmentId(), year.id(), false)
                .map(engine::prices)
                .orElse(null);
        List<Installment> rows = store.ofStudents(List.of(student.id()), year.id()).stream()
                .filter(Installment::active)
                .toList();
        BigDecimal total = InstallmentPlanner.total(rows);
        item.academicYearId(year.id())
                .state(StudentFeeViews.state(prices, file, enrolled.get().offeredLevelId()))
                .total(FeePlanViews.money(total))
                .discount(rows.stream()
                        .filter(row -> row.discountType() != null)
                        .max(Comparator.comparing(Installment::startDate))
                        .map(StudentFeeViews::discount)
                        .orElse(null));
        return total;
    }

    /** AC-35: what is still due to a school the student left this year stays the family's (rule 7). */
    private BigDecimal chargedElsewhere(StudentRef student, FamilyFeeChild item) {
        LocalDate today = planViews.today();
        BigDecimal total = BigDecimal.ZERO.setScale(PlanPrices.MONEY_SCALE);
        List<FormerSchoolFees> others = new ArrayList<>();
        for (StudentFeeFile file : fileRepository.findByStudentIdIn(List.of(student.id()))) {
            AcademicYearRef year = academic.findYear(file.getAcademicYearId()).orElseThrow();
            if (file.getEstablishmentId().equals(student.establishmentId())
                    || year.endDate().isBefore(today)
                    || !access.can(file.getEstablishmentId(), READ)) {
                continue;
            }
            BigDecimal due = InstallmentPlanner.total(store.ofStudents(List.of(student.id()), year.id()));
            if (due.signum() > 0) {
                total = total.add(due);
                others.add(new FormerSchoolFees()
                        .establishment(views.establishment(file.getEstablishmentId()))
                        .academicYearId(year.id())
                        .total(FeePlanViews.money(due)));
            }
        }
        item.formerSchools(others);
        return total;
    }

    // ------------------------------------------------------------------------------------- first month

    /** AC-14. */
    public StudentFees setFirstMonth(
            UUID establishmentId, UUID academicYearId, UUID studentId, StudentFirstMonthRequest request) {
        AuditEntry entry = AuditEntry.builder(STUDENT_FEES_FIRST_MONTH_CHANGED)
                .tenantId(tenantContext.requireTenant())
                .target(TARGET_STUDENT, studentId)
                .build();
        return auditLog.guard(
                entry,
                () -> transactions.inTransaction(() -> {
                    AcademicYearRef year = plans.requireOpenYear(establishmentId, academicYearId);
                    // locked first: a change of level may be waiting to commit
                    studentApi.lockStudentForUpdate(studentId);
                    EnrolledStudent student = requireStudent(year, studentId);
                    FeePlan plan = engine.activePlan(establishmentId, academicYearId, true)
                            .orElseThrow(() -> ApiProblemException.conflict(ProblemCodes.FEE_PLAN_NOT_ACTIVE));
                    StudentFeeFile file = fileRepository
                            .findByStudentIdAndAcademicYearId(studentId, academicYearId)
                            .orElseThrow(() -> ApiProblemException.notFound(ProblemCodes.STUDENT_NOT_FOUND));
                    entityManager.refresh(file, LockModeType.PESSIMISTIC_WRITE);
                    if (!Objects.equals(file.getVersion(), request.getVersion())) {
                        throw ApiProblemException.conflict(ProblemCodes.RESOURCE_CONFLICT);
                    }
                    file.setChargedFrom(firstMonth(request.getMonth(), "month", plan, file, year));
                    fileRepository.saveAndFlush(file);
                    List<Installment> rows = store.ofStudents(List.of(studentId), academicYearId);
                    Result result = engine.planner(engine.prices(plan), rows)
                            .plan(
                                    StudentFeeEngine.subject(
                                            file,
                                            student.offeredLevelId(),
                                            engine.rights(List.of(file), academicYearId)
                                                    .get(studentId)),
                                    rows,
                                    new Change.FirstMonth());
                    if (result.paidKept() > 0) {
                        throw ApiProblemException.conflict(ProblemCodes.INSTALLMENT_PAID);
                    }
                    engine.write(List.of(result));
                    auditLog.record(entry);
                    return view(year, studentId);
                }));
    }

    private static LocalDate firstMonth(
            @Nullable String value, String field, FeePlan plan, StudentFeeFile file, AcademicYearRef year) {
        return FeePeriods.parse(value)
                .filter(FeePeriods.months(year)::contains)
                .map(month -> month.atDay(1))
                .filter(month -> !month.isBefore(plan.getBillingStartMonth())
                        && (file.getEndedOn() == null || !month.isAfter(file.getEndedOn())))
                .orElseThrow(() -> new FieldValidationException(field, ProblemCodes.FEE_MONTH_INVALID));
    }

    // ------------------------------------------------------------------------------------- previews

    /** AC-32, AC-37, AC-39: the same calculation as the action, nothing written. */
    public StudentFeeEffect effect(
            UUID establishmentId, UUID academicYearId, UUID studentId, StudentFeeEffectRequest request) {
        return transactions.readOnly(() -> {
            AcademicYearRef year = plans.requireYear(establishmentId, academicYearId);
            EnrolledStudent student = requireStudent(year, studentId);
            StudentFeeAction action = request.getAction();
            if (FOR_MANAGERS.contains(action) && !canManage(year)
                    || action == StudentFeeAction.CHANGE_ESTABLISHMENT && !access.can(establishmentId, "OWNER")) {
                throw new AccessDeniedException("Not a role of this action");
            }
            List<Installment> rows = store.ofStudents(List.of(studentId), academicYearId);
            // empty while the plan is a draft: nothing is charged yet
            Account account = engine.account(student, academicYearId, false).orElse(null);
            return switch (action) {
                case CHANGE_LEVEL -> levelEffect(request, year, student, account, rows);
                case ARCHIVE -> {
                    // as the archive does: the last placement keeps at least one day
                    LocalDate date = required(request.getDate(), "date");
                    yield departure(
                            year,
                            studentId,
                            account,
                            rows,
                            date.isBefore(student.placedOn()) ? student.placedOn() : date);
                }
                case CHANGE_ESTABLISHMENT ->
                    arrival(request, student, departure(year, studentId, account, rows, yesterday()));
                case CANCEL_ENROLLMENT ->
                    totals(rows, BigDecimal.ZERO)
                            .cancelled(FeePlanViews.money(InstallmentPlanner.total(rows)))
                            .blockedBy(enrollmentFees
                                    .refusal(establishmentId, academicYearId, List.of(studentId), rows, false)
                                    .orElse(null));
                case FIRST_MONTH -> {
                    if (account == null) {
                        yield unchanged(rows);
                    }
                    StudentFeeFile file = account.file();
                    LocalDate month = firstMonth(
                            request.getFromMonth(),
                            "fromMonth",
                            account.prices().plan(),
                            file,
                            year);
                    var subject = new InstallmentPlanner.Subject(
                            studentId,
                            establishmentId,
                            student.offeredLevelId(),
                            account.rights(),
                            month,
                            file.getEndedOn());
                    yield of(engine.planner(account.prices(), rows).plan(subject, rows, new Change.FirstMonth()));
                }
                case SUBSCRIBE -> subscribe(request, year, student, account, rows);
                case END_SUBSCRIPTION -> endSubscription(request, year, studentId, account, rows);
                case INDIVIDUAL_DISCOUNT -> individualDiscount(request, year, account);
                case END_DISCOUNT -> endDiscount(request, year, studentId, account);
                case CORRECT -> correction(request, establishmentId, studentId, rows);
            };
        });
    }

    /** {@code schoolServiceId}, {@code fromMonth}, {@code toMonth}; a refusal is {@code blockedBy}. */
    private StudentFeeEffect subscribe(
            StudentFeeEffectRequest request,
            AcademicYearRef year,
            EnrolledStudent student,
            @Nullable Account account,
            List<Installment> rows) {
        UUID serviceId = required(request.getSchoolServiceId(), "schoolServiceId");
        LocalDate from = FeePeriods.monthOf(year, request.getFromMonth(), "fromMonth");
        LocalDate to = SubscriptionService.lastMonth(year, request.getToMonth(), from, null, "toMonth");
        List<Subscription> known = engine.subscriptions(List.of(student.studentId()), year.id())
                .getOrDefault(student.studentId(), List.of());
        if (SubscriptionService.overlaps(known, serviceId, from, to)) {
            return unchanged(rows).blockedBy(ProblemCodes.SUBSCRIPTION_OVERLAP);
        }
        if (account == null) {
            return unchanged(rows);
        }
        if (!account.prices().hasPrice(serviceId, student.offeredLevelId(), from)) {
            return unchanged(rows).blockedBy(ProblemCodes.SERVICE_NOT_PRICED).priceMissing(true);
        }
        Result result = subscriptions.planAdd(
                account, SubscriptionService.subscription(student.studentId(), year, serviceId, from, to));
        return withPeriod(of(result), rows, result);
    }

    /** {@code subscriptionId}, {@code toMonth} = last month charged. */
    private StudentFeeEffect endSubscription(
            StudentFeeEffectRequest request,
            AcademicYearRef year,
            UUID studentId,
            @Nullable Account account,
            List<Installment> rows) {
        Subscription item =
                subscriptions.find(year.establishmentId(), required(request.getSubscriptionId(), "subscriptionId"));
        if (!item.getStudentId().equals(studentId) || !item.getAcademicYearId().equals(year.id())) {
            throw ApiProblemException.notFound(ProblemCodes.SUBSCRIPTION_NOT_FOUND);
        }
        LocalDate last = SubscriptionService.lastMonth(
                year, required(request.getToMonth(), "toMonth"), item.getFromMonth(), item.getToMonth(), "toMonth");
        return (account == null ? unchanged(rows) : of(subscriptions.planEnd(account, item, last)))
                .subscriptionsEnded(1);
    }

    /** {@code feeId}, {@code value}, {@code fromMonth}, {@code toMonth}. */
    private StudentFeeEffect individualDiscount(
            StudentFeeEffectRequest request, AcademicYearRef year, @Nullable Account account) {
        requireActive(account);
        UUID feeId = required(request.getFeeId(), "feeId");
        FeeAdjustmentService.requireFee(account, feeId, "feeId");
        BigDecimal[] value = FeeAdjustmentService.value(request.getValue(), "value");
        LocalDate from = FeePeriods.monthOf(year, request.getFromMonth(), "fromMonth");
        LocalDate to = SubscriptionService.lastMonth(year, request.getToMonth(), from, null, "toMonth");
        if (FeeAdjustmentService.overlaps(account.rights(), feeId, from, to)) {
            return unchanged(account.rows()).blockedBy(ProblemCodes.STUDENT_DISCOUNT_OVERLAP);
        }
        Result result =
                adjustments.planGive(account, FeeAdjustmentService.individual(account, feeId, value, from, to, null));
        return withPeriod(of(result), account.rows(), result);
    }

    /** {@code studentDiscountId}, {@code toMonth} = last month with the discount. */
    private StudentFeeEffect endDiscount(
            StudentFeeEffectRequest request, AcademicYearRef year, UUID studentId, @Nullable Account account) {
        requireActive(account);
        StudentDiscount discount =
                adjustments.find(year.establishmentId(), required(request.getStudentDiscountId(), "studentDiscountId"));
        if (!discount.getStudentFeeFileId().equals(account.file().getId())) {
            throw ApiProblemException.notFound(ProblemCodes.STUDENT_DISCOUNT_NOT_FOUND);
        }
        LocalDate last = FeePeriods.parse(required(request.getToMonth(), "toMonth"))
                .map(month -> month.atDay(1))
                .orElse(null);
        FeeAdjustmentService.checkLast(discount, year, last, "toMonth");
        Result result = adjustments.planEnd(account, discount, last);
        return withPeriod(of(result), account.rows(), result);
    }

    /** {@code installmentId}, {@code amount}. */
    private StudentFeeEffect correction(
            StudentFeeEffectRequest request, UUID establishmentId, UUID studentId, List<Installment> rows) {
        Installment row =
                adjustments.findInstallment(establishmentId, required(request.getInstallmentId(), "installmentId"));
        if (!row.studentId().equals(studentId)) {
            throw ApiProblemException.notFound(ProblemCodes.INSTALLMENT_NOT_FOUND);
        }
        BigDecimal amount = FeeAdjustmentService.money(required(request.getAmount(), "amount"));
        BigDecimal before = InstallmentPlanner.total(rows);
        String refusal = adjustments.correctionRefusal(row);
        return refusal != null
                ? unchanged(rows).blockedBy(refusal)
                : totals(rows, before.subtract(row.amount()).add(amount));
    }

    private static void requireActive(@Nullable Account account) {
        if (account == null) {
            throw ApiProblemException.conflict(ProblemCodes.FEE_PLAN_NOT_ACTIVE);
        }
    }

    /** The first period that changes, before and after. */
    private static StudentFeeEffect withPeriod(StudentFeeEffect effect, List<Installment> rows, Result result) {
        Map<UUID, Installment> before = rows.stream().collect(Collectors.toMap(Installment::id, row -> row));
        java.util.stream.Stream.concat(result.created().stream(), result.repriced().stream())
                .min(Comparator.comparing(Installment::startDate))
                .ifPresent(row -> effect.firstPeriodStart(row.startDate())
                        .periodAmountBefore(
                                row.id() == null
                                        ? null
                                        : FeePlanViews.money(
                                                before.get(row.id()).amount()))
                        .periodAmountAfter(FeePlanViews.money(row.amount())));
        return effect;
    }

    private StudentFeeEffect levelEffect(
            StudentFeeEffectRequest request,
            AcademicYearRef year,
            EnrolledStudent student,
            @Nullable Account account,
            List<Installment> rows) {
        UUID levelId = required(request.getOfferedLevelId(), "offeredLevelId");
        Set<UUID> levels = academic.offeredLevels(year.id()).stream()
                .map(OfferedLevelRef::id)
                .collect(Collectors.toSet());
        if (!levels.contains(levelId)) {
            throw new FieldValidationException("offeredLevelId", ProblemCodes.ENROLLMENT_LEVEL_INVALID);
        }
        if (account == null) {
            return unchanged(rows);
        }
        StudentFeeFile file = account.file();
        PlanPrices prices = account.prices();
        LocalDate from = request.getDate() == null ? planViews.today() : request.getDate();
        LocalDate month = request.getFromMonth() == null
                ? null
                : firstMonth(request.getFromMonth(), "fromMonth", prices.plan(), file, year);
        LevelChange change = new LevelChange(
                new Key(student.studentId(), year.establishmentId(), year.id()),
                student.offeredLevelId(),
                levelId,
                from,
                month,
                chosenOnceFees(request, year));
        Change.NewLevel newLevel = EnrollmentFees.newLevel(student.enrolledOn(), change);
        Result result = engine.plan(account.at(levelId), newLevel);
        StudentFeeEffect effect = of(result).priceMissing(!prices.hasTuition(levelId));
        // the first tuition period that changes, before and after
        Set<UUID> tuition = prices.fees().stream()
                .filter(fee -> fee.getKind() == FeeKind.TUITION && fee.getRhythm() != FeeRhythm.ONCE)
                .map(Fee::getId)
                .collect(Collectors.toSet());
        Map<UUID, Installment> before =
                rows.stream().filter(Installment::active).collect(Collectors.toMap(Installment::id, row -> row));
        result.repriced().stream()
                .filter(row -> tuition.contains(row.feeId()))
                .min(Comparator.comparing(Installment::startDate))
                .ifPresent(row -> effect.firstPeriodStart(row.startDate())
                        .periodAmountBefore(
                                FeePlanViews.money(before.get(row.id()).amount()))
                        .periodAmountAfter(FeePlanViews.money(row.amount())));
        if (!newLevel.everything()) {
            effect.onceFees(onceFees(prices, account.rights(), levelId, rows));
        }
        return effect;
    }

    /** AC-33: ticked by OWNER or DIRECTOR, so counted in the totals. */
    private Set<UUID> chosenOnceFees(StudentFeeEffectRequest request, AcademicYearRef year) {
        if (request.getOnceFeeIds() == null || request.getOnceFeeIds().isEmpty()) {
            return Set.of();
        }
        if (!canManage(year)) {
            throw new AccessDeniedException("Fees charged once are for OWNER and DIRECTOR");
        }
        return Set.copyOf(request.getOnceFeeIds());
    }

    /** AC-33: fees charged once that differ at the new level. */
    private List<OnceFeeChange> onceFees(PlanPrices prices, Rights rights, UUID levelId, List<Installment> rows) {
        List<OnceFeeChange> changes = new ArrayList<>();
        for (Fee fee : prices.automaticFees()) {
            if (fee.getRhythm() != FeeRhythm.ONCE || fee.getStoppedFrom() != null) {
                continue;
            }
            Installment row = rows.stream()
                    .filter(item -> item.active() && item.feeId().equals(fee.getId()))
                    .findFirst()
                    .orElse(null);
            LocalDate when = row != null
                    ? row.dueDate()
                    : prices.periodsOf(fee).stream()
                            .map(FeePeriod::getDueDate)
                            .filter(Objects::nonNull)
                            .findFirst()
                            .orElse(planViews.today());
            LocalDate owed = prices.periodsOf(fee).stream()
                    .findFirst()
                    .map(period -> prices.notBeforeItsPrice(fee, period, levelId, when))
                    .orElse(when);
            BigDecimal after =
                    prices.amount(fee, levelId, owed, rights).map(Amount::net).orElse(null);
            BigDecimal current = row == null ? null : row.amount();
            boolean same = current == null ? after == null : after != null && current.compareTo(after) == 0;
            if (!same) {
                changes.add(new OnceFeeChange()
                        .feeId(fee.getId())
                        .nameFr(fee.getNameFr())
                        .nameAr(fee.getNameAr())
                        .before(FeePlanViews.money(current))
                        .after(FeePlanViews.money(after)));
            }
        }
        return changes;
    }

    private StudentFeeEffect departure(
            AcademicYearRef year,
            UUID studentId,
            @Nullable Account account,
            List<Installment> rows,
            LocalDate lastDay) {
        int ended =
                (int) engine.subscriptions(List.of(studentId), year.id()).getOrDefault(studentId, List.of()).stream()
                        .filter(item -> EnrollmentFees.endsWith(item, lastDay))
                        .count();
        if (account == null) {
            return unchanged(rows).subscriptionsEnded(ended);
        }
        Result result = enrollmentFees.departure(account, lastDay);
        return of(result)
                .subscriptionsEnded(ended)
                .staysDue(FeePlanViews.money(result.after()))
                .cancelled(FeePlanViews.money(result.cancelledTotal()));
    }

    /** AC-35: what the new establishment will charge. */
    private StudentFeeEffect arrival(
            StudentFeeEffectRequest request, EnrolledStudent student, StudentFeeEffect effect) {
        UUID target = required(request.getEstablishmentId(), "establishmentId");
        if (!access.can(target, "OWNER") || !establishmentApi.exists(target)) {
            throw new FieldValidationException("establishmentId", ProblemCodes.VALIDATION_INVALID);
        }
        UUID levelId = request.getOfferedLevelId();
        AcademicYearRef year = academic.currentYear(target, planViews.today()).orElse(null);
        FeePlan plan = year == null
                ? null
                : engine.activePlan(target, year.id(), false).orElse(null);
        if (levelId == null || plan == null) {
            return effect;
        }
        PlanPrices prices = engine.prices(plan);
        int rank =
                engine.siblingRanks(List.of(student.studentId()), year, false).getOrDefault(student.studentId(), 1);
        LocalDate today = planViews.today();
        StaffFamily mark = engine.staffFamilies(List.of(student.familyId())).get(student.familyId());
        Rights rights = new Rights(rank, StudentFeeEngine.automaticDiscounts(rank, mark, year), List.of());
        return effect.priceMissing(!prices.hasTuition(levelId))
                .newEstablishmentPeriodAmount(sum(prices, FeeKind.TUITION, levelId, today, rights))
                .newEstablishmentRegistrationFee(sum(prices, FeeKind.REGISTRATION, levelId, today, rights));
    }

    private static @Nullable String sum(PlanPrices prices, FeeKind kind, UUID levelId, LocalDate when, Rights rights) {
        return prices.fees().stream()
                .filter(fee -> fee.getKind() == kind && fee.getStoppedFrom() == null)
                .flatMap(fee -> prices.amount(fee, levelId, when, rights).stream())
                .map(Amount::net)
                .reduce(BigDecimal::add)
                .map(FeePlanViews::money)
                .orElse(null);
    }

    private static StudentFeeEffect of(Result result) {
        String none = FeePlanViews.money(BigDecimal.ZERO);
        return new StudentFeeEffect()
                .totalBefore(FeePlanViews.money(result.before()))
                .totalAfter(FeePlanViews.money(result.after()))
                .difference(FeePlanViews.money(result.after().subtract(result.before())))
                .staysDue(none)
                .cancelled(FeePlanViews.money(result.cancelledTotal()))
                .onceFees(List.of())
                .subscriptionsEnded(0)
                .priceMissing(false)
                .correctedKept(result.correctedKept())
                .dueKept(result.dueKept());
    }

    private static StudentFeeEffect totals(List<Installment> rows, BigDecimal after) {
        BigDecimal before = InstallmentPlanner.total(rows);
        return of(new Result(List.of(), List.of(), List.of(), before, after, 0, 0, List.of()));
    }

    private static StudentFeeEffect unchanged(List<Installment> rows) {
        return totals(rows, InstallmentPlanner.total(rows));
    }

    // ---------------------------------------------------------------------------------- helpers

    private EnrolledStudent requireStudent(AcademicYearRef year, UUID studentId) {
        return studentApi
                .findEnrolled(studentId, year.id())
                .orElseThrow(() -> ApiProblemException.notFound(ProblemCodes.STUDENT_NOT_FOUND));
    }

    private boolean canManage(AcademicYearRef year) {
        return access.can(year.establishmentId(), MANAGE);
    }

    private LocalDate yesterday() {
        return planViews.today().minusDays(1);
    }

    private static <T> T required(@Nullable T value, String field) {
        if (value == null) {
            throw new FieldValidationException(field, ProblemCodes.VALIDATION_REQUIRED);
        }
        return value;
    }
}
