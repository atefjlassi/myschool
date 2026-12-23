package com.myschool.finance.internal.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.tuple;

import com.myschool.academic.AcademicYearRef;
import com.myschool.academic.TermRef;
import com.myschool.finance.internal.domain.DiscountRule;
import com.myschool.finance.internal.domain.DiscountRuleType;
import com.myschool.finance.internal.domain.Fee;
import com.myschool.finance.internal.domain.FeeKind;
import com.myschool.finance.internal.domain.FeePeriod;
import com.myschool.finance.internal.domain.FeePlan;
import com.myschool.finance.internal.domain.FeePlanStatus;
import com.myschool.finance.internal.domain.FeePrice;
import com.myschool.finance.internal.domain.FeeRhythm;
import com.myschool.finance.internal.domain.Installment;
import com.myschool.finance.internal.domain.Installment.CancelReason;
import com.myschool.finance.internal.domain.Installment.DiscountType;
import com.myschool.finance.internal.domain.StudentDiscount;
import com.myschool.finance.internal.domain.Subscription;
import com.myschool.finance.internal.service.InstallmentPlanner.Change;
import com.myschool.finance.internal.service.InstallmentPlanner.Result;
import com.myschool.finance.internal.service.InstallmentPlanner.Subject;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Stream;
import org.jspecify.annotations.Nullable;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.test.util.ReflectionTestUtils;

/** F-104: the example of the spec to the millime, the period rules, and the four filters. */
class InstallmentPlannerTest {

    private static final AcademicYearRef YEAR = new AcademicYearRef(
            UUID.randomUUID(), UUID.randomUUID(), "2026-2027", date("2026-09-15"), date("2027-06-30"));
    private static final List<TermRef> TERMS = List.of(
            new TermRef(1, date("2026-09-15"), date("2026-12-13")),
            new TermRef(2, date("2026-12-28"), date("2027-03-14")),
            new TermRef(3, date("2027-03-29"), date("2027-06-30")));
    private static final LocalDate SEPTEMBER = date("2026-09-15");
    private static final UUID CANTEEN = UUID.randomUUID();
    private static final UUID LEVEL_7 = UUID.randomUUID();
    private static final UUID LEVEL_8 = UUID.randomUUID();
    private static final UUID LEVEL_UNPRICED = UUID.randomUUID();

    private final List<Fee> fees = new ArrayList<>();
    private final Map<UUID, List<FeePeriod>> periods = new HashMap<>();
    private final Map<UUID, Map<UUID, List<FeePrice>>> prices = new HashMap<>();
    private final List<DiscountRule> rules = new ArrayList<>();
    private FeePlan plan;
    private Fee registration;
    private Fee tuition;

    @BeforeEach
    void setUp() {
        plan = FeePlan.builder()
                .establishmentId(YEAR.establishmentId())
                .academicYearId(YEAR.id())
                .status(FeePlanStatus.ACTIVE)
                .billingStartMonth(date("2026-09-01"))
                .dueDay((short) 5)
                .build();
        registration = fee(FeeKind.REGISTRATION, FeeRhythm.ONCE, List.of("ONCE"));
        price(registration, LEVEL_7, "150.000", "2026-09-01");
        price(registration, LEVEL_8, "150.000", "2026-09-01");
        tuition = fee(FeeKind.TUITION, FeeRhythm.MONTH, monthKeys());
        price(tuition, LEVEL_7, "280.000", "2026-09-01");
        price(tuition, LEVEL_8, "300.000", "2026-09-01");
        rule(2, "10");
        rule(3, "15");
        rule(4, "20");
    }

    // The example of the spec, tuition and registration
    @Test
    void example_secondChild_levelChangeThenDeparture() {
        List<Installment> rows = arrive(second(LEVEL_7, SEPTEMBER), SEPTEMBER);
        assertThat(rows).hasSize(11);
        assertThat(InstallmentPlanner.total(rows)).isEqualTo("2670.000");
        assertThat(ofTuition(rows)).allSatisfy(row -> {
            assertThat(row.listAmount()).isEqualTo("280.000");
            assertThat(row.discountAmount()).isEqualTo("28.000");
            assertThat(row.amount()).isEqualTo("252.000");
        });

        LocalDate january = date("2027-01-12");
        Result level = planner(january, true)
                .plan(second(LEVEL_8, SEPTEMBER), rows, new Change.NewLevel(LEVEL_7, january, null, false, Set.of()));
        rows = applied(rows, level);
        assertThat(level.repriced()).hasSize(5);
        assertThat(amount(rows, "2027-01")).isEqualTo("252.000");
        assertThat(amount(rows, "2027-02")).isEqualTo("270.000");
        assertThat(level.after().subtract(level.before())).isEqualTo("90.000");

        LocalDate march = date("2027-03-10");
        Result departure =
                planner(march, true).plan(ended(second(LEVEL_8, SEPTEMBER), march), rows, new Change.Departure(march));
        assertThat(departure.cancelled())
                .extracting(Installment::periodKey)
                .containsExactlyInAnyOrder("2027-04", "2027-05", "2027-06");
        assertThat(departure.cancelledTotal()).isEqualTo("810.000");
        // registration, five months at 252 and two at 270
        assertThat(departure.after()).isEqualTo("1950.000");
    }

