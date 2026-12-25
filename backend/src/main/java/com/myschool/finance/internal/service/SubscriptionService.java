package com.myschool.finance.internal.service;

import static com.myschool.finance.FinanceAuditActions.SUBSCRIPTION_CANCELLED;
import static com.myschool.finance.FinanceAuditActions.SUBSCRIPTION_CREATED;
import static com.myschool.finance.FinanceAuditActions.SUBSCRIPTION_ENDED;
import static com.myschool.student.StudentAuditActions.TARGET_STUDENT;

import com.myschool.academic.AcademicYearRef;
import com.myschool.api.model.FeeStudentRef;
import com.myschool.api.model.PaidInstallmentsChoice;
import com.myschool.api.model.SubscriptionCreateRequest;
import com.myschool.api.model.SubscriptionEndRequest;
import com.myschool.api.model.SubscriptionList;
import com.myschool.finance.internal.domain.FeeReview.Type;
import com.myschool.finance.internal.domain.SchoolService;
import com.myschool.finance.internal.domain.SchoolServiceRepository;
import com.myschool.finance.internal.domain.Subscription;
import com.myschool.finance.internal.domain.SubscriptionRepository;
import com.myschool.finance.internal.service.InstallmentPlanner.Change;
import com.myschool.finance.internal.service.InstallmentPlanner.Paid;
import com.myschool.finance.internal.service.InstallmentPlanner.Result;
import com.myschool.finance.internal.service.StudentFeeEngine.Account;
import com.myschool.shared.audit.AuditEntry;
import com.myschool.shared.audit.AuditLog;
import com.myschool.shared.persistence.Transactions;
import com.myschool.shared.security.EstablishmentAccess;
import com.myschool.shared.tenant.TenantContext;
import com.myschool.shared.web.ApiProblem.FieldError;
import com.myschool.shared.web.ApiProblemException;
import com.myschool.shared.web.FieldValidationException;
import com.myschool.shared.web.ProblemCodes;
import com.myschool.student.EnrolledStudent;
import com.myschool.student.PaidInstallments;
import com.myschool.student.StudentApi;
import jakarta.persistence.EntityManager;
import jakarta.persistence.EntityNotFoundException;
import jakarta.persistence.LockModeType;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.jspecify.annotations.Nullable;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;

/**
 * Canteen, transport and the other services of a student (F-104 AC-18..AC-22). Lock order: service, students,
 * plan. While the plan is a draft, a subscription is only kept: activation charges it.
 */
@Service
@RequiredArgsConstructor
public class SubscriptionService {

    private final SubscriptionRepository repository;
    private final SchoolServiceRepository serviceRepository;
    private final FeePlanService plans;
    private final FeePlanViews planViews;
    private final StudentFeeEngine engine;
    private final StudentFeeViews views;
    private final FeeReviews reviews;
    private final StudentApi studentApi;
    private final EstablishmentAccess access;
    private final Transactions transactions;
    private final TenantContext tenantContext;
    private final AuditLog auditLog;
    private final EntityManager entityManager;

    /** AC-22: by name, ended ones included. */
    public SubscriptionList list(UUID establishmentId, UUID academicYearId, UUID schoolServiceId) {
        return transactions.readOnly(() -> {
            AcademicYearRef year = plans.requireYear(establishmentId, academicYearId);
            SchoolService service = requireService(establishmentId, schoolServiceId);
            return view(year, repository.findBySchoolServiceIdAndAcademicYearId(service.getId(), academicYearId));
        });
    }

