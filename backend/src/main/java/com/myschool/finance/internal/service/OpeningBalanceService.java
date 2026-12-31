package com.myschool.finance.internal.service;

import static com.myschool.finance.FinanceAuditActions.OPENING_BALANCE_REMOVED;
import static com.myschool.finance.FinanceAuditActions.OPENING_BALANCE_SAVED;
import static com.myschool.student.StudentAuditActions.TARGET_FAMILY;
import static com.myschool.student.StudentAuditActions.TARGET_STUDENT;

import com.myschool.academic.ClassRef;
import com.myschool.api.model.FeeStudentRef;
import com.myschool.api.model.MoneyPerson;
import com.myschool.api.model.OpeningBalanceChange;
import com.myschool.api.model.OpeningBalanceChangePage;
import com.myschool.api.model.OpeningBalanceClass;
import com.myschool.api.model.OpeningBalanceEffect;
import com.myschool.api.model.OpeningBalanceEffectRequest;
import com.myschool.api.model.OpeningBalanceList;
import com.myschool.api.model.OpeningBalanceRow;
import com.myschool.api.model.OpeningBalanceSaveRequest;
import com.myschool.api.model.OpeningBalanceSaved;
import com.myschool.api.model.OpeningBalanceSource;
import com.myschool.api.model.OpeningBalanceStudent;
import com.myschool.finance.internal.domain.AllocationStore;
import com.myschool.finance.internal.domain.AllocationStore.NewLine;
import com.myschool.finance.internal.domain.InstallmentStore;
import com.myschool.finance.internal.domain.InstallmentStore.Opening;
import com.myschool.finance.internal.domain.OpeningBalanceStore;
import com.myschool.finance.internal.domain.OpeningBalanceStore.Balance;
import com.myschool.finance.internal.domain.OpeningBalanceStore.Change;
import com.myschool.finance.internal.domain.OpeningBalanceStore.History;
import com.myschool.finance.internal.domain.OpeningBalanceStore.Past;
import com.myschool.finance.internal.domain.OpeningBalances.Kind;
import com.myschool.finance.internal.domain.OpeningBalances.Source;
import com.myschool.finance.internal.domain.Payment;
import com.myschool.finance.internal.domain.PaymentMeans;
import com.myschool.finance.internal.domain.PaymentMeansRepository;
import com.myschool.finance.internal.domain.PaymentRepository;
import com.myschool.finance.internal.service.OpeningStarts.Start;
import com.myschool.finance.internal.service.SharingPlanner.Line;
import com.myschool.shared.audit.AuditEntry;
import com.myschool.shared.audit.AuditLog;
import com.myschool.shared.persistence.Transactions;
import com.myschool.shared.tenant.TenantContext;
import com.myschool.shared.web.ApiProblem.FieldError;
import com.myschool.shared.web.ApiProblemException;
import com.myschool.shared.web.FieldValidationException;
import com.myschool.shared.web.ProblemCodes;
import com.myschool.student.EnrolledStudent;
import com.myschool.student.FamilyChild;
import com.myschool.student.FamilyGuardian;
import com.myschool.student.PersonNames;
import com.myschool.student.StudentApi;
import java.math.BigDecimal;
import java.text.Collator;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.TreeSet;
import java.util.UUID;
import java.util.function.Function;
import java.util.function.Predicate;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import lombok.RequiredArgsConstructor;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Service;

/**
 * What students still owed, or had paid ahead, before the first month billed (F-110, ADR-0030): list, preview, save,
 * history. A debt is an installment, money paid ahead is a payment without a receipt; this class is the only one that
 * writes them.
 */
@Service
@RequiredArgsConstructor
public class OpeningBalanceService {

    private static final BigDecimal ZERO = BigDecimal.ZERO.setScale(PlanPrices.MONEY_SCALE);
    /** {@code NUMERIC(12,3)}. */
    private static final BigDecimal LARGEST = new BigDecimal("999999999.999");

