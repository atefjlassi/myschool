package com.myschool.finance.internal.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.myschool.finance.internal.domain.AllocationStore.Received;
import com.myschool.finance.internal.domain.AllocationStore.Source;
import com.myschool.finance.internal.domain.FeeKind;
import com.myschool.finance.internal.domain.OwedInstallment;
import com.myschool.finance.internal.domain.PaymentMeans.Method;
import com.myschool.finance.internal.service.AccountRow.Label;
import com.myschool.finance.internal.service.AccountRow.SchoolYear;
import com.myschool.finance.internal.service.FamilyMoney.Given;
import com.myschool.finance.internal.service.SharingPlanner.Line;
import com.myschool.finance.internal.service.SharingPlanner.Money;
import com.myschool.finance.internal.service.SharingPlanner.Share;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.junit.jupiter.api.Test;

/** F-105 AC-7, AC-8, AC-9, AC-10, AC-16 and the balance: pure rules, no database. */
class SharingPlannerTest {

    private static final SchoolYear YEAR = new SchoolYear(UUID.randomUUID(), "2026-2027", false);
    private static final SchoolYear ENDED = new SchoolYear(UUID.randomUUID(), "2025-2026", true);
    private static final LocalDate TODAY = LocalDate.of(2026, 9, 20);
    private static final int REGISTRATION = 0;
    private static final int TUITION = 1;
    private static final int CANTEEN = 2;

    // AC-7, AC-9 and the example of the spec, to the millime: 900 cash, cheque A 622, cheque B 700
    @Test
    void proposeAndSplit_exampleOfTheSpec() {
        List<AccountRow> rows = example();
        BigDecimal total = money("2222.000");

        List<Line> lines = SharingPlanner.propose(new FamilyMoney(TODAY, rows, List.of()).open(), total);
        List<Share> shares = SharingPlanner.split(
                List.of(
                        cash("900.000"),
                        // given out of order: the date decides
                        cheque("700.000", LocalDate.of(2026, 11, 5)),
                        cheque("622.000", LocalDate.of(2026, 10, 5))),
                lines);

        assertThat(SharingPlanner.total(lines)).isEqualByComparingTo(total);
        Map<UUID, AccountRow> byId = rows.stream().collect(Collectors.toMap(AccountRow::id, Function.identity()));
        assertThat(byDueDateAndChild(shares.get(0), byId))
                .containsExactly(
                        "2026-09-15 131 150.000",
                        "2026-09-15 131 280.000",
                        "2026-09-15 132 150.000",
                        "2026-09-15 132 252.000",
                        "2026-10-05 131 68.000");
        assertThat(byDueDateAndChild(shares.get(2), byId))
                .containsExactly(
                        "2026-10-05 131 212.000",
                        "2026-10-05 132 252.000",
                        "2026-10-05 132 90.000",
                        "2026-11-05 131 68.000");
        assertThat(byDueDateAndChild(shares.get(1), byId))
                .containsExactly(
                        "2026-11-05 131 212.000",
                        "2026-11-05 132 252.000",
                        "2026-11-05 132 90.000",
                        "2026-12-05 131 146.000");
        assertThat(shares).allSatisfy(share -> assertThat(share.rest()).isEqualByComparingTo("0"));
    }

    // AC-7: same due date: matricule, then the order of the fees in the plan
    @Test
    void order_sameDueDate_matriculeThenFee() {
        LocalDate due = LocalDate.of(2026, 10, 5);
        AccountRow canteen = row("131", CANTEEN, due, "90.000");
        AccountRow tuition = row("131", TUITION, due, "280.000");
        AccountRow brother = row("132", REGISTRATION, due, "150.000");
        AccountRow older = row("999", CANTEEN, due.minusDays(1), "10.000");

        assertThat(new FamilyMoney(TODAY, List.of(brother, canteen, older, tuition), List.of()).rows())
                .containsExactly(older, tuition, canteen, brother);
    }