    /** AC-18..AC-20, AC-22: all or none. */
    public SubscriptionList add(
            UUID establishmentId, UUID academicYearId, UUID schoolServiceId, SubscriptionCreateRequest request) {
        return auditLog.guard(
                entry(SUBSCRIPTION_CREATED, null),
                () -> transactions.inTransaction(() -> {
                    AcademicYearRef year = plans.requireOpenYear(establishmentId, academicYearId);
                    SchoolService service = requireService(establishmentId, schoolServiceId);
                    // AC-23: not deactivated meanwhile
                    entityManager.refresh(service, LockModeType.PESSIMISTIC_READ);
                    if (!service.getActive()) {
                        throw ApiProblemException.notFound(ProblemCodes.SERVICE_NOT_FOUND);
                    }
                    LocalDate from = FeePeriods.monthOf(year, request.getFromMonth(), "fromMonth");
                    LocalDate to = lastMonth(year, request.getToMonth(), from, null, "toMonth");
                    if (from.isBefore(currentMonth()) && !access.can(establishmentId, "OWNER", "DIRECTOR")) {
                        throw new AccessDeniedException("A past month is for OWNER and DIRECTOR");
                    }
                    List<UUID> ids = request.getStudentIds();
                    ids.stream().distinct().sorted().forEach(studentApi::lockStudentForUpdate);
                    Map<UUID, EnrolledStudent> students = enrolled(year, ids);
                    checkStudents(ids, students);
                    Map<UUID, Account> accounts =
                            engine.accounts(establishmentId, academicYearId, students.values(), true);
                    Map<UUID, List<Subscription>> known = engine.subscriptions(ids, academicYearId);
                    refuse(
                            ids,
                            ProblemCodes.SUBSCRIPTION_OVERLAP,
                            id -> overlaps(known.getOrDefault(id, List.of()), schoolServiceId, from, to));
                    refuse(
                            ids,
                            ProblemCodes.SERVICE_NOT_PRICED,
                            id -> accounts.containsKey(id)
                                    && !accounts.get(id)
                                            .prices()
                                            .hasPrice(
                                                    schoolServiceId,
                                                    accounts.get(id).offeredLevelId(),
                                                    from));

                    List<Subscription> added = ids.stream()
                            .map(id -> subscription(id, year, schoolServiceId, from, to))
                            .toList();
                    repository.saveAllAndFlush(added);
                    engine.write(added.stream()
                            .filter(item -> accounts.containsKey(item.getStudentId()))
                            .map(item -> planAdd(accounts.get(item.getStudentId()), item))
                            .toList());
                    // months of a subscription ended before that are owed again have nothing left to decide
                    added.stream()
                            .filter(item -> accounts.containsKey(item.getStudentId()))
                            .forEach(item -> {
                                Account account = accounts.get(item.getStudentId());
                                reviews.recheck(account.with(account.rights().with(item)));
                            });
                    ids.forEach(id -> auditLog.record(entry(SUBSCRIPTION_CREATED, id)));
                    return view(year, added);
                }));
    }

    /** AC-21, rule 4: later periods are cancelled; what a SECRETARY may not lower is to be decided. */
    public com.myschool.api.model.Subscription end(
            UUID establishmentId, UUID subscriptionId, SubscriptionEndRequest request) {
        PaidInstallments paid = paidChoice(request.getPaidInstallmentsChoice(), establishmentId);
        return change(establishmentId, subscriptionId, request.getVersion(), SUBSCRIPTION_ENDED, (year, item) -> {
            LocalDate last =
                    lastMonth(year, request.getLastMonth(), item.getFromMonth(), item.getToMonth(), "lastMonth");
            Optional<Account> account = account(year, item);
            Optional<Result> result = account.map(known -> planEnd(known, item, last));
            item.setToMonth(last);
            repository.saveAndFlush(item);
            account.ifPresent(known -> {
                engine.write(List.of(EnrollmentFees.chosen(result.orElseThrow(), paid)));
                reviews.paid(
                        Type.PAID_AFTER_SUBSCRIPTION_END,
                        known.file(),
                        result.get().paid().stream().map(Paid::row).toList(),
                        null,
                        Subscription.lastDay(last),
                        paid);
                reviews.stillDue(
                        Type.DUE_AFTER_SUBSCRIPTION_END,
                        known.file(),
                        result.get().stillDue(),
                        null,
                        Subscription.lastDay(last));
            });
            return view(year, List.of(item)).getContent().getFirst();
        });
    }

    /** F-105 AC-30: LATER by default; the two others are for OWNER and DIRECTOR. */
    PaidInstallments paidChoice(@Nullable PaidInstallmentsChoice choice, UUID establishmentId) {
        PaidInstallments paid = choice == null ? PaidInstallments.LATER : PaidInstallments.valueOf(choice.name());
        if (paid != PaidInstallments.LATER && !access.can(establishmentId, "OWNER", "DIRECTOR")) {
            throw new AccessDeniedException("Paid installments are for OWNER and DIRECTOR");
        }
        return paid;
    }