    private final OpeningStarts starts;
    private final OpeningBalanceStore store;
    private final OpeningBalanceViews views;
    private final InstallmentStore installments;
    private final InstallmentMoney money;
    private final AllocationStore allocations;
    private final PaymentRepository paymentRepository;
    private final PaymentMeansRepository meansRepository;
    private final PaymentGridRows gridRows;
    private final StudentFeeViews studentViews;
    private final StudentFeeEngine engine;
    private final FeePlanService plans;
    private final FeePlanViews planViews;
    private final AccountViews accountViews;
    private final StudentApi studentApi;
    private final Transactions transactions;
    private final TenantContext tenantContext;
    private final AuditLog auditLog;
    private final Clock clock;

    // ------------------------------------------------------------------------------------- read

    /** AC-1, AC-5. */
    public OpeningBalanceList list(UUID establishmentId, @Nullable UUID schoolClassId, boolean withoutClass) {
        return transactions.readOnly(() -> {
            plans.requireEstablishment(establishmentId);
            requireOneFilter(schoolClassId, withoutClass);
            Start start = starts.find(establishmentId).orElse(null);
            if (start == null) {
                return new OpeningBalanceList()
                        .planActive(false)
                        .classes(List.of())
                        .students(List.of());
            }
            gridRows.requirePlaces(start.year().id(), null, schoolClassId);
            Map<UUID, Balance> balances = store.all(establishmentId);
            List<EnrolledStudent> students = studentApi
                    .enrolledInYear(start.year().id())
                    .stream()
                    .filter(student -> student.endedOn() == null || running(balances.get(student.studentId())))
                    .toList();
            List<EnrolledStudent> shown = students.stream()
                    .filter(student -> placed(student, schoolClassId, withoutClass))
                    .sorted(BY_NAME)
                    .toList();
            List<Balance> ofShown = shown.stream()
                    .map(student -> balances.get(student.studentId()))
                    .filter(Objects::nonNull)
                    .toList();
            Map<UUID, OpeningBalanceEffect> effects = views.effects(establishmentId, ofShown);
            Function<UUID, MoneyPerson> people = views.people(ofShown);
            Map<UUID, FeeStudentRef> refs = studentViews.refs(shown, start.year());
            return new OpeningBalanceList()
                    .planActive(true)
                    .academicYearId(start.year().id())
                    .firstMonth(FeePlanViews.month(start.firstMonth()))
                    .classes(classes(start, students, balances))
                    .students(shown.stream()
                            .map(student -> {
                                Balance balance = balances.get(student.studentId());
                                return new OpeningBalanceStudent()
                                        .student(refs.get(student.studentId()))
                                        .version(balance == null ? null : balance.version())
                                        .balance(OpeningBalanceViews.balance(balance, people))
                                        .effect(effects.get(student.studentId()));
                            })
                            .toList());
        });
    }

    private static final Comparator<EnrolledStudent> BY_NAME = Comparator.comparing(
                    (EnrolledStudent student) -> PaymentGridRows.name(student.names()),
                    Collator.getInstance(Locale.FRENCH))
            .thenComparing(EnrolledStudent::matricule);

    private static void requireOneFilter(@Nullable UUID schoolClassId, boolean withoutClass) {
        if (schoolClassId != null && withoutClass) {
            throw new FieldValidationException("withoutClass", ProblemCodes.VALIDATION_INVALID);
        }
    }

    private static boolean placed(EnrolledStudent student, @Nullable UUID schoolClassId, boolean withoutClass) {
        return withoutClass
                ? student.schoolClassId() == null
                : schoolClassId != null && schoolClassId.equals(student.schoolClassId());
    }

    private static boolean running(@Nullable Balance balance) {
        return balance != null && balance.kind() != null;
    }

