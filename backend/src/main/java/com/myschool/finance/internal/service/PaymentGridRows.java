package com.myschool.finance.internal.service;

import com.myschool.academic.AcademicStructureApi;
import com.myschool.academic.AcademicYearRef;
import com.myschool.academic.ClassRef;
import com.myschool.academic.OfferedLevelRef;
import com.myschool.api.model.InstallmentLabel;
import com.myschool.api.model.PaymentGridCell;
import com.myschool.api.model.PaymentGridStudent;
import com.myschool.finance.internal.domain.AllocationStore;
import com.myschool.finance.internal.domain.AllocationStore.Source;
import com.myschool.finance.internal.domain.DueStore;
import com.myschool.shared.web.ApiProblemException;
import com.myschool.shared.web.ProblemCodes;
import com.myschool.student.EnrolledStudent;
import com.myschool.student.FamilyChild;
import com.myschool.student.PersonNames;
import com.myschool.student.StudentApi;
import java.math.BigDecimal;
import java.text.Collator;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.TreeMap;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import lombok.RequiredArgsConstructor;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Component;

/**
 * The students of the payment table with their months (F-106 AC-45, AC-46, AC-57, AC-58). Call inside a transaction.
 * Reads the database at each call: call it again after a write.
 */
@Component
@RequiredArgsConstructor
class PaymentGridRows {

    static final String BEFORE = MonthSums.BEFORE;

    private final DueStore dues;
    private final AllocationStore allocations;
    private final FamilyAccounts accounts;
    private final AccountViews accountViews;
    private final LateFamilies lateFamilies;
    private final StudentFeeEngine engine;
    private final AcademicStructureApi academic;
    private final StudentApi studentApi;
    private final FeePlanViews planViews;

    /**
     * A student with the installments of each box.
     *
     * @param months by month, {@link #BEFORE} apart
     * @param before late ones of earlier years, and an opening balance while it is late (F-110)
     */
    record Row(
            EnrolledStudent student,
            FamilyChild child,
            boolean former,
            boolean rejectedCheque,
            BigDecimal credit,
            TreeMap<String, List<AccountRow>> months,
            List<AccountRow> before) {

        List<AccountRow> box(String month) {
            return BEFORE.equals(month) ? before : months.getOrDefault(month, List.of());
        }

        Stream<AccountRow> ofYear() {
            return months.values().stream().flatMap(List::stream);
        }

        BigDecimal leftOfYear() {
            return FamilyMoney.sum(ofYear(), AccountRow::left);
        }

        BigDecimal late(LocalDate today) {
            return FamilyMoney.sum(
                    Stream.concat(before.stream(), ofYear().filter(row -> MonthSums.late(row, today))),
                    AccountRow::left);
        }
    }

    /** {@code 404} when the level or the class is not one of this year. */
    void requirePlaces(UUID academicYearId, @Nullable UUID offeredLevelId, @Nullable UUID schoolClassId) {
        if (offeredLevelId != null
                && academic.findOfferedLevels(List.of(offeredLevelId)).stream()
                        .noneMatch(level -> level.academicYearId().equals(academicYearId))) {
            throw ApiProblemException.notFound(ProblemCodes.OFFERED_LEVEL_NOT_FOUND);
        }
        if (schoolClassId != null
                && academic.findClass(schoolClassId)
                        .filter(found -> found.academicYearId().equals(academicYearId))
                        .isEmpty()) {
            throw ApiProblemException.notFound(ProblemCodes.CLASS_NOT_FOUND);
        }
    }

    /** AC-58: by last placement; one who left stays while something is left for this year. By class, then by name. */
    List<Row> of(AcademicYearRef year, @Nullable UUID offeredLevelId, @Nullable UUID schoolClassId) {
        List<EnrolledStudent> enrolled = studentApi.enrolledInYear(year.id());
        List<EnrolledStudent> students = new ArrayList<>(enrolled);
        // the fees of an enrollment removed later stay (F-105 AC-31)
        Set<UUID> gone = new HashSet<>(dues.chargedInYear(year.establishmentId(), year.id()));
        enrolled.forEach(student -> gone.remove(student.studentId()));
        students.addAll(engine.students(gone, year.id()).values());
        List<Row> rows = rows(
                year,
                students.stream()
                        .filter(student -> offeredLevelId == null || offeredLevelId.equals(student.offeredLevelId()))
                        .filter(student -> schoolClassId == null || schoolClassId.equals(student.schoolClassId()))
                        .toList());
        Set<UUID> running = enrolled.stream()
                .filter(student -> student.endedOn() == null)
                .map(EnrolledStudent::studentId)
                .collect(Collectors.toSet());
        return rows.stream()
                .filter(row -> running.contains(row.student().studentId())
                        || row.leftOfYear().signum() > 0)
                .sorted(order(year.id()))
                .toList();
    }

    /** {@code 404 student.notFound} for a student who was never in this year. */
    Row one(AcademicYearRef year, UUID studentId) {
        return engine.student(studentId, year.id())
                .filter(student -> student.establishmentId().equals(year.establishmentId()))
                .map(student -> rows(year, List.of(student)).getFirst())
                .orElseThrow(() -> ApiProblemException.notFound(ProblemCodes.STUDENT_NOT_FOUND));
    }

