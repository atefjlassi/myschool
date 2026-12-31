package com.myschool.finance.internal.service;

import com.myschool.academic.AcademicStructureApi;
import com.myschool.academic.AcademicYearRef;
import com.myschool.academic.ClassRef;
import com.myschool.api.model.AppliedDiscount;
import com.myschool.api.model.EstablishmentRef;
import com.myschool.api.model.FeeKind;
import com.myschool.api.model.FeeStudentRef;
import com.myschool.api.model.InstallmentAction;
import com.myschool.api.model.InstallmentLabel;
import com.myschool.api.model.PaymentMethod;
import com.myschool.api.model.StudentFees;
import com.myschool.api.model.StudentFeesState;
import com.myschool.finance.internal.domain.AllocationStore;
import com.myschool.finance.internal.domain.AllocationStore.Received;
import com.myschool.finance.internal.domain.DiscountRule;
import com.myschool.finance.internal.domain.Fee;
import com.myschool.finance.internal.domain.Installment;
import com.myschool.finance.internal.domain.Installment.DiscountType;
import com.myschool.finance.internal.domain.InstallmentCorrection;
import com.myschool.finance.internal.domain.InstallmentCorrectionRepository;
import com.myschool.finance.internal.domain.SchoolService;
import com.myschool.finance.internal.domain.SchoolServiceRepository;
import com.myschool.finance.internal.domain.StudentDiscount;
import com.myschool.finance.internal.domain.StudentFeeFile;
import com.myschool.finance.internal.domain.Subscription;
import com.myschool.identity.StaffDirectory;
import com.myschool.identity.StaffMember;
import com.myschool.platform.EstablishmentApi;
import com.myschool.shared.security.EstablishmentAccess;
import com.myschool.student.EnrolledStudent;
import com.myschool.student.PersonNames;
import java.math.BigDecimal;
import java.text.Collator;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.Collection;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import lombok.RequiredArgsConstructor;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Component;

/** Builds the API views of student fees (F-104 AC-16). Call inside a transaction. */
@Component
@RequiredArgsConstructor
class StudentFeeViews {

    static final Comparator<com.myschool.api.model.Subscription> BY_NAME = Comparator.comparing(
                    (com.myschool.api.model.Subscription item) -> name(item.getStudent()),
                    Collator.getInstance(Locale.FRENCH))
            .thenComparing(com.myschool.api.model.Subscription::getFromMonth);

    private final AcademicStructureApi academic;
    private final EstablishmentApi establishmentApi;
    private final SchoolServiceRepository serviceRepository;
    private final InstallmentCorrectionRepository correctionRepository;
    private final StudentFeeEngine engine;
    private final AllocationStore allocations;
    private final StaffDirectory staffDirectory;
    private final EstablishmentAccess access;
    private final FeePlanViews planViews;
    private final OpeningBalanceViews openings;

    private static String name(FeeStudentRef student) {
        return student.getLastNameFr() == null
                ? student.getLastNameAr() + " " + student.getFirstNameAr()
                : student.getLastNameFr() + " " + student.getFirstNameFr();
    }

    Map<UUID, FeeStudentRef> refs(Collection<EnrolledStudent> students, AcademicYearRef year) {
        Map<UUID, ClassRef> classes =
                academic.classes(year.id()).stream().collect(Collectors.toMap(ClassRef::id, Function.identity()));
        return students.stream().collect(Collectors.toMap(EnrolledStudent::studentId, student -> {
            PersonNames names = student.names();
            ClassRef schoolClass = classes.get(student.schoolClassId());
            return new FeeStudentRef()
                    .id(student.studentId())
                    .matricule(student.matricule())
                    .lastNameFr(names.lastNameFr())
                    .firstNameFr(names.firstNameFr())
                    .lastNameAr(names.lastNameAr())
                    .firstNameAr(names.firstNameAr())
                    .className(schoolClass == null ? null : schoolClass.name());
        }));
    }

    EstablishmentRef establishment(UUID establishmentId) {
        return establishmentApi
                .findSummary(establishmentId)
                .map(summary -> new EstablishmentRef()
                        .id(summary.id())
                        .nameFr(summary.nameFr())
                        .nameAr(summary.nameAr()))
                .orElseThrow();
    }

    /** AC-15, AC-17: why there is nothing to pay, or whether the student has left. */
    static StudentFeesState state(
            @Nullable PlanPrices prices, @Nullable StudentFeeFile file, @Nullable UUID offeredLevelId) {
        if (file != null && file.getEndedOn() != null) {
            return StudentFeesState.ENDED;
        }
        if (prices == null || file == null) {
            return StudentFeesState.PLAN_NOT_ACTIVE;
        }
        return offeredLevelId != null && !prices.hasTuition(offeredLevelId)
                ? StudentFeesState.PRICE_MISSING
                : StudentFeesState.CHARGED;
    }