    /** In the order of the catalog, students without a class last. */
    private List<OpeningBalanceClass> classes(
            Start start, List<EnrolledStudent> students, Map<UUID, Balance> balances) {
        List<OpeningBalanceClass> classes = new ArrayList<>();
        for (ClassRef item : gridRows.classes(start.year().id())) {
            OpeningBalanceClass view = schoolClass(
                            students, balances, student -> item.id().equals(student.schoolClassId()))
                    .schoolClassId(item.id())
                    .name(item.name());
            if (item.active() || view.getStudents() > 0) {
                classes.add(view);
            }
        }
        OpeningBalanceClass none = schoolClass(students, balances, student -> student.schoolClassId() == null);
        if (none.getStudents() > 0) {
            classes.add(none);
        }
        return classes;
    }

    private static OpeningBalanceClass schoolClass(
            List<EnrolledStudent> students, Map<UUID, Balance> balances, Predicate<EnrolledStudent> here) {
        List<EnrolledStudent> placed = students.stream().filter(here).toList();
        return new OpeningBalanceClass().students(placed.size()).balances((int) placed.stream()
                .filter(student -> running(balances.get(student.studentId())))
                .count());
    }

    /** AC-13: most recent first. */
    public OpeningBalanceChangePage changes(
            UUID establishmentId, @Nullable UUID schoolClassId, boolean withoutClass, int page, int size) {
        return transactions.readOnly(() -> {
            plans.requireEstablishment(establishmentId);
            requireOneFilter(schoolClassId, withoutClass);
            Start start = starts.find(establishmentId).orElse(null);
            Set<UUID> chosen = null;
            if (start != null && (schoolClassId != null || withoutClass)) {
                gridRows.requirePlaces(start.year().id(), null, schoolClassId);
                chosen = studentApi.enrolledInYear(start.year().id()).stream()
                        .filter(student -> placed(student, schoolClassId, withoutClass))
                        .map(EnrolledStudent::studentId)
                        .collect(Collectors.toSet());
            }
            History history = store.history(establishmentId, chosen, page, size);
            Map<UUID, FeeStudentRef> refs = refs(
                    start,
                    history.content().stream().map(Past::studentId).distinct().toList());
            Function<UUID, MoneyPerson> people =
                    accountViews.people(history.content().stream().map(Past::by).collect(Collectors.toList()));
            return new OpeningBalanceChangePage()
                    .content(history.content().stream()
                            .map(past -> new OpeningBalanceChange()
                                    .student(refs.get(past.studentId()))
                                    .at(PaymentViews.offset(past.at()))
                                    .by(people.apply(past.by()))
                                    .source(OpeningBalanceSource.fromValue(
                                            past.source().name()))
                                    .kindBefore(OpeningBalanceViews.kind(past.kindBefore()))
                                    .amountBefore(FeePlanViews.money(past.amountBefore()))
                                    .kindAfter(OpeningBalanceViews.kind(past.kindAfter()))
                                    .amountAfter(FeePlanViews.money(past.amountAfter())))
                            .toList())
                    .page(FamilyAccountService.metadata(page, size, history.total()));
        });
    }

    /** With their class of the first school year, when they had one. */
    private Map<UUID, FeeStudentRef> refs(@Nullable Start start, Collection<UUID> studentIds) {
        Map<UUID, FeeStudentRef> refs = new HashMap<>();
        for (FamilyChild child : studentApi.children(studentIds)) {
            PersonNames names = child.names();
            refs.put(
                    child.id(),
                    new FeeStudentRef()
                            .id(child.id())
                            .matricule(child.matricule())
                            .lastNameFr(names.lastNameFr())
                            .firstNameFr(names.firstNameFr())
                            .lastNameAr(names.lastNameAr())
                            .firstNameAr(names.firstNameAr()));
        }
        if (start != null) {
            refs.putAll(studentViews.refs(
                    studentApi.findEnrolled(studentIds, start.year().id()), start.year()));
        }
        return refs;
    }

