package com.myschool.finance.internal.service;

import static org.assertj.core.api.Assertions.assertThat;

import com.myschool.finance.internal.domain.AllocationStore.Received;
import com.myschool.finance.internal.domain.AllocationStore.Source;
import com.myschool.finance.internal.domain.FeeKind;
import com.myschool.finance.internal.domain.OwedInstallment;
import com.myschool.finance.internal.domain.PaymentMeans.Method;
import com.myschool.finance.internal.domain.PaymentMeans.Status;
import com.myschool.finance.internal.service.AccountRow.SchoolYear;
import com.myschool.finance.internal.service.MoneyPlanner.Line;
import com.myschool.finance.internal.service.MoneyPlanner.Means;
import com.myschool.finance.internal.service.MoneyPlanner.Plan;
import com.myschool.finance.internal.service.MoneyPlanner.Snapshot;
import com.myschool.finance.internal.service.MoneyPlanner.Taken;
import com.myschool.finance.internal.service.SharingPlanner.Money;
import com.myschool.finance.internal.service.SharingPlanner.Share;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.EnumSet;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import org.jspecify.annotations.Nullable;
import org.junit.jupiter.api.Test;

/** F-105 "How amounts move": which money moves, on a book kept in memory. */
class MoneyPlannerTest {

    private static final LocalDate TODAY = LocalDate.of(2026, 10, 8);
    private static final SchoolYear YEAR = new SchoolYear(UUID.randomUUID(), "2026-2027", false);

    // "Always true" 2, after each step of 1,000 random sequences of the ten actions and of the release of an
    // installment; and preview = action
    @Test
    void randomSequences_sumsAlwaysHold() {
        Set<Action> applied = EnumSet.noneOf(Action.class);
        Set<Action> refused = EnumSet.noneOf(Action.class);
        for (int seed = 0; seed < 1_000; seed++) {
            Random random = new Random(seed);
            Book book = new Book(random);
            for (int step = 0; step < 25; step++) {
                Action action = Action.values()[random.nextInt(Action.values().length)];
                Boolean done = book.act(action);
                if (done != null) {
                    (done ? applied : refused).add(action);
                }
                book.check("seed " + seed + " step " + step + " " + action);
            }
        }
        assertThat(applied).as("every action was tried for real").containsExactly(Action.values());
        assertThat(refused)
                .contains(Action.CLEAR, Action.PUT_BACK, Action.CANCEL, Action.UNDO, Action.REFUND, Action.USE_CREDIT);
    }

    // AC-22: paid another way meanwhile: that part becomes credit
    @Test
    void putBack_paidAnotherWay_restIsCredit() {
        Book book = new Book(List.of("100.000", "50.000"));
        int cheque = book.record(Method.CHEQUE, "150.000");
        book.act(Action.REJECT, cheque);
        book.record(Method.CASH, "120.000");

        Plan plan = book.plan(Action.PUT_BACK, cheque);

        assertThat(plan.gained().values()).containsExactly(money("30.000"));
        assertThat(plan.after().balance().credit()).isEqualByComparingTo("120.000");
        assertThat(plan.after().balance().paid()).isEqualByComparingTo("120.000");
        assertThat(plan.after().balance().covered()).isEqualByComparingTo("30.000");
        // the money of a cheque not cleared is not refundable
        assertThat(plan.after().balance().refundable()).isEqualByComparingTo("0.000");
    }

    // AC-22: from "cleared" no line moves; AC-19
    @Test
    void clearThenPutBack_noLineMoves() {
        Book book = new Book(List.of("100.000"));
        int cheque = book.record(Method.CHEQUE, "130.000");

        Plan clear = book.plan(Action.CLEAR, cheque);
        assertThat(clear.released()).isEmpty();
        assertThat(clear.added()).isEmpty();
        assertThat(clear.after().balance().paid()).isEqualByComparingTo("100.000");
        assertThat(clear.after().balance().refundable()).isEqualByComparingTo("30.000");
        book.act(Action.CLEAR, cheque);
        Plan back = book.plan(Action.PUT_BACK, cheque);
        assertThat(back.released()).isEmpty();
        assertThat(back.added()).isEmpty();
        assertThat(back.after().balance().covered()).isEqualByComparingTo("100.000");
    }