    StudentFees fees(
            AcademicYearRef year,
            EnrolledStudent student,
            @Nullable PlanPrices prices,
            @Nullable StudentFeeFile file,
            List<Installment> rows,
            List<StudentDiscount> discounts,
            List<Subscription> subscriptions) {
        List<Installment> active = rows.stream().filter(Installment::active).toList();
        Received sum = received(active);
        FeeStudentRef ref = refs(List.of(student), year).get(student.studentId());
        return new StudentFees()
                .version(file == null ? null : file.getVersion())
                .student(ref)
                .academicYearId(year.id())
                .academicYearLabel(year.label())
                .establishment(establishment(year.establishmentId()))
                .state(state(prices, file, student.offeredLevelId()))
                .firstMonth(file == null ? null : FeePlanViews.month(file.getChargedFrom()))
                .total(FeePlanViews.money(InstallmentPlanner.total(active)))
                .paid(FeePlanViews.money(sum.paid()))
                .covered(FeePlanViews.money(sum.covered()))
                .left(FeePlanViews.money(InstallmentPlanner.total(active).subtract(sum.total())))
                .familyId(student.familyId())
                .familyCredit(FeePlanViews.money(FamilyMoney.sum(
                        allocations.sources(year.establishmentId(), List.of(student.familyId())).stream(),
                        AllocationStore.Source::free)))
                .installments(prices == null ? List.of() : installments(prices, active))
                .subscriptions(subscriptions.stream()
                        .sorted(Comparator.comparing(Subscription::getFromMonth))
                        .map(item -> subscription(item, ref, student.offeredLevelId(), prices, year))
                        .toList())
                .discounts(
                        prices == null || file == null
                                ? List.of()
                                : discounts.stream()
                                        .filter(item -> shown(item, file, prices))
                                        .map(item -> discount(item, file, prices))
                                        .toList())
                .openingBalance(openings.ofStudent(year.establishmentId(), student.studentId()))
                .canManage(access.can(year.establishmentId(), "OWNER", "DIRECTOR"));
    }

    /** What these installments received, together (F-105 AC-17). */
    Received received(List<Installment> rows) {
        return allocations.received(rows.stream().map(Installment::id).toList()).values().stream()
                .reduce(
                        Received.NOTHING,
                        (a, b) -> new Received(
                                a.paid().add(b.paid()),
                                a.byCheque().add(b.byCheque()),
                                a.byBill().add(b.byBill())));
    }

    private static List<PaymentMethod> coveredBy(Received received) {
        return Stream.of(
                        received.byCheque().signum() > 0 ? PaymentMethod.CHEQUE : null,
                        received.byBill().signum() > 0 ? PaymentMethod.BILL_OF_EXCHANGE : null)
                .filter(Objects::nonNull)
                .toList();
    }

    // ------------------------------------------------------------------------------------- subscriptions

    com.myschool.api.model.Subscription subscription(
            Subscription item,
            FeeStudentRef student,
            UUID offeredLevelId,
            @Nullable PlanPrices prices,
            AcademicYearRef year) {
        LocalDate month = planViews.today().withDayOfMonth(1);
        boolean over = item.getToMonth() != null && item.getToMonth().isBefore(month);
        LocalDate priced = item.getFromMonth().isAfter(month) ? item.getFromMonth() : month;
        return new com.myschool.api.model.Subscription()
                .id(item.getId())
                .version(item.getVersion())
                .student(student)
                .schoolServiceId(item.getSchoolServiceId())
                .fromMonth(FeePlanViews.month(item.getFromMonth()))
                .toMonth(item.getToMonth() == null ? null : FeePlanViews.month(item.getToMonth()))
                .current(!over && !item.getFromMonth().isAfter(month) && !planViews.closed(year))
                .priceMissing(
                        !over && prices != null && !prices.hasPrice(item.getSchoolServiceId(), offeredLevelId, priced))
                .canEnd(!over
                        && !planViews.closed(year)
                        && access.can(year.establishmentId(), "OWNER", "DIRECTOR", "SECRETARY"));
    }

    // ------------------------------------------------------------------------------------- discounts

    /** An automatic discount without any value in the plan would only puzzle the reader. */
    private static boolean shown(StudentDiscount item, StudentFeeFile file, PlanPrices prices) {
        return !item.neverApplied()
                && (item.getType() == DiscountType.INDIVIDUAL
                        || prices.gives(item.getType(), file.getSiblingRank(), item.getFromMonth()));
    }

    com.myschool.api.model.StudentDiscount discount(StudentDiscount item, StudentFeeFile file, PlanPrices prices) {
        boolean individual = item.getType() == DiscountType.INDIVIDUAL;
        LocalDate first = file.getChargedFrom().withDayOfMonth(1);
        LocalDate from = !individual && first.isAfter(item.getFromMonth()) ? first : item.getFromMonth();
        LocalDate today = planViews.today().withDayOfMonth(1);
        LocalDate month = today.isBefore(from) ? from : today;
        Optional<DiscountRule> rule =
                individual ? Optional.empty() : prices.rule(item.getType(), file.getSiblingRank(), month);
        BigDecimal rate =
                individual ? item.getRate() : rule.map(DiscountRule::getRate).orElse(null);
        BigDecimal amount = individual
                ? item.getAmount()
                : rule.map(DiscountRule::getAmount).orElse(null);
        return new com.myschool.api.model.StudentDiscount()
                .id(item.getId())
                .version(item.getVersion())
                .type(com.myschool.api.model.DiscountType.fromValue(
                        item.getType().name()))
                .feeId(item.getFeeId())
                .childRank(
                        item.getType() == DiscountType.SIBLING
                                ? file.getSiblingRank().intValue()
                                : null)
                .rate(FeePlanViews.rate(rate))
                .amount(FeePlanViews.money(amount))
                .fromMonth(FeePlanViews.month(from))
                .toMonth(item.getToMonth() == null ? null : FeePlanViews.month(item.getToMonth()))
                .reason(item.getReason());
    }