    // The whole example of the spec, to the millime
    @Test
    void example_withCanteen() {
        Fee canteen = canteenFee(FeeRhythm.MONTH, monthKeys(), "90.000");
        Rights rights = rights(2).with(canteen("2026-10-01", null));
        List<Installment> rows = arrive(subject(LEVEL_7, rights, SEPTEMBER), SEPTEMBER);
        assertThat(InstallmentPlanner.total(rows)).isEqualTo("3480.000");

        LocalDate january = date("2027-01-12");
        rows = applied(
                rows,
                planner(january, true)
                        .plan(
                                subject(LEVEL_8, rights, SEPTEMBER),
                                rows,
                                new Change.NewLevel(LEVEL_7, january, null, false, Set.of())));
        LocalDate march = date("2027-03-10");
        Result departure = planner(march, true)
                .plan(ended(subject(LEVEL_8, rights, SEPTEMBER), march), rows, new Change.Departure(march));

        assertThat(departure.cancelled())
                .filteredOn(row -> row.feeId().equals(canteen.getId()))
                .extracting(Installment::periodKey)
                .containsExactlyInAnyOrder("2027-04", "2027-05", "2027-06");
        assertThat(departure.cancelledTotal()).isEqualTo("1080.000");
        assertThat(departure.after()).isEqualTo("2490.000");
    }

    // AC-18, AC-21: whole periods; a term counts as soon as one of its days is covered
    @ParameterizedTest
    @CsvSource({
        "2026-10-01, , T1 T2 T3",
        "2026-12-01, 2026-12-01, T1 T2",
        "2027-01-01, 2027-02-01, T2",
        "2027-04-01, , T3"
    })
    void subscription_months_termsCharged(String from, @Nullable String to, String terms) {
        Fee canteen = canteenFee(FeeRhythm.TERM, List.of("T1", "T2", "T3"), "200.000");

        List<Installment> rows = arrive(subject(LEVEL_7, rights(1).with(canteen(from, to)), SEPTEMBER), SEPTEMBER);

        assertThat(rows)
                .filteredOn(row -> row.feeId().equals(canteen.getId()))
                .extracting(Installment::periodKey)
                .containsExactly(terms.split(" "));
    }

    // AC-21, rule 4: later periods go; what is due stays for a SECRETARY, then nothing but a decision takes it
    @Test
    void subscription_ended_secretaryKeepsDue_thenDecided() {
        Fee canteen = canteenFee(FeeRhythm.MONTH, monthKeys(), "90.000");
        Subscription item = canteen("2026-10-01", null);
        List<Installment> rows = arrive(subject(LEVEL_7, rights(1).with(item), SEPTEMBER), SEPTEMBER);
        LocalDate today = date("2027-01-10");
        Subject after = subject(LEVEL_7, rights(1).with(item.endingIn(date("2026-11-01"))), SEPTEMBER);
        Change end = new Change.Subscribed(CANTEEN, date("2026-12-01"), null);

        Result director = planner(today, true).plan(after, rows, end);
        assertThat(director.cancelled())
                .hasSize(7)
                .allSatisfy(row -> assertThat(row.cancelReason()).isEqualTo(CancelReason.SUBSCRIPTION_ENDED));
        Result secretary = planner(today, false).plan(after, rows, end);
        assertThat(secretary.cancelled()).hasSize(5);
        assertThat(secretary.stillDue()).extracting(Installment::periodKey).containsExactly("2026-12", "2027-01");

        List<Installment> left = applied(rows, secretary);
        Subject level8 = new Subject(
                after.studentId(), after.establishmentId(), LEVEL_8, after.rights(), after.chargedFrom(), null);
        assertThat(planner(today, true)
                        .plan(level8, left, new Change.NewLevel(LEVEL_7, today, date("2026-10-01"), false, Set.of()))
                        .cancelled())
                .isEmpty();
        assertThat(planner(today, true)
                        .plan(after, left, new Change.PlanChange(date("2026-10-01"), Set.of(canteen.getId()), Map.of()))
                        .changesNothing())
                .isTrue();
        Set<UUID> ids = secretary.stillDue().stream().map(Installment::id).collect(java.util.stream.Collectors.toSet());
        assertThat(planner(today, true)
                        .plan(after, left, new Change.Decision(ids, true))
                        .cancelled())
                .hasSize(2)
                .allSatisfy(row -> assertThat(row.cancelReason()).isEqualTo(CancelReason.REVIEW));
    }