    // ------------------------------------------------------------------------------------- what is asked

    /** A row of a request, checked. {@code kind} null = no balance. */
    private record Asked(
            int index,
            UUID studentId,
            @Nullable Long version,
            @Nullable Kind kind,
            @Nullable BigDecimal amount) {

        String field() {
            return "rows[" + index + "]";
        }
    }

    /** AC-3: each student once, one amount above 0.000 with its kind. */
    private static List<Asked> asked(List<OpeningBalanceRow> rows) {
        List<Asked> asked = new ArrayList<>();
        List<FieldError> errors = new ArrayList<>();
        Set<UUID> seen = new HashSet<>();
        for (int i = 0; i < rows.size(); i++) {
            OpeningBalanceRow row = rows.get(i);
            BigDecimal amount = row.getAmount() == null ? null : FeeAdjustmentService.money(row.getAmount());
            Kind kind =
                    row.getKind() == null ? null : Kind.valueOf(row.getKind().name());
            Asked item = new Asked(i, row.getStudentId(), row.getVersion(), kind, amount);
            if (!seen.add(item.studentId())) {
                errors.add(new FieldError(item.field() + ".studentId", ProblemCodes.VALIDATION_INVALID));
            }
            if (kind != null && amount == null) {
                errors.add(new FieldError(item.field() + ".amount", ProblemCodes.VALIDATION_REQUIRED));
            } else if (kind == null ? amount != null : amount.signum() <= 0 || amount.compareTo(LARGEST) > 0) {
                errors.add(new FieldError(item.field() + ".amount", ProblemCodes.VALIDATION_INVALID));
            }
            asked.add(item);
        }
        if (!errors.isEmpty()) {
            throw new FieldValidationException(errors);
        }
        return asked;
    }

    /**
     * AC-19: a running enrollment in the first year billed, or a balance here already. {@code 404} for the whole request
     * otherwise.
     */
    private void requireKnown(Start start, List<Asked> asked, Map<UUID, Balance> balances) {
        List<UUID> others = asked.stream()
                .map(Asked::studentId)
                .filter(id -> !balances.containsKey(id))
                .toList();
        Set<UUID> enrolled = studentApi.findEnrolled(others, start.year().id()).stream()
                .filter(student -> student.endedOn() == null)
                .map(EnrolledStudent::studentId)
                .collect(Collectors.toSet());
        if (!enrolled.containsAll(others)) {
            throw ApiProblemException.notFound(ProblemCodes.STUDENT_NOT_FOUND);
        }
    }

    // ------------------------------------------------------------------------------------- preview

    /** AC-10: the calculation of {@link #save}, nothing written. */
    public List<OpeningBalanceEffect> effects(UUID establishmentId, OpeningBalanceEffectRequest request) {
        return transactions.readOnly(() -> {
            plans.requireEstablishment(establishmentId);
            List<Asked> asked = asked(request.getRows());
            Start start = starts.require(establishmentId);
            List<UUID> ids = asked.stream().map(Asked::studentId).toList();
            Map<UUID, Balance> balances = store.of(establishmentId, ids);
            requireKnown(start, asked, balances);
            Map<UUID, List<AccountRow>> rows = views.rows(establishmentId, ids);
            Map<UUID, List<Line>> lines = views.liveLines(balances.values().stream()
                    .map(Balance::meansId)
                    .filter(Objects::nonNull)
                    .toList());
            return asked.stream()
                    .map(item -> effect(
                            item,
                            balances.get(item.studentId()),
                            rows.getOrDefault(item.studentId(), List.of()),
                            lines))
                    .toList();
        });
    }