    // AC-8, AC-10: never more than what is left; the rest is credit, of the last means used
    @Test
    void propose_moreThanWhatIsLeft_restIsCredit() {
        AccountRow half = received(row("131", TUITION, TODAY, "280.000"), "100.000", "80.000", "0.000");
        AccountRow full = received(row("131", CANTEEN, TODAY, "90.000"), "90.000", "0.000", "0.000");
        AccountRow free = row("131", REGISTRATION, TODAY, "0.000");

        List<Line> lines = SharingPlanner.propose(List.of(full, half, free), money("150.500"));
        List<Share> shares =
                SharingPlanner.split(List.of(cheque("50.500", null), cash("60.000"), cheque("40.000", TODAY)), lines);

        assertThat(lines).containsExactly(new Line(half.id(), money("100.000")));
        assertThat(shares.get(1).lines()).containsExactly(new Line(half.id(), money("60.000")));
        assertThat(shares.get(2).lines()).containsExactly(new Line(half.id(), money("40.000")));
        // without a date: used last
        assertThat(shares.get(0).lines()).isEmpty();
        assertThat(shares.get(0).rest()).isEqualByComparingTo("50.500");
    }

    @Test
    void split_moreThanTheMoney_refused() {
        List<Line> lines = List.of(new Line(UUID.randomUUID(), money("2.000")));

        assertThatThrownBy(() -> SharingPlanner.split(List.of(cash("1.999")), lines))
                .isInstanceOf(IllegalArgumentException.class);
    }

    // Business rule 2, on 500 random families: each means = what it pays + its credit; no installment is overpaid
    @Test
    void split_random_sumsHold() {
        Random random = new Random(105);
        for (int n = 0; n < 500; n++) {
            List<AccountRow> rows = new ArrayList<>();
            for (int i = random.nextInt(12); i >= 0; i--) {
                rows.add(row(
                        "" + random.nextInt(3), random.nextInt(3), TODAY.plusDays(random.nextInt(90)), amount(random)));
            }
            Collections.shuffle(rows, random);
            FamilyMoney before = new FamilyMoney(TODAY, rows, List.of());
            List<Money> money = new ArrayList<>();
            for (int i = random.nextInt(5); i >= 0; i--) {
                money.add(new Money(
                        random.nextBoolean(),
                        TODAY.plusDays(random.nextInt(90)),
                        money(amount(random)).add(money("0.001"))));
            }
            BigDecimal total = FamilyMoney.sum(money.stream(), Money::amount);

            List<Line> lines = SharingPlanner.propose(before.open(), total);
            List<Share> shares = SharingPlanner.split(money, lines);
            List<Given> given = new ArrayList<>();
            for (int i = 0; i < money.size(); i++) {
                assertThat(SharingPlanner.total(shares.get(i).lines())
                                .add(shares.get(i).rest()))
                        .isEqualByComparingTo(money.get(i).amount());
                given.add(new Given(Method.CHEQUE, money.get(i).cashed(), shares.get(i)));
            }
            FamilyMoney after = before.with(given);
            assertThat(after.rows()).allSatisfy(row -> assertThat(row.left()).isNotNegative());
            var was = before.balance();
            var is = after.balance();
            assertThat(is.paid().add(is.covered()).add(is.credit())).isEqualByComparingTo(total);
            assertThat(is.paid().add(is.covered()).add(is.left())).isEqualByComparingTo(was.left());
        }
    }

    // AC-16: the first label that fits
    @Test
    void label_firstThatFits() {
        AccountRow due = row("131", TUITION, TODAY, "100.000");
        AccountRow late = row("131", TUITION, TODAY.minusDays(1), "100.000");

        assertThat(row("131", TUITION, TODAY.minusDays(1), "0.000").label(TODAY))
                .isNull();
        assertThat(received(late, "100.000", "0.000", "0.000").label(TODAY)).isEqualTo(Label.PAID);
        assertThat(received(late, "99.999", "0.001", "0.000").label(TODAY)).isEqualTo(Label.COVERED_BY_CHEQUE);
        assertThat(received(late, "0.000", "0.000", "100.000").label(TODAY)).isEqualTo(Label.COVERED_BY_BILL);
        assertThat(received(late, "0.000", "50.000", "50.000").label(TODAY)).isEqualTo(Label.COVERED_BY_BOTH);
        assertThat(received(late, "99.999", "0.000", "0.000").label(TODAY)).isEqualTo(Label.LATE);
        // due today is not late
        assertThat(received(due, "0.000", "0.001", "0.000").label(TODAY)).isEqualTo(Label.PARTIAL);
        assertThat(due.label(TODAY)).isEqualTo(Label.UPCOMING);
    }