    // AC-29: one discount: the better of sibling and staff; an individual one replaces both, even if lower
    @Test
    void discounts_oneAtMost() {
        rules.add(DiscountRule.builder()
                .type(DiscountRuleType.STAFF)
                .amount(new BigDecimal("50.000"))
                .fromMonth(date("2026-09-01"))
                .feeIds(List.of(tuition.getId()))
                .build());
        Rights rights = staff(rights(2), "2026-11-01").with(individual(tuition, "5", "2027-01-01", "2027-02-01"));

        List<Installment> rows = arrive(subject(LEVEL_7, rights, SEPTEMBER), SEPTEMBER);

        assertThat(amount(rows, "2026-10")).isEqualTo("252.000");
        assertThat(amount(rows, "2026-11")).isEqualTo("230.000");
        assertThat(row(rows, "2026-11").discountType()).isEqualTo(DiscountType.STAFF);
        assertThat(amount(rows, "2027-01")).isEqualTo("266.000");
        assertThat(row(rows, "2027-02").discountType()).isEqualTo(DiscountType.INDIVIDUAL);
        assertThat(amount(rows, "2027-03")).isEqualTo("230.000");
    }

    // AC-28: only the months and the fee of the discount; nothing is created nor cancelled
    @Test
    void discountChange_onlyReprices() {
        List<Installment> rows = arrive(first(LEVEL_7, SEPTEMBER), SEPTEMBER);
        rows = rows.stream().filter(row -> !row.periodKey().equals("ONCE")).toList();
        Rights rights = rights(1).with(individual(tuition, "50", "2027-01-01", "2027-02-01"));

        Result result = planner(date("2026-12-10"), true)
                .plan(subject(LEVEL_7, rights, SEPTEMBER), rows, new Change.Discounts(date("2027-01-01"), null));

        assertThat(result.repriced()).extracting(Installment::periodKey).containsExactly("2027-01", "2027-02");
        assertThat(result.after().subtract(result.before())).isEqualTo("-280.000");
        assertThat(result.created()).isEmpty();
        assertThat(result.cancelled()).isEmpty();
    }

    // AC-35: a moved student pays no registration and no current month; a new price or rule must not add them
    @Test
    void planChange_doesNotChargeWhoWasNotCharged() {
        LocalDate day = date("2027-01-12");
        Subject moved = first(LEVEL_7, day);
        List<Installment> rows = saved(planner(day, true)
                .plan(moved, List.of(), new Change.Arrival(day, day.minusDays(1), false, true))
                .created());
        price(registration, LEVEL_7, "170.000", "2027-01-01");
        price(tuition, LEVEL_7, "290.000", "2027-01-01");

        Result prices = planner(day, true).plan(moved, rows, new Change.PlanChange(date("2027-01-01"), null, Map.of()));

        assertThat(prices.created()).isEmpty();
        assertThat(prices.repriced()).hasSize(5);
    }

    // AC-35: neither when the change starts with the school year, before the move
    @Test
    void planChange_fromTheFirstMonth_movedStudentStillSpared() {
        LocalDate day = date("2026-11-10");
        List<Installment> rows = moved(day);
        price(tuition, LEVEL_7, "290.000", "2026-10-01");

        Result result = planner(day, true)
                .plan(first(LEVEL_7, day), rows, new Change.PlanChange(date("2026-09-01"), null, Map.of()));

        assertThat(result.created()).isEmpty();
        assertThat(result.repriced()).hasSize(7);
    }

    // AC-11, AC-15: a fee charged once, without a date, added from next month: owed by those already there and by
    // those who come before it starts
    @Test
    void planChange_undatedFeeFromNextMonth_chargedOnce() {
        List<Installment> rows = arrive(first(LEVEL_7, SEPTEMBER), SEPTEMBER);
        LocalDate today = date("2026-12-23");
        Fee insurance = fee(FeeKind.OTHER, FeeRhythm.ONCE, List.of("ONCE"));
        price(insurance, LEVEL_7, "40.000", "2027-01-01");
        Change added =
                new Change.PlanChange(date("2027-01-01"), Set.of(insurance.getId()), Map.of(LEVEL_7, LocalDate.MAX));

        Result result = planner(today, true).plan(first(LEVEL_7, SEPTEMBER), rows, added);
        assertThat(result.created()).singleElement().satisfies(row -> {
            assertThat(row.amount()).isEqualTo("40.000");
            assertThat(row.dueDate()).isEqualTo("2027-01-01");
        });
        assertThat(planner(today, true)
                        .plan(first(LEVEL_7, SEPTEMBER), applied(rows, result), added)
                        .changesNothing())
                .isTrue();
        assertThat(arrive(first(LEVEL_7, today), today))
                .filteredOn(row -> row.feeId().equals(insurance.getId()))
                .singleElement()
                .satisfies(row -> assertThat(row.dueDate()).isEqualTo("2027-01-01"));
    }