    private static OpeningBalanceEffect effect(
            Asked asked, @Nullable Balance before, List<AccountRow> rows, Map<UUID, List<Line>> lines) {
        BigDecimal received = before == null || before.installmentId() == null
                ? ZERO
                : FamilyMoney.sum(
                        rows.stream().filter(row -> row.id().equals(before.installmentId())),
                        row -> row.received().total());
        BigDecimal debt = asked.kind() == Kind.OWED ? asked.amount() : ZERO;
        BigDecimal credit = received.subtract(debt).max(ZERO);
        List<Line> shared = List.of();
        List<AccountRow> after = rows;
        if (asked.kind() == Kind.PAID_AHEAD) {
            // without what the present one pays: it is cancelled first
            List<Line> taken = before == null || before.meansId() == null
                    ? List.of()
                    : lines.getOrDefault(before.meansId(), List.of()).stream()
                            .map(line ->
                                    new Line(line.installmentId(), line.amount().negate()))
                            .toList();
            List<AccountRow> open = OpeningSharing.with(rows, taken);
            shared = OpeningSharing.share(open, asked.amount());
            after = OpeningSharing.with(open, shared);
            credit = credit.add(asked.amount()).subtract(SharingPlanner.total(shared));
        }
        return new OpeningBalanceEffect()
                .studentId(asked.studentId())
                .late(FeePlanViews.money(debt.subtract(received).max(ZERO)))
                .months(OpeningSharing.months(after, shared))
                .credit(FeePlanViews.money(credit));
    }

    // ------------------------------------------------------------------------------------- save

    /**
     * AC-2, AC-13: all or none. Rows already as asked change nothing, so the same request twice saves once (AC-4). Lock
     * order of F-105: money of the families, students, plans (shared), installments, means; no receipt number.
     */
    public OpeningBalanceSaved save(UUID establishmentId, OpeningBalanceSaveRequest request) {
        AuditEntry entry = AuditEntry.builder(OPENING_BALANCE_SAVED)
                .tenantId(tenantContext.requireTenant())
                .target(TARGET_STUDENT, null)
                .build();
        return auditLog.guard(
                entry,
                () -> transactions.inTransaction(() -> {
                    plans.requireEstablishment(establishmentId);
                    List<Asked> asked = asked(request.getRows());
                    Start start = starts.require(establishmentId);
                    List<UUID> ids = asked.stream().map(Asked::studentId).toList();
                    Map<UUID, Balance> before = store.of(establishmentId, ids);
                    requireKnown(start, asked, before);
                    List<Asked> toChange = changed(asked, before);
                    List<Asked> changed = List.of();
                    if (!toChange.isEmpty()) {
                        Work work = locked(establishmentId, start, toChange, before);
                        changed = work.asked();
                        if (!changed.isEmpty()) {
                            write(
                                    establishmentId,
                                    start,
                                    work,
                                    Source.valueOf(request.getSource().name()));
                        }
                    }
                    return new OpeningBalanceSaved()
                            .owed(count(changed, Kind.OWED))
                            .paidAhead(count(changed, Kind.PAID_AHEAD))
                            .removed(count(changed, null))
                            .unchanged(asked.size() - changed.size());
                }));
    }

    private static List<Asked> changed(List<Asked> asked, Map<UUID, Balance> balances) {
        return asked.stream()
                .filter(item -> {
                    Balance now = balances.get(item.studentId());
                    return now == null ? item.kind() != null : !now.is(item.kind(), item.amount());
                })
                .toList();
    }

    private static int count(List<Asked> asked, @Nullable Kind kind) {
        return (int) asked.stream().filter(item -> item.kind() == kind).count();
    }

    /**
     * What is written, read under the locks.
     *
     * @param before the balance now, by student
     * @param children by id
     */
    private record Work(List<Asked> asked, Map<UUID, Balance> before, Map<UUID, FamilyChild> children) {

        List<UUID> students() {
            return asked.stream().map(Asked::studentId).toList();
        }

        /** Balances of this kind that end, or change. */
        List<Balance> old(Kind kind) {
            return asked.stream()
                    .map(item -> before.get(item.studentId()))
                    .filter(balance -> balance != null && balance.kind() == kind)
                    .toList();
        }

