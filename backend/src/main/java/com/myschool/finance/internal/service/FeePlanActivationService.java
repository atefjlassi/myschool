package com.myschool.finance.internal.service;

import static com.myschool.finance.FinanceAuditActions.FEE_PLAN_ACTIVATED;

import com.myschool.academic.AcademicStructureApi;
import com.myschool.academic.AcademicYearRef;
import com.myschool.academic.OfferedLevelRef;
import com.myschool.api.model.FeePlanActivateRequest;
import com.myschool.api.model.FeePlanActivationPreview;
import com.myschool.api.model.FeeStudentRef;
import com.myschool.api.model.LateEnrollmentStart;
import com.myschool.api.model.LateStudent;
import com.myschool.api.model.MissingPrice;
import com.myschool.api.model.StudentMonth;
import com.myschool.finance.internal.domain.FeePlan;
import com.myschool.finance.internal.domain.FeePlanStatus;
import com.myschool.finance.internal.domain.FeeRhythm;
import com.myschool.finance.internal.domain.Installment;
import com.myschool.finance.internal.domain.StaffFamily;
import com.myschool.finance.internal.domain.StudentDiscount;
import com.myschool.finance.internal.domain.StudentDiscountRepository;
import com.myschool.finance.internal.domain.StudentFeeFile;
import com.myschool.finance.internal.domain.StudentFeeFileRepository;
import com.myschool.finance.internal.domain.Subscription;
import com.myschool.finance.internal.service.InstallmentPlanner.Change;
import com.myschool.finance.internal.service.InstallmentPlanner.Result;
import com.myschool.shared.tenant.TenantContext;
import com.myschool.shared.web.ApiProblem.FieldError;
import com.myschool.shared.web.ApiProblemException;
import com.myschool.shared.web.FieldValidationException;
import com.myschool.shared.web.ProblemCodes;
import com.myschool.student.EnrolledStudent;
import com.myschool.student.StudentApi;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.IdentityHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

/** Activation of a fee plan: preview, then every installment, all or none (F-104 AC-4..AC-7, AC-13). */
@Service
@RequiredArgsConstructor
public class FeePlanActivationService {

    private final FeePlanService plans;
    private final StudentFeeEngine engine;
    private final FeeReviews reviews;
    private final StudentFeeFileRepository fileRepository;
    private final StudentDiscountRepository discountRepository;
    private final FeePlanViews views;
    private final StudentFeeViews studentViews;
    private final AcademicStructureApi academic;
    private final StudentApi studentApi;
    private final TenantContext tenantContext;
    private final Clock clock;

    /** What an activation would write. */
    private record Charge(
            List<StudentFeeFile> files, Map<StudentFeeFile, List<StudentDiscount>> discounts, List<Result> results) {}

    /** AC-6: levels without tuition, then services without a price, with their number of students. */
    private record Missing(Map<UUID, Long> levels, Map<UUID, Long> services) {
        boolean nothing() {
            return levels.isEmpty() && services.isEmpty();
        }
    }

    public FeePlanActivationPreview preview(UUID establishmentId, UUID academicYearId) {
        return plans.read(establishmentId, academicYearId, (plan, year) -> {
            requireDraft(plan);
            PlanPrices prices = engine.prices(plan);
            List<EnrolledStudent> students = running(year);
            List<Installment> created = charge(prices, students, Map.of(), false).results().stream()
                    .flatMap(result -> result.created().stream())
                    .toList();
            BigDecimal discounts = created.stream()
                    .map(Installment::discountAmount)
                    .reduce(BigDecimal.ZERO.setScale(PlanPrices.MONEY_SCALE), BigDecimal::add);
            BigDecimal toPay = InstallmentPlanner.sum(created);
            Missing missing = missing(prices, students);
            Map<UUID, FeeStudentRef> refs = studentViews.refs(students, year);
            return new FeePlanActivationPreview()
                    .students(students.size())
                    .total(FeePlanViews.money(toPay.add(discounts)))
                    .discounts(FeePlanViews.money(discounts))
                    .toPay(FeePlanViews.money(toPay))
                    .alreadyLate(FeePlanViews.money(InstallmentPlanner.sum(created.stream()
                            .filter(row -> !row.dueDate().isAfter(views.today()))
                            .toList())))
                    .canActivate(missing.nothing())
                    .missingPrices(Stream.concat(
                                    missing.levels().entrySet().stream()
                                            .map(entry -> new MissingPrice()
                                                    .offeredLevelId(entry.getKey())
                                                    .students(entry.getValue().intValue())),
                                    missing.services().entrySet().stream()
                                            .map(entry -> new MissingPrice()
                                                    .schoolServiceId(entry.getKey())
                                                    .students(entry.getValue().intValue())))
                            .toList())
                    .lateStudents(students.stream()
                            .filter(student -> late(plan, student))
                            .map(student -> new LateStudent()
                                    .student(refs.get(student.studentId()))
                                    .enrolledOn(student.enrolledOn()))
                            .toList())
                    .registrationFeeSkipped(!prices.billedFromTheStart()
                            && prices.automaticFees().stream().anyMatch(fee -> fee.getRhythm() == FeeRhythm.ONCE));
        });
    }