    // AC-10, AC-11: what starts later does not count for who arrives before
    @Test
    void arrival_beforePriceOrDiscountStarts_notApplied() {
        rules.clear();
        rules.add(DiscountRule.builder()
                .type(DiscountRuleType.SIBLING)
                .childRank((short) 2)
                .rate(new BigDecimal("10"))
                .fromMonth(date("2027-02-01"))
                .feeIds(List.of(tuition.getId()))
                .build());
        Fee study = fee(FeeKind.OTHER, FeeRhythm.MONTH, monthKeys());
        price(study, LEVEL_7, "20.000", "2027-03-01");
        LocalDate day = date("2027-01-20");

        List<Installment> rows = arrive(second(LEVEL_7, day), day);

        assertThat(ofTuition(rows))
                .extracting(Installment::periodKey, row -> row.amount().toPlainString())
                .startsWith(tuple("2027-01", "280.000"), tuple("2027-02", "252.000"));
        assertThat(rows)
                .filteredOn(row -> row.feeId().equals(study.getId()))
                .extracting(Installment::periodKey)
                .containsExactly("2027-03", "2027-04", "2027-05", "2027-06");
    }

    // AC-10: the fees a discount lowers change with it, from its month
    @Test
    void discount_onAnotherFeeLater() {
        Fee study = fee(FeeKind.OTHER, FeeRhythm.MONTH, monthKeys());
        price(study, LEVEL_7, "20.000", "2026-09-01");
        rules.add(DiscountRule.builder()
                .type(DiscountRuleType.SIBLING)
                .childRank((short) 2)
                .rate(new BigDecimal("50"))
                .fromMonth(date("2027-02-01"))
                .feeIds(List.of(study.getId()))
                .build());

        List<Installment> rows = arrive(second(LEVEL_7, SEPTEMBER), SEPTEMBER);

        assertThat(amount(ofTuition(rows), "2027-01")).isEqualTo("252.000");
        assertThat(amount(ofTuition(rows), "2027-02")).isEqualTo("280.000");
        List<Installment> others =
                rows.stream().filter(row -> row.feeId().equals(study.getId())).toList();
        assertThat(amount(others, "2027-01")).isEqualTo("20.000");
        assertThat(amount(others, "2027-02")).isEqualTo("10.000");
    }

    // AC-35: the level typed by mistake on the day of the move is replaced; what was spared stays spared
    @Test
    void newLevel_onTheDayOfTheMove_chargesNothingNew() {
        price(registration, LEVEL_UNPRICED, "150.000", "2026-09-01");
        LocalDate day = date("2026-11-10");
        List<Installment> rows = moved(day);
        InstallmentPlanner planner = planner(day, true);

        Result result =
                planner.plan(first(LEVEL_8, day), rows, new Change.NewLevel(LEVEL_7, day, null, true, Set.of()));
        assertThat(result.created()).isEmpty();
        assertThat(result.repriced()).hasSize(7);
        // unless it is ticked (AC-33)
        assertThat(planner.plan(
                                first(LEVEL_8, day),
                                rows,
                                new Change.NewLevel(LEVEL_7, day, null, true, Set.of(registration.getId())))
                        .created())
                .extracting(Installment::feeId)
                .containsExactly(registration.getId());
        // the first level had no tuition price: the new one is charged (AC-15)
        List<Installment> unpriced =
                saved(planner.plan(first(LEVEL_UNPRICED, day), List.of(), new Change.Arrival(day, null, true, true))
                        .created());
        assertThat(planner.plan(
                                first(LEVEL_8, day),
                                unpriced,
                                new Change.NewLevel(LEVEL_UNPRICED, day, null, true, Set.of()))
                        .created())
                .hasSize(8);
    }

    // AC-35: enrolled some time after the move: only the periods begun before it are due in the old school
    @ParameterizedTest
    @CsvSource({"2026-11-12, 2026-12", "2027-02-12, 2027-02"})
    void arrival_enrolledAfterTheMove(LocalDate day, String firstMonth) {
        Result result = planner(day, true)
                .plan(first(LEVEL_7, day), List.of(), new Change.Arrival(day, date("2026-11-09"), false, true));

        assertThat(result.created()).extracting(Installment::periodKey).startsWith(firstMonth);
        assertThat(result.created()).noneMatch(row -> row.feeId().equals(registration.getId()));
    }

    // AC-30: after a change of level by a SECRETARY, the decision gives the price of the new level
    @Test
    void decision_afterLevelChange_reprices() {
        List<Installment> rows = arrive(first(LEVEL_8, SEPTEMBER), SEPTEMBER);
        LocalDate today = date("2026-12-10");
        UUID november = row(rows, "2026-11").id();

        Result result = planner(today, true)
                .plan(first(LEVEL_7, SEPTEMBER), rows, new Change.Decision(Set.of(november), false));

        assertThat(result.repriced()).singleElement().satisfies(row -> {
            assertThat(row.periodKey()).isEqualTo("2026-11");
            assertThat(row.amount()).isEqualTo("280.000");
        });
    }