    // "Balance of a family": an ended year counts, whole, only while something is left in it
    @Test
    void balance_endedYear_onlyWhileSomethingIsLeft() {
        AccountRow now = received(row("131", TUITION, TODAY, "100.000"), "30.000", "20.000", "0.000");
        AccountRow old =
                received(row(ENDED, "131", TUITION, TODAY.minusYears(1), "50.000"), "50.000", "0.000", "0.000");
        AccountRow oldOwed = row(ENDED, "131", CANTEEN, TODAY.minusYears(1), "7.000");
        List<Source> credit = List.of(source(true, "5.000"), source(false, "3.000"), source(true, "0.000"));

        var closed = new FamilyMoney(TODAY, List.of(now, old), credit).balance();
        assertThat(closed.paid()).isEqualByComparingTo("30.000");
        assertThat(closed.covered()).isEqualByComparingTo("20.000");
        assertThat(closed.left()).isEqualByComparingTo("50.000");
        assertThat(closed.credit()).isEqualByComparingTo("8.000");
        assertThat(closed.refundable()).isEqualByComparingTo("5.000");

        FamilyMoney owing = new FamilyMoney(TODAY, List.of(now, old, oldOwed), credit);
        assertThat(owing.balance().paid()).isEqualByComparingTo("80.000");
        assertThat(owing.balance().left()).isEqualByComparingTo("57.000");
        assertThat(owing.dueToday()).isEqualByComparingTo("57.000");
        assertThat(owing.open()).containsExactly(oldOwed, now);
    }

    // ---------------------------------------------------------------------------------- helpers

    private static List<AccountRow> example() {
        List<AccountRow> rows = new ArrayList<>();
        for (int month = 0; month < 10; month++) {
            LocalDate due = month == 0
                    ? LocalDate.of(2026, 9, 15)
                    : LocalDate.of(2026, 9, 5).plusMonths(month);
            if (month == 0) {
                rows.add(row("132", REGISTRATION, due, "150.000"));
                rows.add(row("131", REGISTRATION, due, "150.000"));
            } else {
                rows.add(row("132", CANTEEN, due, "90.000"));
            }
            rows.add(row("132", TUITION, due, "252.000"));
            rows.add(row("131", TUITION, due, "280.000"));
        }
        return rows;
    }

    private static List<String> byDueDateAndChild(Share share, Map<UUID, AccountRow> rows) {
        return share.lines().stream()
                .map(line -> rows.get(line.installmentId()).installment().dueDate() + " "
                        + rows.get(line.installmentId()).matricule() + " " + line.amount())
                .toList();
    }

    private static AccountRow row(String matricule, int fee, LocalDate due, String amount) {
        return row(YEAR, matricule, fee, due, amount);
    }

    private static AccountRow row(SchoolYear year, String matricule, int fee, LocalDate due, String amount) {
        return new AccountRow(
                new OwedInstallment(
                        UUID.randomUUID(),
                        UUID.randomUUID(),
                        year.id(),
                        UUID.randomUUID(),
                        FeeKind.TUITION,
                        fee,
                        "Scolarité",
                        null,
                        "2026-09",
                        due,
                        due,
                        money(amount)),
                matricule,
                year,
                Received.NOTHING);
    }

    private static AccountRow received(AccountRow row, String paid, String byCheque, String byBill) {
        return new AccountRow(
                row.installment(),
                row.matricule(),
                row.year(),
                new Received(money(paid), money(byCheque), money(byBill)));
    }

    private static Source source(boolean cashed, String free) {
        return new Source(
                UUID.randomUUID(), UUID.randomUUID(), Method.CASH, cashed, null, Instant.EPOCH, 1, money(free));
    }

    private static Money cash(String amount) {
        return new Money(true, null, money(amount));
    }

    private static Money cheque(String amount, LocalDate date) {
        return new Money(false, date, money(amount));
    }

    private static String amount(Random random) {
        return BigDecimal.valueOf(random.nextInt(300_000), 3).toPlainString();
    }

    private static BigDecimal money(String amount) {
        return new BigDecimal(amount);
    }
}