    // AC-30, AC-33: a line keeps its amount: it is released, and a new one holds the rest
    @Test
    void reprice_belowPaid_partOfALine() {
        Book book = new Book(List.of("100.000"));
        book.record(Method.CASH, "40.000");
        book.record(Method.CHEQUE, "60.000");

        Plan plan = book.reprice(book.owed.getFirst(), "70.000");

        assertThat(plan.released()).singleElement().satisfies(line -> {
            assertThat(line.amount()).isEqualByComparingTo("60.000");
            assertThat(plan.added()).singleElement().satisfies(rest -> {
                assertThat(rest.amount()).isEqualByComparingTo("30.000");
                assertThat(rest.id()).isEqualTo(line.id());
            });
        });
        assertThat(plan.after().balance().paid()).isEqualByComparingTo("40.000");
        assertThat(plan.after().balance().covered()).isEqualByComparingTo("30.000");
        assertThat(plan.after().balance().credit()).isEqualByComparingTo("30.000");
    }

    // AC-26: a use undone while its cheque was rejected does not come back with it
    @Test
    void putBack_useUndoneMeanwhile_staysCredit() {
        Book book = new Book(List.of());
        int cash = book.record(Method.CASH, "40.000");
        int cheque = book.record(Method.CHEQUE, "60.000");
        assertThat(cash).isZero();
        book.owe("100.000");
        book.useAll();
        book.act(Action.REJECT, cheque);
        book.undoLast();

        Plan plan = book.plan(Action.PUT_BACK, cheque);

        assertThat(plan.added()).isEmpty();
        assertThat(plan.after().balance().credit()).isEqualByComparingTo("100.000");
    }

    // ------------------------------------------------------------------------------------- a book in memory

    enum Action {
        RECORD,
        USE_CREDIT,
        UNDO,
        CLEAR,
        REJECT,
        RETURN,
        PUT_BACK,
        CANCEL,
        REFUND,
        CANCEL_REFUND,
        /** An installment cancelled, or with another amount (AC-30, AC-33). */
        REPRICE
    }

    private static final class Entry {
        private final UUID id = UUID.randomUUID();
        private int payment;
        private Method method;
        private @Nullable Status status;
        private LocalDate date;
        private BigDecimal amount;
    }

    private static final class Written {
        private Line line;
        private @Nullable String released;
        /** Change that released it. */
        private int change;
    }

    private static final class GivenBack {
        private final UUID id = UUID.randomUUID();
        private List<Taken> taken;
        private boolean cancelled;
    }

    /** What the database holds, and what the service writes from a plan. */
    private static final class Book {

        private final Random random;
        private final List<OwedInstallment> owed = new ArrayList<>();
        private final List<Entry> means = new ArrayList<>();
        private final List<Boolean> cancelled = new ArrayList<>();
        private final List<Written> lines = new ArrayList<>();
        private final List<GivenBack> refunds = new ArrayList<>();
        private final Map<UUID, Boolean> uses = new HashMap<>();
        private final List<UUID> useOrder = new ArrayList<>();
        private final Map<UUID, Integer> lastChange = new HashMap<>();
        private int changes;

        private Book(Random random) {
            this.random = random;
            for (int i = random.nextInt(6); i >= 0; i--) {
                owe(BigDecimal.valueOf(random.nextInt(300_000), 3).toPlainString());
            }
        }

        private Book(List<String> amounts) {
            this.random = new Random(1);
            amounts.forEach(this::owe);
        }

        private void owe(String amount) {
            LocalDate due = LocalDate.of(2026, 9, 5).plusMonths(owed.size());
            owed.add(new OwedInstallment(
                    UUID.randomUUID(),
                    YEAR.id(),
                    YEAR.id(),
                    YEAR.id(),
                    FeeKind.TUITION,
                    1,
                    "x",
                    null,
                    "2026-09",
                    due,
                    due,
                    MoneyPlannerTest.money(amount)));
        }