    // AC-25: rate of the rank, 4 and more together; rounded to the millime
    @ParameterizedTest
    @CsvSource({
        "1, 280.005, 280.005",
        "2, 280.005, 252.004",
        "3, 280.005, 238.004",
        "4, 280.005, 224.004",
        "7, 100.000, 80.000"
    })
    void sibling_rank_discount(int rank, String price, BigDecimal expected) {
        price(tuition, LEVEL_7, price, "2026-10-01");
        Subject subject = subject(LEVEL_7, rights(rank), SEPTEMBER);

        assertThat(amount(arrive(subject, SEPTEMBER), "2026-11")).isEqualTo(expected);
    }

    // AC-24, AC-29: an amount is never more than the price
    @Test
    void sibling_amount_cappedAtThePrice() {
        rules.clear();
        rules.add(DiscountRule.builder()
                .type(DiscountRuleType.SIBLING)
                .childRank((short) 2)
                .amount(new BigDecimal("999.000"))
                .fromMonth(date("2026-09-01"))
                .feeIds(List.of(tuition.getId()))
                .build());

        assertThat(amount(arrive(second(LEVEL_7, SEPTEMBER), SEPTEMBER), "2026-11"))
                .isEqualTo("0.000");
    }

    // AC-12, design "Periods": first month and first term charged for an arrival day
    @ParameterizedTest
    @CsvSource({
        "2026-09-15, 2026-09, T1",
        "2026-11-30, 2026-11, T1",
        "2026-12-13, 2026-12, T1",
        "2026-12-20, 2026-12, T2",
        "2027-06-30, 2027-06, T3"
    })
    void arrival_day_firstPeriods(LocalDate from, String month, String term) {
        Fee perTerm = fee(FeeKind.OTHER, FeeRhythm.TERM, List.of("T1", "T2", "T3"));
        price(perTerm, LEVEL_7, "60.000", "2026-09-01");

        List<Installment> rows = arrive(first(LEVEL_7, from), from);

        assertThat(rows)
                .filteredOn(row -> row.feeId().equals(tuition.getId()))
                .extracting(Installment::periodKey)
                .startsWith(month);
        assertThat(rows)
                .filteredOn(row -> row.feeId().equals(perTerm.getId()))
                .extracting(Installment::periodKey)
                .startsWith(term);
        assertThat(rows).filteredOn(row -> row.periodKey().equals("ONCE")).hasSize(1);
    }

    // Design "Periods": last periods that stay due for a departure day
    @ParameterizedTest
    @CsvSource({"2026-11-01, 3, 1", "2026-12-20, 4, 1", "2026-12-28, 4, 2", "2027-03-20, 7, 2"})
    void departure_day_staysDue(LocalDate lastDay, int months, int terms) {
        Fee perTerm = fee(FeeKind.OTHER, FeeRhythm.TERM, List.of("T1", "T2", "T3"));
        price(perTerm, LEVEL_7, "60.000", "2026-09-01");
        List<Installment> rows = arrive(first(LEVEL_7, SEPTEMBER), SEPTEMBER);

        List<Installment> after = applied(
                rows,
                planner(lastDay, true)
                        .plan(ended(first(LEVEL_7, SEPTEMBER), lastDay), rows, new Change.Departure(lastDay)));

        assertThat(ofTuition(after)).filteredOn(Installment::active).hasSize(months);
        assertThat(after)
                .filteredOn(row -> row.active() && row.feeId().equals(perTerm.getId()))
                .hasSize(terms);
    }

    // AC-5, design "Periods": billing from January; a term counts by its middle day; the registration is past
    @Test
    void billingStart_january_pastSkippedForThoseAlreadyThere() {
        plan.setBillingStartMonth(date("2027-01-01"));
        Fee perTerm = fee(FeeKind.OTHER, FeeRhythm.TERM, List.of("T1", "T2", "T3"));
        price(perTerm, LEVEL_7, "60.000", "2026-09-01");
        LocalDate january = date("2027-01-01");
        InstallmentPlanner planner = planner(january, true);

        Result already =
                planner.plan(first(LEVEL_7, january), List.of(), new Change.Arrival(january, null, true, false));
        Result newcomer =
                planner.plan(first(LEVEL_7, january), List.of(), new Change.Arrival(january, null, true, true));

        assertThat(already.created())
                .extracting(Installment::periodKey)
                .containsExactlyInAnyOrder(
                        "2027-01", "2027-02", "2027-03", "2027-04", "2027-05", "2027-06", "T2", "T3");
        assertThat(newcomer.created())
                .hasSize(9)
                .extracting(Installment::periodKey)
                .contains("ONCE");
    }

    // Rule 3: the date of the plan, or the day it is created if later
    @Test
    void dueDate_neverBeforeCreation() {
        List<Installment> rows = planner(date("2026-11-20"), true)
                .plan(first(LEVEL_7, SEPTEMBER), List.of(), new Change.Arrival(SEPTEMBER, null, true, true))
                .created();

        assertThat(row(rows, "2026-09").dueDate()).isEqualTo("2026-11-20");
        assertThat(row(rows, "2026-12").dueDate()).isEqualTo("2026-12-05");
        assertThat(row(rows, "ONCE").dueDate()).isEqualTo("2026-11-20");
    }