        List<Asked> of(Kind kind) {
            return asked.stream().filter(item -> item.kind() == kind).toList();
        }
    }

    private Work locked(UUID establishmentId, Start start, List<Asked> toChange, Map<UUID, Balance> seen) {
        List<UUID> ids = toChange.stream().map(Asked::studentId).toList();
        Set<UUID> families = families(children(ids).values(), seen.values());
        allocations.lockMoneyOfFamilies(establishmentId, families);
        ids.stream().sorted().forEach(studentApi::lockStudentForUpdate);

        Map<UUID, FamilyChild> children = children(ids);
        Map<UUID, Balance> before = store.of(establishmentId, ids);
        if (children.size() != ids.size() || !families.containsAll(families(children.values(), before.values()))) {
            // deleted, or moved to another family since it was read
            throw ApiProblemException.conflict(ProblemCodes.RESOURCE_CONFLICT);
        }
        List<Asked> asked = changed(toChange, before);
        Work work = new Work(asked, before, children);
        refuse(asked, ProblemCodes.RESOURCE_CONFLICT, item -> {
            Balance now = before.get(item.studentId());
            return !Objects.equals(now == null ? null : now.version(), item.version());
        });
        List<UUID> meansIds =
                work.old(Kind.PAID_AHEAD).stream().map(Balance::meansId).toList();
        Set<UUID> refunded = allocations.refunded(meansIds);
        refuse(asked, ProblemCodes.PAYMENT_REFUNDED, item -> {
            Balance now = before.get(item.studentId());
            return now != null && now.meansId() != null && refunded.contains(now.meansId());
        });

        Set<UUID> touched = touched(establishmentId, work, meansIds);
        engine.lockPlans(establishmentId, years(establishmentId, start, work));
        installments.lock(touched);
        Set<UUID> means = new HashSet<>(meansIds);
        means.addAll(allocations.meansOn(
                work.old(Kind.OWED).stream().map(Balance::installmentId).toList()));
        allocations.lockMeans(means);
        if (!touched.containsAll(touched(establishmentId, work, meansIds))) {
            throw ApiProblemException.conflict(ProblemCodes.RESOURCE_CONFLICT);
        }
        return work;
    }

    /** {@code 409} with every row concerned: the user sees them all at once. */
    private static void refuse(List<Asked> asked, String code, Predicate<Asked> refused) {
        List<FieldError> errors = asked.stream()
                .filter(refused)
                .map(item -> new FieldError(item.field(), code))
                .toList();
        if (!errors.isEmpty()) {
            throw ApiProblemException.conflict(code, errors);
        }
    }

    private Map<UUID, FamilyChild> children(Collection<UUID> studentIds) {
        return studentApi.children(studentIds).stream().collect(Collectors.toMap(FamilyChild::id, Function.identity()));
    }

    /** Of the students, and those that paid ahead for them before a change of family (AC-16). */
    private static Set<UUID> families(Collection<FamilyChild> children, Collection<Balance> balances) {
        return Stream.concat(
                        children.stream().map(FamilyChild::familyId),
                        balances.stream().map(Balance::payerFamilyId).filter(Objects::nonNull))
                .collect(Collectors.toCollection(TreeSet::new));
    }

    /** The installments a save can change: the debts, what the old money pays, what the new money can pay. */
    private Set<UUID> touched(UUID establishmentId, Work work, List<UUID> meansIds) {
        Set<UUID> ids =
                work.old(Kind.OWED).stream().map(Balance::installmentId).collect(Collectors.toCollection(HashSet::new));
        views.liveLines(meansIds).values().stream()
                .flatMap(List::stream)
                .map(Line::installmentId)
                .forEach(ids::add);
        installments
                .owed(
                        establishmentId,
                        work.of(Kind.PAID_AHEAD).stream().map(Asked::studentId).toList())
                .forEach(row -> ids.add(row.id()));
        return ids;
    }