        // ---------------------------------------------------------------- read, as MoneyReader does

        private BigDecimal live(java.util.function.Predicate<Line> which) {
            return FamilyMoney.sum(
                    lines.stream().filter(item -> item.released == null && which.test(item.line)),
                    item -> item.line.amount());
        }

        private Map<UUID, BigDecimal> refundsOf(Entry entry) {
            Map<UUID, BigDecimal> found = new HashMap<>();
            refunds.stream()
                    .filter(refund -> !refund.cancelled)
                    .forEach(refund -> refund.taken.stream()
                            .filter(taken -> taken.meansId().equals(entry.id))
                            .forEach(taken -> found.put(refund.id, taken.amount())));
            return found;
        }

        private boolean dead(Entry entry) {
            return cancelled.get(entry.payment) || entry.status == Status.REJECTED || entry.status == Status.RETURNED;
        }

        private BigDecimal free(Entry entry) {
            return entry.amount
                    .subtract(live(line -> line.meansId().equals(entry.id)))
                    .subtract(FamilyMoney.sum(refundsOf(entry).values().stream(), amount -> amount));
        }

        private FamilyMoney money() {
            Map<UUID, Entry> byId = means.stream().collect(Collectors.toMap(entry -> entry.id, entry -> entry));
            return new FamilyMoney(
                    TODAY,
                    owed.stream()
                            .map(item -> new AccountRow(
                                    item,
                                    "1",
                                    YEAR,
                                    new Received(
                                            live(line -> on(line, item)
                                                    && byId.get(line.meansId()).status != Status.RECEIVED),
                                            live(line -> on(line, item) && covers(byId, line, Method.CHEQUE)),
                                            live(line ->
                                                    on(line, item) && covers(byId, line, Method.BILL_OF_EXCHANGE)))))
                            .toList(),
                    means.stream()
                            .filter(entry -> !dead(entry))
                            .map(entry -> new Source(
                                    entry.id,
                                    entry.id,
                                    entry.method,
                                    entry.status != Status.RECEIVED,
                                    entry.date,
                                    Instant.EPOCH,
                                    1,
                                    free(entry)))
                            .toList());
        }

        private static boolean on(Line line, OwedInstallment item) {
            return item.id().equals(line.installmentId());
        }

        private static boolean covers(Map<UUID, Entry> byId, Line line, Method method) {
            Entry entry = byId.get(line.meansId());
            return entry.status == Status.RECEIVED && entry.method == method;
        }

        private Snapshot snapshot() {
            FamilyMoney money = money();
            return new Snapshot(money, money.byId());
        }

        private Means means(Entry entry, java.util.function.Predicate<Line> which) {
            return new Means(
                    entry.id,
                    entry.id,
                    entry.method,
                    entry.status,
                    entry.date,
                    Instant.EPOCH,
                    1,
                    entry.amount,
                    refundsOf(entry),
                    lines.stream()
                            .filter(item -> item.released == null
                                    && item.line.meansId().equals(entry.id)
                                    && which.test(item.line))
                            .map(item -> item.line)
                            .toList(),
                    lines.stream()
                            .filter(item -> "STATUS".equals(item.released)
                                    && item.line.meansId().equals(entry.id)
                                    && item.change == lastChange.getOrDefault(entry.id, -1)
                                    && !uses.getOrDefault(item.line.creditUseId(), false))
                            .map(item -> item.line)
                            .toList());
        }

        // ---------------------------------------------------------------- act, as MoneyService does