    /** AC-21: made by mistake; its installments are cancelled with it. */
    public void cancel(UUID establishmentId, UUID subscriptionId, Long version) {
        change(establishmentId, subscriptionId, version, SUBSCRIPTION_CANCELLED, (year, item) -> {
            Optional<Result> result = account(year, item).map(known -> planCancel(known, item));
            result.map(SubscriptionService::refusal).filter(Objects::nonNull).ifPresent(code -> {
                throw ApiProblemException.conflict(code);
            });
            repository.delete(item);
            repository.flush();
            result.ifPresent(known -> engine.write(List.of(known)));
            return Boolean.TRUE;
        });
    }

    // ------------------------------------------------------------------------ the same for previews

    static Subscription subscription(
            UUID studentId, AcademicYearRef year, UUID schoolServiceId, LocalDate from, @Nullable LocalDate to) {
        return Subscription.builder()
                .studentId(studentId)
                .establishmentId(year.establishmentId())
                .academicYearId(year.id())
                .schoolServiceId(schoolServiceId)
                .fromMonth(from)
                .toMonth(to)
                .build();
    }

    /** @param added not in the account yet */
    Result planAdd(Account account, Subscription added) {
        return engine.plan(
                account.with(account.rights().with(added)),
                new Change.Subscribed(added.getSchoolServiceId(), added.getFromMonth(), lastDay(added.getToMonth())));
    }

    Result planEnd(Account account, Subscription item, LocalDate last) {
        Subscription known = same(account, item);
        return engine.plan(
                account.with(account.rights().without(known).with(known.endingIn(last))),
                new Change.Subscribed(known.getSchoolServiceId(), last.plusMonths(1), lastDay(known.getToMonth())));
    }

    private Result planCancel(Account account, Subscription item) {
        Subscription known = same(account, item);
        return engine.plan(
                account.with(account.rights().without(known)),
                new Change.Subscribed(known.getSchoolServiceId(), known.getFromMonth(), lastDay(known.getToMonth())));
    }

    private static Subscription same(Account account, Subscription item) {
        return account.rights().subscriptions().stream()
                .filter(known -> known.getId().equals(item.getId()))
                .findFirst()
                .orElseThrow();
    }

    private static @Nullable String refusal(Result result) {
        if (result.paidKept() > 0) {
            return ProblemCodes.INSTALLMENT_PAID;
        }
        return result.dueKept() > 0 ? ProblemCodes.INSTALLMENT_ALREADY_DUE : null;
    }

    static boolean overlaps(
            Collection<Subscription> known, UUID schoolServiceId, LocalDate from, @Nullable LocalDate to) {
        return known.stream()
                .anyMatch(item -> item.getSchoolServiceId().equals(schoolServiceId) && item.overlaps(from, to));
    }

    /** Null = until the end of the year (only without {@code limit}). */
    static @Nullable LocalDate lastMonth(
            AcademicYearRef year, @Nullable String value, LocalDate from, @Nullable LocalDate limit, String field) {
        if (value == null) {
            return null;
        }
        LocalDate last = FeePeriods.monthOf(year, value, field);
        if (last.isBefore(from) || limit != null && last.isAfter(limit)) {
            throw new FieldValidationException(field, ProblemCodes.FEE_MONTH_INVALID);
        }
        return last;
    }

    Subscription find(UUID establishmentId, UUID subscriptionId) {
        return repository
                .findByIdAndEstablishmentId(subscriptionId, establishmentId)
                .orElseThrow(() -> ApiProblemException.notFound(ProblemCodes.SUBSCRIPTION_NOT_FOUND));
    }

    // ---------------------------------------------------------------------------------- helpers

    @FunctionalInterface
    private interface Work<T> {
        T apply(AcademicYearRef year, Subscription subscription);
    }