    // AC-35: in the new establishment, fees start with the next period; registration only if asked
    @Test
    void arrival_moved_nextPeriodAndNoRegistration() {
        LocalDate day = date("2027-01-12");

        Result result = planner(day, true)
                .plan(first(LEVEL_7, day), List.of(), new Change.Arrival(day, day.minusDays(1), false, true));

        assertThat(result.created())
                .extracting(Installment::periodKey)
                .containsExactly("2027-02", "2027-03", "2027-04", "2027-05", "2027-06");
    }

    // AC-38: back in the year: from the current period, never charged twice, not the months away
    @Test
    void arrival_afterDeparture_currentPeriodOn() {
        List<Installment> rows = arrive(second(LEVEL_7, SEPTEMBER), SEPTEMBER);
        LocalDate left = date("2026-11-10");
        rows = applied(
                rows,
                planner(left, true).plan(ended(second(LEVEL_7, SEPTEMBER), left), rows, new Change.Departure(left)));
        LocalDate back = date("2027-02-03");

        Result result =
                planner(back, true).plan(second(LEVEL_7, SEPTEMBER), rows, new Change.Arrival(back, null, true, true));

        assertThat(result.repriced()).isEmpty();
        assertThat(result.created())
                .extracting(Installment::periodKey)
                .containsExactly("2027-02", "2027-03", "2027-04", "2027-05", "2027-06");
        assertThat(result.created()).allSatisfy(row -> assertThat(row.amount()).isEqualTo("252.000"));

        // a price change later does not bring back the months away
        price(tuition, LEVEL_7, "290.000", "2026-12-01");
        Result change = planner(back, true)
                .plan(
                        second(LEVEL_7, SEPTEMBER),
                        applied(rows, result),
                        new Change.PlanChange(date("2026-12-01"), Set.of(tuition.getId()), Map.of()));
        assertThat(change.created()).isEmpty();
        assertThat(change.repriced()).hasSize(5);
    }

    // AC-33, AC-34: fees charged once only when chosen; an earlier month when asked; everything on the first day
    @Test
    void newLevel_choices() {
        price(registration, LEVEL_8, "180.000", "2026-09-01");
        prices.get(registration.getId()).get(LEVEL_8).removeFirst();
        List<Installment> rows = arrive(first(LEVEL_7, SEPTEMBER), SEPTEMBER);
        LocalDate day = date("2026-12-10");
        InstallmentPlanner planner = planner(day, true);

        Result next =
                planner.plan(first(LEVEL_8, SEPTEMBER), rows, new Change.NewLevel(LEVEL_7, day, null, false, Set.of()));
        assertThat(next.repriced()).hasSize(6);
        Result once = planner.plan(
                first(LEVEL_8, SEPTEMBER),
                rows,
                new Change.NewLevel(LEVEL_7, day, null, false, Set.of(registration.getId())));
        assertThat(once.repriced()).hasSize(7);
        Result october = planner.plan(
                first(LEVEL_8, SEPTEMBER),
                rows,
                new Change.NewLevel(LEVEL_7, day, date("2026-10-01"), false, Set.of()));
        assertThat(october.repriced()).hasSize(9);
        Result everything = planner.plan(
                first(LEVEL_8, SEPTEMBER), rows, new Change.NewLevel(LEVEL_7, SEPTEMBER, null, true, Set.of()));
        assertThat(everything.repriced()).hasSize(11);
    }

    // AC-15, AC-32: a level without price: what follows is cancelled, and comes back with a price
    @Test
    void newLevel_withoutPrice_thenPriced() {
        List<Installment> rows = arrive(first(LEVEL_7, SEPTEMBER), SEPTEMBER);
        LocalDate day = date("2026-12-10");
        Result result = planner(day, true)
                .plan(first(LEVEL_UNPRICED, SEPTEMBER), rows, new Change.NewLevel(LEVEL_7, day, null, false, Set.of()));
        assertThat(result.cancelled())
                .hasSize(6)
                .allSatisfy(row -> assertThat(row.cancelReason()).isEqualTo(CancelReason.NO_PRICE));

        price(tuition, LEVEL_UNPRICED, "350.000", "2027-01-01");
        Result priced = planner(day, true)
                .plan(
                        first(LEVEL_UNPRICED, SEPTEMBER),
                        applied(rows, result),
                        new Change.PlanChange(date("2027-01-01"), Set.of(tuition.getId()), Map.of()));
        assertThat(priced.created()).hasSize(6);
        assertThat(priced.after().subtract(priced.before())).isEqualTo("2100.000");
    }