        /** True = done, false = refused, null = nothing to act on. */
        private @Nullable Boolean act(Action action) {
            return switch (action) {
                case RECORD -> {
                    record(Method.values()[random.nextInt(4)], amount(250_000));
                    yield true;
                }
                case USE_CREDIT -> {
                    BigDecimal credit = money().balance().credit();
                    if (credit.signum() == 0 || money().open().isEmpty()) {
                        yield null;
                    }
                    yield use(new BigDecimal(amount(credit.unscaledValue().intValue() + 20_000)));
                }
                case UNDO -> {
                    if (useOrder.isEmpty()) {
                        yield null;
                    }
                    yield undo(useOrder.get(random.nextInt(useOrder.size())));
                }
                case REFUND -> refund(amount(100_000));
                case CANCEL_REFUND -> {
                    List<GivenBack> active =
                            refunds.stream().filter(refund -> !refund.cancelled).toList();
                    if (active.isEmpty()) {
                        yield null;
                    }
                    GivenBack refund = active.get(random.nextInt(active.size()));
                    Plan plan = MoneyPlanner.cancelRefund(snapshot(), refund.taken);
                    refund.cancelled = true;
                    yield same(plan);
                }
                case REPRICE -> {
                    if (owed.isEmpty()) {
                        yield null;
                    }
                    OwedInstallment item = owed.get(random.nextInt(owed.size()));
                    reprice(item, random.nextInt(4) == 0 ? null : amount(300_000));
                    yield true;
                }
                default -> means.isEmpty() ? null : act(action, random.nextInt(means.size()));
            };
        }

        private Plan plan(Action action, int index) {
            Entry entry = means.get(index);
            Means item = means(entry, line -> true);
            return switch (action) {
                case CLEAR -> MoneyPlanner.clear(snapshot(), item);
                case REJECT, RETURN -> MoneyPlanner.stop(snapshot(), item);
                case PUT_BACK -> MoneyPlanner.putBack(snapshot(), item);
                case CANCEL ->
                    MoneyPlanner.cancel(
                            snapshot(),
                            means.stream()
                                    .filter(other -> other.payment == entry.payment)
                                    .map(other -> means(other, line -> true))
                                    .toList());
                default -> throw new IllegalArgumentException(action.name());
            };
        }

        private @Nullable Boolean act(Action action, int index) {
            Entry entry = means.get(index);
            if (cancelled.get(entry.payment)) {
                return null;
            }
            Plan plan = plan(action, index);
            if (plan.refusal() != null) {
                return false;
            }
            changes++;
            write(plan, action == Action.CANCEL ? "CANCEL" : "STATUS", null);
            switch (action) {
                case CLEAR -> entry.status = Status.CLEARED;
                case REJECT -> entry.status = Status.REJECTED;
                case RETURN -> entry.status = Status.RETURNED;
                case PUT_BACK -> entry.status = Status.RECEIVED;
                default -> cancelled.set(entry.payment, true);
            }
            if (action != Action.CANCEL) {
                lastChange.put(entry.id, changes);
            }
            return same(plan);
        }

        private Plan reprice(OwedInstallment item, @Nullable String text) {
            BigDecimal amount = text == null ? null : MoneyPlannerTest.money(text);
            Map<UUID, @Nullable BigDecimal> amounts = new HashMap<>();
            amounts.put(item.id(), amount);
            Plan plan = MoneyPlanner.reprice(
                    snapshot(),
                    means.stream()
                            .filter(entry -> !dead(entry))
                            .map(entry -> means(entry, line -> on(line, item)))
                            .toList(),
                    amounts,
                    List.of());
            write(plan, "INSTALLMENT", null);
            if (amount == null) {
                owed.remove(item);
            } else {
                owed.set(owed.indexOf(item), item.withAmount(amount));
            }
            same(plan);
            return plan;
        }

        /** One payment of one means that accepts the proposal; its index. */
        private int record(Method method, String text) {
            BigDecimal amount = MoneyPlannerTest.money(text);
            Entry entry = new Entry();
            entry.payment = cancelled.size();
            entry.method = method;
            entry.status = method.hasStatus() ? Status.RECEIVED : null;
            entry.date = TODAY.plusDays(random.nextInt(90));
            entry.amount = amount;
            Share share = SharingPlanner.split(
                            List.of(new Money(!method.hasStatus(), entry.date, amount)),
                            SharingPlanner.propose(money().open(), amount))
                    .getFirst();
            means.add(entry);
            cancelled.add(false);
            share.lines().forEach(line -> add(new Line(null, entry.id, line.installmentId(), line.amount(), null)));
            return means.size() - 1;
        }