    private <T> T change(UUID establishmentId, UUID subscriptionId, Long version, String action, Work<T> work) {
        return auditLog.guard(
                entry(action, null),
                () -> transactions.inTransaction(() -> {
                    plans.requireEstablishment(establishmentId);
                    Subscription item = find(establishmentId, subscriptionId);
                    AcademicYearRef year = plans.requireOpenYear(establishmentId, item.getAcademicYearId());
                    studentApi.lockStudentForUpdate(item.getStudentId());
                    try {
                        entityManager.refresh(item);
                    } catch (EntityNotFoundException e) {
                        throw ApiProblemException.notFound(ProblemCodes.SUBSCRIPTION_NOT_FOUND);
                    }
                    if (!Objects.equals(item.getVersion(), version)) {
                        throw ApiProblemException.conflict(ProblemCodes.RESOURCE_CONFLICT);
                    }
                    T result = work.apply(year, item);
                    auditLog.record(entry(action, item.getStudentId()));
                    return result;
                }));
    }

    private Optional<Account> account(AcademicYearRef year, Subscription item) {
        return studentApi
                .findEnrolled(item.getStudentId(), year.id())
                .flatMap(student -> engine.account(student, year.id(), true));
    }

    private SchoolService requireService(UUID establishmentId, UUID schoolServiceId) {
        return serviceRepository
                .findByIdAndEstablishmentId(schoolServiceId, establishmentId)
                .orElseThrow(() -> ApiProblemException.notFound(ProblemCodes.SERVICE_NOT_FOUND));
    }

    private Map<UUID, EnrolledStudent> enrolled(AcademicYearRef year, List<UUID> ids) {
        Set<UUID> wanted = Set.copyOf(new HashSet<>(ids));
        return studentApi.enrolledInYear(year.id()).stream()
                .filter(student -> wanted.contains(student.studentId()) && student.endedOn() == null)
                .collect(Collectors.toMap(EnrolledStudent::studentId, Function.identity()));
    }

    private static void checkStudents(List<UUID> ids, Map<UUID, EnrolledStudent> students) {
        List<FieldError> errors = new ArrayList<>();
        Set<UUID> seen = new HashSet<>();
        for (int i = 0; i < ids.size(); i++) {
            if (!seen.add(ids.get(i))) {
                errors.add(new FieldError("studentIds[" + i + "]", ProblemCodes.VALIDATION_INVALID));
            } else if (!students.containsKey(ids.get(i))) {
                errors.add(new FieldError("studentIds[" + i + "]", ProblemCodes.SUBSCRIPTION_NOT_ENROLLED));
            }
        }
        if (!errors.isEmpty()) {
            throw new FieldValidationException(errors);
        }
    }

    private static void refuse(List<UUID> ids, String code, java.util.function.Predicate<UUID> refused) {
        List<FieldError> errors = new ArrayList<>();
        for (int i = 0; i < ids.size(); i++) {
            if (refused.test(ids.get(i))) {
                errors.add(new FieldError("studentIds[" + i + "]", code));
            }
        }
        if (!errors.isEmpty()) {
            throw ApiProblemException.conflict(code, errors);
        }
    }

    private SubscriptionList view(AcademicYearRef year, Collection<Subscription> items) {
        PlanPrices prices = engine.activePlan(year.establishmentId(), year.id(), false)
                .map(engine::prices)
                .orElse(null);
        Map<UUID, EnrolledStudent> students = studentApi.enrolledInYear(year.id()).stream()
                .collect(Collectors.toMap(EnrolledStudent::studentId, Function.identity()));
        Map<UUID, FeeStudentRef> refs = views.refs(
                items.stream()
                        .map(Subscription::getStudentId)
                        .distinct()
                        .map(students::get)
                        .toList(),
                year);
        return new SubscriptionList()
                .content(items.stream()
                        .map(item -> views.subscription(
                                item,
                                refs.get(item.getStudentId()),
                                students.get(item.getStudentId()).offeredLevelId(),
                                prices,
                                year))
                        .sorted(StudentFeeViews.BY_NAME)
                        .toList());
    }

    private LocalDate currentMonth() {
        return planViews.today().withDayOfMonth(1);
    }

    private static @Nullable LocalDate lastDay(@Nullable LocalDate month) {
        return month == null ? null : Subscription.lastDay(month);
    }

    private AuditEntry entry(String action, @Nullable UUID studentId) {
        return AuditEntry.builder(action)
                .tenantId(tenantContext.requireTenant())
                .target(TARGET_STUDENT, studentId)
                .build();
    }
}