    // Rule 4: a SECRETARY does not lower what is due; raising it is fine
    @Test
    void filters_dueNotLoweredBySecretary() {
        List<Installment> rows = arrive(first(LEVEL_8, SEPTEMBER), SEPTEMBER);
        LocalDate today = date("2026-12-10");
        Change october = new Change.NewLevel(LEVEL_7, today, date("2026-10-01"), false, Set.of());

        Result secretary = planner(today, false).plan(first(LEVEL_7, SEPTEMBER), rows, october);
        assertThat(secretary.dueKept()).isEqualTo(3);
        assertThat(secretary.repriced()).hasSize(6);
        Result director = planner(today, true).plan(first(LEVEL_7, SEPTEMBER), rows, october);
        assertThat(director.dueKept()).isZero();
        assertThat(director.repriced()).hasSize(9);

        LocalDate left = date("2026-10-15");
        Result departure =
                planner(today, false).plan(ended(first(LEVEL_8, SEPTEMBER), left), rows, new Change.Departure(left));
        assertThat(departure.dueKept()).isEqualTo(2);
        assertThat(departure.cancelled()).hasSize(6);
    }

    // Rule 5 and design: a paid installment never changes; a corrected one only goes with a departure
    @Test
    void filters_paidAndCorrected() {
        List<Installment> rows = new ArrayList<>(arrive(first(LEVEL_7, SEPTEMBER), SEPTEMBER));
        Installment paid = row(rows, "2027-02");
        Installment corrected = corrected(row(rows, "2027-03"));
        rows.set(rows.indexOf(row(rows, "2027-03")), corrected);
        LocalDate day = date("2027-01-12");
        InstallmentPlanner planner = new InstallmentPlanner(planPrices(), day, true, Set.of(paid.id()));

        Result level =
                planner.plan(first(LEVEL_8, SEPTEMBER), rows, new Change.NewLevel(LEVEL_7, day, null, false, Set.of()));
        assertThat(level.paidKept()).isEqualTo(1);
        assertThat(level.correctedKept()).isEqualTo(1);
        assertThat(level.repriced()).hasSize(3);

        Result departure = planner.plan(ended(first(LEVEL_7, SEPTEMBER), day), rows, new Change.Departure(day));
        assertThat(departure.paidKept()).isEqualTo(1);
        assertThat(departure.cancelled()).contains(corrected.cancelled(CancelReason.DEPARTURE));
    }

    // AC-14: a later first month cancels, an earlier one brings back; the registration stays
    @Test
    void firstMonth_laterThenEarlier() {
        List<Installment> rows = arrive(first(LEVEL_7, SEPTEMBER), SEPTEMBER);
        LocalDate today = date("2026-12-10");
        LocalDate november = date("2026-11-01");

        Result later = planner(today, true).plan(first(LEVEL_7, november), rows, new Change.FirstMonth());
        assertThat(later.cancelled())
                .extracting(Installment::periodKey)
                .containsExactlyInAnyOrder("2026-09", "2026-10");

        Result earlier = planner(today, true)
                .plan(first(LEVEL_7, date("2026-10-01")), applied(rows, later), new Change.FirstMonth());
        assertThat(earlier.created()).extracting(Installment::periodKey).containsExactly("2026-10");
        assertThat(earlier.cancelled()).isEmpty();
    }

    // AC-11: a stopped fee: later periods are cancelled, earlier ones stay
    @Test
    void planChange_stoppedFee() {
        List<Installment> rows = arrive(first(LEVEL_7, SEPTEMBER), SEPTEMBER);
        LocalDate march = date("2027-03-01");
        tuition.setStoppedFrom(march);

        Result result = planner(date("2027-01-10"), true)
                .plan(first(LEVEL_7, SEPTEMBER), rows, new Change.PlanChange(march, Set.of(tuition.getId()), Map.of()));

        assertThat(result.cancelled())
                .hasSize(4)
                .allSatisfy(row -> assertThat(row.cancelReason()).isEqualTo(CancelReason.FEE_STOPPED));
    }

    // ---------------------------------------------------------------------------------- helpers

    private static LocalDate date(String value) {
        return LocalDate.parse(value);
    }

    private static List<String> monthKeys() {
        return FeePeriods.months(YEAR).stream().map(Object::toString).toList();
    }

    private Fee fee(FeeKind kind, FeeRhythm rhythm, List<String> keys) {
        Fee fee = Fee.builder().kind(kind).rhythm(rhythm).nameFr(kind.name()).build();
        ReflectionTestUtils.setField(fee, "id", UUID.randomUUID());
        fees.add(fee);
        periods.put(
                fee.getId(),
                keys.stream()
                        .map(key -> FeePlanTemplates.period(
                                fee,
                                FeePeriods.find(rhythm, key, null, YEAR, TERMS, 5)
                                        .orElseThrow()))
                        .toList());
        return fee;
    }

    private void price(Fee fee, UUID level, String amount, String from) {
        prices.computeIfAbsent(fee.getId(), id -> new HashMap<>())
                .computeIfAbsent(level, id -> new ArrayList<>())
                .add(FeePrice.builder()
                        .feeId(fee.getId())
                        .offeredLevelId(level)
                        .amount(new BigDecimal(amount))
                        .fromMonth(date(from))
                        .build());
    }