    public com.myschool.api.model.FeePlan activate(
            UUID establishmentId, UUID academicYearId, FeePlanActivateRequest request) {
        return plans.change(establishmentId, academicYearId, request.getVersion(), FEE_PLAN_ACTIVATED, (plan, year) -> {
            requireDraft(plan);
            PlanPrices prices = engine.prices(plan);
            List<EnrolledStudent> students = running(year);
            Missing missing = missing(prices, students);
            if (!missing.nothing()) {
                throw ApiProblemException.conflict(
                        ProblemCodes.FEE_PLAN_INCOMPLETE,
                        Stream.concat(
                                        missing.levels().keySet().stream().map(id -> "levels[" + id + "]"),
                                        missing.services().keySet().stream().map(id -> "services[" + id + "]"))
                                .map(field -> new FieldError(field, ProblemCodes.FEE_PRICE_MISSING))
                                .toList());
            }
            Map<UUID, LocalDate> starts = starts(plan, year, students, request);
            plan.setStatus(FeePlanStatus.ACTIVE);
            plan.setActivatedAt(clock.instant());
            plan.setActivatedBy(tenantContext.currentUserId().orElse(null));
            Charge charge = charge(prices, students, starts, true);
            fileRepository.saveAllAndFlush(charge.files());
            charge.discounts()
                    .forEach((file, discounts) ->
                            discounts.forEach(discount -> discount.setStudentFeeFileId(file.getId())));
            discountRepository.saveAllAndFlush(
                    charge.discounts().values().stream().flatMap(List::stream).toList());
            engine.write(charge.results());
            // their fees run now: a brother or sister in another school may have waited for it
            reviews.siblingsBack(
                    students.stream().map(EnrolledStudent::studentId).toList());
            return StudentFeeEngine.PlanEffect.NONE;
        });
    }

    // ---------------------------------------------------------------------------------- helpers

    private Charge charge(
            PlanPrices prices, List<EnrolledStudent> students, Map<UUID, LocalDate> starts, boolean lock) {
        FeePlan plan = prices.plan();
        Map<UUID, Integer> ranks = engine.siblingRanks(
                students.stream().map(EnrolledStudent::studentId).toList(), prices.year(), lock);
        Map<UUID, StaffFamily> marks = engine.staffFamilies(
                students.stream().map(EnrolledStudent::familyId).collect(Collectors.toSet()));
        Map<UUID, List<Subscription>> subscriptions = engine.subscriptions(
                students.stream().map(EnrolledStudent::studentId).toList(),
                prices.year().id());
        InstallmentPlanner planner = engine.planner(prices, List.of());
        LocalDate endOfFirstMonth = plan.getBillingStartMonth().plusMonths(1);
        List<StudentFeeFile> files = new ArrayList<>();
        Map<StudentFeeFile, List<StudentDiscount>> given = new IdentityHashMap<>();
        List<Result> results = new ArrayList<>();
        for (EnrolledStudent student : students) {
            LocalDate from = starts.getOrDefault(student.studentId(), plan.getBillingStartMonth());
            StudentFeeFile file =
                    StudentFeeEngine.newFile(plan, student.studentId(), ranks.get(student.studentId()), from);
            files.add(file);
            List<StudentDiscount> discounts = StudentFeeEngine.automaticDiscounts(
                    file.getSiblingRank(), marks.get(student.familyId()), prices.year());
            given.put(file, discounts);
            Rights rights = new Rights(
                    file.getSiblingRank(), discounts, subscriptions.getOrDefault(student.studentId(), List.of()));
            results.add(planner.plan(
                    StudentFeeEngine.subject(file, student.offeredLevelId(), rights),
                    List.of(),
                    new Change.Arrival(from, null, true, !from.isBefore(endOfFirstMonth))));
        }
        return new Charge(files, given, results);
    }