        private boolean use(BigDecimal amount) {
            Plan plan = MoneyPlanner.useCredit(snapshot(), SharingPlanner.propose(money().open(), amount));
            if (plan.refusal() != null) {
                return false;
            }
            UUID use = UUID.randomUUID();
            uses.put(use, false);
            useOrder.add(use);
            write(plan, "", use);
            return same(plan);
        }

        private void useAll() {
            assertThat(use(money().balance().credit())).isTrue();
        }

        private boolean undo(UUID use) {
            Plan plan = MoneyPlanner.undoUse(
                    snapshot(),
                    means.stream()
                            .filter(entry -> !dead(entry))
                            .map(entry -> means(entry, line -> use.equals(line.creditUseId())))
                            .toList());
            if (plan.refusal() != null) {
                return false;
            }
            uses.put(use, true);
            write(plan, "UNDO", null);
            return same(plan);
        }

        private void undoLast() {
            assertThat(undo(useOrder.getLast())).isTrue();
        }

        private boolean refund(String amount) {
            Plan plan = MoneyPlanner.refund(snapshot(), MoneyPlannerTest.money(amount));
            if (plan.refusal() != null) {
                return false;
            }
            GivenBack refund = new GivenBack();
            refund.taken = plan.taken();
            assertThat(FamilyMoney.sum(refund.taken.stream(), Taken::amount)).isEqualByComparingTo(amount);
            refunds.add(refund);
            return same(plan);
        }

        private void write(Plan plan, String reason, @Nullable UUID use) {
            Set<UUID> released = plan.released().stream().map(Line::id).collect(Collectors.toSet());
            lines.stream().filter(item -> released.contains(item.line.id())).forEach(item -> {
                assertThat(item.released).isNull();
                item.released = reason;
                item.change = changes;
            });
            plan.added()
                    .forEach(line -> add(new Line(
                            null,
                            line.meansId(),
                            line.installmentId(),
                            line.amount(),
                            use == null ? line.creditUseId() : use)));
        }

        private void add(Line line) {
            Written written = new Written();
            written.line = new Line(
                    UUID.randomUUID(), line.meansId(), line.installmentId(), line.amount(), line.creditUseId());
            lines.add(written);
        }

        /** What the plan announced is what the book says once written. */
        private boolean same(Plan plan) {
            assertThat(plan.after().balance()).isEqualTo(money().balance());
            plan.rows()
                    .forEach((id, row) -> assertThat(row.received())
                            .isEqualTo(money().byId().get(id).received()));
            return true;
        }

        private void check(String when) {
            for (AccountRow row : money().rows()) {
                assertThat(row.left()).as(when).isNotNegative();
                assertThat(row.paid().add(row.covered()).add(row.left()))
                        .as(when)
                        .isEqualByComparingTo(row.amount());
            }
            for (Entry entry : means) {
                if (dead(entry)) {
                    assertThat(live(line -> line.meansId().equals(entry.id)))
                            .as(when)
                            .isEqualByComparingTo("0");
                    assertThat(refundsOf(entry)).as(when).isEmpty();
                } else {
                    // each live means = what it pays + its credit + what was refunded from it
                    assertThat(free(entry)).as(when).isNotNegative();
                }
            }
            var balance = money().balance();
            assertThat(balance.refundable()).as(when).isLessThanOrEqualTo(balance.credit());
        }

        private String amount(int upTo) {
            return BigDecimal.valueOf(1 + random.nextInt(upTo), 3).toPlainString();
        }
    }

    private static BigDecimal money(String amount) {
        return new BigDecimal(amount);
    }
}