    private void rule(int rank, String rate) {
        rules.add(DiscountRule.builder()
                .type(DiscountRuleType.SIBLING)
                .childRank((short) rank)
                .rate(new BigDecimal(rate))
                .fromMonth(date("2026-09-01"))
                .feeIds(List.of(tuition.getId()))
                .build());
    }

    private PlanPrices planPrices() {
        return new PlanPrices(plan, YEAR, fees, periods, prices, rules);
    }

    private InstallmentPlanner planner(LocalDate today, boolean mayLowerDue) {
        return new InstallmentPlanner(planPrices(), today, mayLowerDue, Set.of());
    }

    private static Subject subject(UUID level, Rights rights, LocalDate from) {
        return new Subject(new UUID(0, 1), YEAR.establishmentId(), level, rights, from, null);
    }

    /** As given with the first fees. */
    private static Rights rights(int siblingRank) {
        return new Rights(siblingRank, StudentFeeEngine.automaticDiscounts(siblingRank, null, YEAR), List.of());
    }

    private static Rights staff(Rights rights, String from) {
        return rights.with(StudentFeeEngine.automatic(DiscountType.STAFF, date(from), YEAR));
    }

    private StudentDiscount individual(Fee fee, String rate, String from, @Nullable String to) {
        return StudentDiscount.builder()
                .type(DiscountType.INDIVIDUAL)
                .feeId(fee.getId())
                .rate(new BigDecimal(rate))
                .fromMonth(date(from))
                .toMonth(to == null ? null : date(to))
                .reason("Accord")
                .build();
    }

    private static Subscription canteen(String from, @Nullable String to) {
        return Subscription.builder()
                .schoolServiceId(CANTEEN)
                .fromMonth(date(from))
                .toMonth(to == null ? null : date(to))
                .build();
    }

    private Fee canteenFee(FeeRhythm rhythm, List<String> keys, String amount) {
        Fee fee = fee(FeeKind.SERVICE, rhythm, keys);
        fee.setSchoolServiceId(CANTEEN);
        price(fee, LEVEL_7, amount, "2026-09-01");
        price(fee, LEVEL_8, amount, "2026-09-01");
        return fee;
    }

    private static Subject first(UUID level, LocalDate from) {
        return subject(level, rights(1), from);
    }

    private static Subject second(UUID level, LocalDate from) {
        return subject(level, rights(2), from);
    }

    private static Subject ended(Subject s, LocalDate lastDay) {
        return new Subject(
                s.studentId(), s.establishmentId(), s.offeredLevelId(), s.rights(), s.chargedFrom(), lastDay);
    }

    /** Arrived on {@code from}, seen that day. */
    private List<Installment> arrive(Subject subject, LocalDate from) {
        return saved(planner(from, true)
                .plan(subject, List.of(), new Change.Arrival(from, null, true, true))
                .created());
    }

    /** Moved here on {@code day}, without the registration fee. */
    private List<Installment> moved(LocalDate day) {
        return saved(planner(day, true)
                .plan(first(LEVEL_7, day), List.of(), new Change.Arrival(day, day.minusDays(1), false, true))
                .created());
    }

    private static List<Installment> saved(List<Installment> rows) {
        return rows.stream()
                .map(row -> with(row, UUID.randomUUID(), row.corrected()))
                .toList();
    }

    private static Installment corrected(Installment row) {
        return with(row, row.id(), true);
    }

    private static Installment with(Installment r, UUID id, boolean corrected) {
        return new Installment(
                id,
                r.version(),
                r.studentId(),
                r.establishmentId(),
                r.academicYearId(),
                r.feeId(),
                r.offeredLevelId(),
                r.periodKey(),
                r.startDate(),
                r.endDate(),
                r.dueDate(),
                r.listAmount(),
                r.discountType(),
                r.discountRate(),
                r.discountAmount(),
                r.amount(),
                corrected,
                r.cancelReason());
    }

    /** What the store would hold after the change; checks that the announced total is the real one. */
    private static List<Installment> applied(List<Installment> rows, Result result) {
        Map<String, Installment> after = new HashMap<>();
        Stream.of(rows, saved(result.created()), result.repriced(), result.cancelled())
                .flatMap(List::stream)
                .forEach(row -> after.put(row.feeId() + row.periodKey(), row));
        List<Installment> list = List.copyOf(after.values());
        assertThat(InstallmentPlanner.total(list)).isEqualByComparingTo(result.after());
        return list;
    }

    private List<Installment> ofTuition(List<Installment> rows) {
        return rows.stream().filter(row -> row.feeId().equals(tuition.getId())).toList();
    }

    private static Installment row(List<Installment> rows, String key) {
        return rows.stream().filter(r -> r.periodKey().equals(key)).findFirst().orElseThrow();
    }

    private static BigDecimal amount(List<Installment> rows, String key) {
        return row(rows, key).amount();
    }
}