    private List<Row> rows(AcademicYearRef year, List<EnrolledStudent> students) {
        UUID establishmentId = year.establishmentId();
        LocalDate today = planViews.today();
        List<UUID> ids = students.stream().map(EnrolledStudent::studentId).toList();
        Map<UUID, FamilyChild> children =
                studentApi.children(ids).stream().collect(Collectors.toMap(FamilyChild::id, Function.identity()));
        Map<UUID, List<AccountRow>> owed = accounts.rowsOfStudents(establishmentId, children).stream()
                .collect(Collectors.groupingBy(row -> row.installment().studentId()));
        Set<UUID> earlier = lateFamilies.before(establishmentId, year);
        Set<UUID> archived = studentApi.archived(ids);
        Set<UUID> rejected = dues.lateByRejection(establishmentId, today);
        Map<UUID, BigDecimal> credits = credits(establishmentId, children.values());
        Set<UUID> running = studentApi.runningEnrollments(ids).stream()
                .filter(enrollment -> enrollment.academicYearId().equals(year.id()))
                .map(com.myschool.student.RunningEnrollment::studentId)
                .collect(Collectors.toSet());
        return students.stream()
                .map(student -> {
                    UUID id = student.studentId();
                    FamilyChild child = children.get(id);
                    List<AccountRow> all = owed.getOrDefault(id, List.of());
                    return new Row(
                            student,
                            child,
                            !running.contains(id)
                                    || archived.contains(id)
                                    || !child.establishmentId().equals(establishmentId),
                            rejected.contains(id),
                            credits.getOrDefault(child.familyId(), BigDecimal.ZERO.setScale(PlanPrices.MONEY_SCALE)),
                            all.stream()
                                    .filter(row -> row.year().id().equals(year.id())
                                            && !row.installment().opening())
                                    .sorted(AccountRow.OLDEST_FIRST)
                                    .collect(Collectors.groupingBy(
                                            MonthSums::monthOf, TreeMap::new, Collectors.toList())),
                            all.stream()
                                    .filter(row -> row.installment().opening()
                                            || earlier.contains(row.year().id()))
                                    .filter(row -> MonthSums.late(row, today))
                                    .sorted(AccountRow.OLDEST_FIRST)
                                    .toList());
                })
                .toList();
    }

    private Map<UUID, BigDecimal> credits(UUID establishmentId, Collection<FamilyChild> children) {
        Map<UUID, BigDecimal> credits = new HashMap<>();
        for (Source source : allocations.sources(
                establishmentId,
                children.stream().map(FamilyChild::familyId).distinct().toList())) {
            credits.merge(source.familyId(), source.free(), BigDecimal::add);
        }
        return credits;
    }

    // ------------------------------------------------------------------------------------- order

    /** Classes in the order of the catalog, students without a class last, then by name. */
    private Comparator<Row> order(UUID academicYearId) {
        List<ClassRef> classes = classes(academicYearId);
        Map<UUID, Integer> rank = new HashMap<>();
        for (ClassRef item : classes) {
            rank.put(item.id(), rank.size());
        }
        Collator byName = Collator.getInstance(Locale.FRENCH);
        return Comparator.comparing((Row row) -> row.student().schoolClassId() == null
                        ? Integer.MAX_VALUE
                        : rank.getOrDefault(row.student().schoolClassId(), Integer.MAX_VALUE - 1))
                .thenComparing(row -> name(row.child().names()), byName)
                .thenComparing(row -> row.child().id());
    }

    List<ClassRef> classes(UUID academicYearId) {
        List<UUID> levels = academic.offeredLevels(academicYearId).stream()
                .map(OfferedLevelRef::id)
                .toList();
        return academic.classes(academicYearId).stream()
                .sorted(Comparator.comparing((ClassRef item) -> levels.indexOf(item.offeredLevelId()))
                        .thenComparing(ClassRef::name, String.CASE_INSENSITIVE_ORDER))
                .toList();
    }

    static String name(PersonNames names) {
        return Stream.of(
                        Optional.ofNullable(names.lastNameFr()).orElse(names.lastNameAr()),
                        Optional.ofNullable(names.firstNameFr()).orElse(names.firstNameAr()))
                .filter(Objects::nonNull)
                .collect(Collectors.joining(" "));
    }

    // ------------------------------------------------------------------------------------- views

    PaymentGridStudent view(Row row) {
        LocalDate today = planViews.today();
        List<PaymentGridCell> cells = new ArrayList<>();
        if (!row.before().isEmpty()) {
            cells.add(cell(BEFORE, row.before()));
        }
        row.months().forEach((month, items) -> cells.add(cell(month, items)));
        return new PaymentGridStudent()
                .student(accountViews.student(row.child()))
                .familyId(row.child().familyId())
                .schoolClassId(row.student().schoolClassId())
                .former(row.former())
                .rejectedCheque(row.rejectedCheque())
                .late(FeePlanViews.money(row.late(today)))
                .credit(FeePlanViews.money(row.credit()))
                .cells(cells);
    }

    PaymentGridCell cell(String month, List<AccountRow> items) {
        MonthSums sums = MonthSums.of(items, planViews.today());
        return new PaymentGridCell()
                .month(month)
                .label(
                        sums.label() == null
                                ? null
                                : InstallmentLabel.fromValue(sums.label().name()))
                .total(FeePlanViews.money(sums.total()))
                .paid(FeePlanViews.money(sums.received().paid()))
                .covered(FeePlanViews.money(sums.received().covered()))
                .left(FeePlanViews.money(sums.left()));
    }
}