    private Set<UUID> years(UUID establishmentId, Start start, Work work) {
        Set<UUID> years = installments.owed(establishmentId, work.students()).stream()
                .map(row -> row.academicYearId())
                .collect(Collectors.toCollection(HashSet::new));
        years.add(start.year().id());
        return years;
    }

    private void write(UUID establishmentId, Start start, Work work, Source source) {
        // as the database keeps it: the same instant finds the lines of a change again
        Instant at = clock.instant().truncatedTo(ChronoUnit.MICROS);
        LocalDate today = LocalDate.ofInstant(at, FeePlanViews.TUNIS);
        LocalDate dueDate = start.dueDate(today);

        cancelPaidAhead(work.old(Kind.PAID_AHEAD), at, today);
        Set<UUID> owed = work.of(Kind.OWED).stream().map(Asked::studentId).collect(Collectors.toSet());
        removeDebts(
                establishmentId,
                work.old(Kind.OWED).stream()
                        .filter(balance -> !owed.contains(balance.studentId()))
                        .map(Balance::installmentId)
                        .toList());
        Map<UUID, UUID> debts = saveDebts(establishmentId, start, work, dueDate);
        Map<UUID, UUID> payments = savePaidAhead(establishmentId, work, dueDate, at, today);

        store.save(
                establishmentId,
                work.asked().stream()
                        .map(item -> new Change(
                                item.studentId(),
                                work.before().get(item.studentId()),
                                item.kind(),
                                item.amount(),
                                debts.get(item.studentId()),
                                payments.get(item.studentId())))
                        .toList(),
                source,
                at);
        auditLog.recordAll(work.asked().stream()
                .map(item -> AuditEntry.builder(item.kind() == null ? OPENING_BALANCE_REMOVED : OPENING_BALANCE_SAVED)
                        .tenantId(tenantContext.requireTenant())
                        .target(TARGET_STUDENT, item.studentId())
                        .context(
                                TARGET_FAMILY,
                                work.children().get(item.studentId()).familyId())
                        .build())
                .toList());
    }

    /** Everything it paid is due again, its credit too, as when a payment is cancelled (F-105 AC-38). */
    private void cancelPaidAhead(List<Balance> old, Instant at, LocalDate today) {
        allocations.release(
                allocations.ofMeans(old.stream().map(Balance::meansId).toList()).stream()
                        .filter(AllocationStore.Line::live)
                        .map(AllocationStore.Line::id)
                        .toList(),
                "PAYMENT_CANCELLED",
                at);
        store.cancelPayments(old.stream().map(Balance::paymentId).toList(), at, today);
    }

    /** What was paid on them becomes credit of the family that paid. */
    private void removeDebts(UUID establishmentId, List<UUID> installmentIds) {
        Map<UUID, @Nullable BigDecimal> amounts = new HashMap<>();
        installmentIds.forEach(id -> amounts.put(id, null));
        money.release(establishmentId, amounts, InstallmentMoney.RELEASED);
        installments.cancelOpenings(installmentIds);
    }

    /** @return the installment by student */
    private Map<UUID, UUID> saveDebts(UUID establishmentId, Start start, Work work, LocalDate dueDate) {
        List<Asked> owed = work.of(Kind.OWED);
        if (owed.isEmpty()) {
            return Map.of();
        }
        Map<UUID, @Nullable BigDecimal> amounts = new HashMap<>();
        for (Asked item : owed) {
            Balance before = work.before().get(item.studentId());
            if (before != null && before.kind() == Kind.OWED) {
                amounts.put(before.installmentId(), item.amount());
            }
        }
        // below what is paid: the money leaves as in F-105 AC-33
        money.release(establishmentId, amounts, InstallmentMoney.CORRECTED);
        installments.saveOpenings(owed.stream()
                .map(item -> new Opening(
                        item.studentId(), establishmentId, start.year().id(), dueDate, item.amount()))
                .toList());
        return installments.openings(
                establishmentId, owed.stream().map(Asked::studentId).toList());
    }