    // ------------------------------------------------------------------------------------- installments

    List<com.myschool.api.model.Installment> installments(
            UUID establishmentId, UUID academicYearId, List<Installment> rows) {
        return rows.isEmpty()
                ? List.of()
                : installments(
                        engine.activePlan(establishmentId, academicYearId, false)
                                .map(engine::prices)
                                .orElseThrow(),
                        rows);
    }

    /** All of the plan of {@code prices}, in the order given. */
    List<com.myschool.api.model.Installment> installments(PlanPrices prices, List<Installment> rows) {
        UUID establishmentId = prices.plan().getEstablishmentId();
        Map<UUID, Fee> fees = prices.fees().stream().collect(Collectors.toMap(Fee::getId, Function.identity()));
        Map<UUID, SchoolService> services =
                serviceRepository.findByEstablishmentIdOrderBySortOrderAscIdAsc(establishmentId).stream()
                        .collect(Collectors.toMap(SchoolService::getId, Function.identity()));
        Map<UUID, List<InstallmentCorrection>> corrections =
                correctionRepository
                        .findByInstallmentIdInOrderByCreatedAtDescIdDesc(
                                rows.stream().map(Installment::id).toList())
                        .stream()
                        .collect(Collectors.groupingBy(InstallmentCorrection::getInstallmentId));
        Map<UUID, StaffMember> staff = corrections.isEmpty()
                ? Map.of()
                : staffDirectory.describe(corrections.values().stream()
                        .flatMap(List::stream)
                        .map(InstallmentCorrection::getCreatedBy)
                        .filter(Objects::nonNull)
                        .distinct()
                        .toList());
        Map<UUID, Received> amounts =
                allocations.received(rows.stream().map(Installment::id).toList());
        boolean canManage = access.can(establishmentId, "OWNER", "DIRECTOR");
        return rows.stream()
                .map(row -> {
                    Fee fee = fees.get(row.feeId());
                    SchoolService service = services.get(fee.getSchoolServiceId());
                    Received received = amounts.getOrDefault(row.id(), Received.NOTHING);
                    AccountRow.Label label = AccountRow.label(row.amount(), received, row.dueDate(), planViews.today());
                    return new com.myschool.api.model.Installment()
                            .id(row.id())
                            .version(row.version())
                            .feeId(row.feeId())
                            .feeNameFr(service == null ? fee.getNameFr() : service.getNameFr())
                            .feeNameAr(service == null ? fee.getNameAr() : service.getNameAr())
                            .kind(FeeKind.fromValue(fee.getKind().name()))
                            .periodKey(row.periodKey())
                            .startDate(row.startDate())
                            .dueDate(row.dueDate())
                            .alreadyDue(!row.dueDate().isAfter(planViews.today()))
                            .paid(FeePlanViews.money(received.paid()))
                            .covered(FeePlanViews.money(received.covered()))
                            .left(FeePlanViews.money(row.amount().subtract(received.total())))
                            .coveredBy(coveredBy(received))
                            .label(label == null ? null : InstallmentLabel.fromValue(label.name()))
                            .listAmount(FeePlanViews.money(row.listAmount()))
                            .discount(discount(row))
                            .amount(FeePlanViews.money(row.amount()))
                            .corrections(corrections.getOrDefault(row.id(), List.of()).stream()
                                    .map(item -> correction(item, staff))
                                    .toList())
                            .allowedActions(canManage && row.active() ? List.of(InstallmentAction.CORRECT) : List.of());
                })
                .toList();
    }

    private static com.myschool.api.model.InstallmentCorrection correction(
            InstallmentCorrection item, Map<UUID, StaffMember> staff) {
        StaffMember author = item.getCreatedBy() == null ? null : staff.get(item.getCreatedBy());
        return new com.myschool.api.model.InstallmentCorrection()
                .before(FeePlanViews.money(item.getAmountBefore()))
                .after(FeePlanViews.money(item.getAmountAfter()))
                .reason(item.getReason())
                .correctedAt(item.getCreatedAt().atOffset(ZoneOffset.UTC))
                .correctedBy(author == null ? null : author.displayName());
    }

    static @Nullable AppliedDiscount discount(Installment row) {
        return row.discountType() == null
                ? null
                : new AppliedDiscount()
                        .type(com.myschool.api.model.DiscountType.fromValue(
                                row.discountType().name()))
                        .rate(FeePlanViews.rate(row.discountRate()))
                        .amount(FeePlanViews.money(row.discountAmount()));
    }
}