    /** AC-13: from the billing start, except those whose own month was chosen. */
    private static Map<UUID, LocalDate> starts(
            FeePlan plan, AcademicYearRef year, List<EnrolledStudent> students, FeePlanActivateRequest request) {
        Map<UUID, LocalDate> starts = new HashMap<>();
        if (request.getLateStudents() == LateEnrollmentStart.ENROLLMENT_MONTH) {
            students.stream()
                    .filter(student -> late(plan, student))
                    .forEach(student -> starts.put(student.studentId(), student.enrolledOn()));
        }
        Map<UUID, EnrolledStudent> known =
                students.stream().collect(Collectors.toMap(EnrolledStudent::studentId, Function.identity()));
        List<StudentMonth> months = request.getFirstMonths() == null ? List.of() : request.getFirstMonths();
        List<FieldError> errors = new ArrayList<>();
        for (int i = 0; i < months.size(); i++) {
            StudentMonth item = months.get(i);
            LocalDate month = FeePeriods.parse(item.getMonth())
                    .filter(FeePeriods.months(year)::contains)
                    .map(value -> value.atDay(1))
                    .filter(value -> !value.isBefore(plan.getBillingStartMonth()))
                    .orElse(null);
            EnrolledStudent student = known.get(item.getStudentId());
            if (month == null || student == null || !late(plan, student)) {
                errors.add(new FieldError("firstMonths[" + i + "]", ProblemCodes.FEE_MONTH_INVALID));
            } else {
                starts.put(item.getStudentId(), month);
            }
        }
        if (!errors.isEmpty()) {
            throw new FieldValidationException(errors);
        }
        return starts;
    }

    private static boolean late(FeePlan plan, EnrolledStudent student) {
        return !student.enrolledOn().isBefore(plan.getBillingStartMonth().plusMonths(1));
    }

    private List<EnrolledStudent> running(AcademicYearRef year) {
        return studentApi.enrolledInYear(year.id()).stream()
                .filter(student -> student.endedOn() == null)
                .toList();
    }

    private Missing missing(PlanPrices prices, List<EnrolledStudent> students) {
        LocalDate start = prices.plan().getBillingStartMonth();
        Map<UUID, List<Subscription>> subscriptions = engine.subscriptions(
                students.stream().map(EnrolledStudent::studentId).toList(),
                prices.year().id());
        Map<UUID, Long> services = students.stream()
                .flatMap(student -> subscriptions.getOrDefault(student.studentId(), List.of()).stream()
                        .filter(item -> item.overlaps(start, null))
                        .map(Subscription::getSchoolServiceId)
                        .distinct()
                        .filter(service -> !prices.hasPrice(service, student.offeredLevelId(), start)))
                .collect(Collectors.groupingBy(Function.identity(), java.util.TreeMap::new, Collectors.counting()));
        return new Missing(missingLevels(prices, students), services);
    }

    /** AC-6, in the order of the levels. */
    private Map<UUID, Long> missingLevels(PlanPrices prices, List<EnrolledStudent> students) {
        Map<UUID, Long> counts = students.stream()
                .collect(Collectors.groupingBy(EnrolledStudent::offeredLevelId, Collectors.counting()));
        Map<UUID, Long> missing = new java.util.LinkedHashMap<>();
        for (OfferedLevelRef level : academic.offeredLevels(prices.year().id())) {
            if (counts.containsKey(level.id()) && !prices.hasTuition(level.id())) {
                missing.put(level.id(), counts.get(level.id()));
            }
        }
        return missing;
    }

    private static void requireDraft(FeePlan plan) {
        if (plan.getStatus() != FeePlanStatus.DRAFT) {
            throw ApiProblemException.conflict(ProblemCodes.FEE_PLAN_ACTIVE);
        }
    }
}