    /**
     * One payment for each student, in the name of the primary guardian, without a receipt (AC-10, AC-11).
     *
     * @return the payment by student
     */
    private Map<UUID, UUID> savePaidAhead(
            UUID establishmentId, Work work, LocalDate paymentDate, Instant at, LocalDate today) {
        List<Asked> ahead = work.of(Kind.PAID_AHEAD);
        if (ahead.isEmpty()) {
            return Map.of();
        }
        Map<UUID, UUID> families = new HashMap<>();
        for (Asked item : ahead) {
            Balance before = work.before().get(item.studentId());
            families.put(
                    item.studentId(),
                    before != null && before.payerFamilyId() != null
                            ? before.payerFamilyId()
                            : work.children().get(item.studentId()).familyId());
        }
        Map<UUID, FamilyGuardian> payers = studentApi.guardiansOf(Set.copyOf(families.values())).stream()
                .collect(Collectors.toMap(FamilyGuardian::familyId, Function.identity(), (first, other) -> first));
        UUID userId = tenantContext.currentUserId().orElseThrow();
        List<Payment> payments = paymentRepository.saveAllAndFlush(ahead.stream()
                .map(item -> {
                    UUID familyId = families.get(item.studentId());
                    FamilyGuardian payer = payers.get(familyId);
                    if (payer == null) {
                        throw ApiProblemException.conflict(
                                ProblemCodes.RESOURCE_CONFLICT,
                                List.of(new FieldError(item.field(), ProblemCodes.RESOURCE_CONFLICT)));
                    }
                    return Payment.builder()
                            .origin(Payment.Origin.OPENING)
                            .establishmentId(establishmentId)
                            .familyId(familyId)
                            .payerGuardianId(payer.id())
                            .payerLastNameFr(payer.names().lastNameFr())
                            .payerFirstNameFr(payer.names().firstNameFr())
                            .payerLastNameAr(payer.names().lastNameAr())
                            .payerFirstNameAr(payer.names().firstNameAr())
                            .paymentDate(paymentDate)
                            .total(item.amount())
                            .recordedAt(at)
                            .recordedOn(today)
                            .recordedBy(userId)
                            // the version of the balance protects from a double click, not this key
                            .idempotencyKey(UUID.randomUUID())
                            .requestHash("opening")
                            .build();
                })
                .toList());
        // cash: money that is there. How it was paid is not known, and no screen shows it (ADR-0030)
        List<PaymentMeans> means = meansRepository.saveAllAndFlush(payments.stream()
                .map(payment -> PaymentMeans.builder()
                        .establishmentId(establishmentId)
                        .paymentId(payment.getId())
                        .lineNo((short) 1)
                        .method(PaymentMeans.Method.CASH)
                        .amount(payment.getTotal())
                        .build())
                .toList());
        Map<UUID, List<AccountRow>> rows =
                views.rows(establishmentId, ahead.stream().map(Asked::studentId).toList());
        List<NewLine> lines = new ArrayList<>();
        Map<UUID, UUID> saved = new HashMap<>();
        for (int i = 0; i < ahead.size(); i++) {
            Asked item = ahead.get(i);
            List<AccountRow> ofStudent = rows.getOrDefault(item.studentId(), List.of());
            Map<UUID, AccountRow> byId =
                    ofStudent.stream().collect(Collectors.toMap(AccountRow::id, Function.identity()));
            for (Line line : OpeningSharing.share(ofStudent, item.amount())) {
                lines.add(PaymentRules.newLine(
                        means.get(i).getId(), line.amount(), null, byId.get(line.installmentId())));
            }
            saved.put(item.studentId(), payments.get(i).getId());
        }
        allocations.insert(establishmentId, lines);
        return saved;
    }
}
