package com.myschool.finance.internal.service;

import static org.assertj.core.api.Assertions.assertThat;

import com.myschool.finance.internal.domain.AllocationStore.Received;
import com.myschool.finance.internal.domain.FeeKind;
import com.myschool.finance.internal.domain.OwedInstallment;
import com.myschool.finance.internal.service.AccountRow.Label;
import com.myschool.testsupport.Json;
import java.math.BigDecimal;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import java.util.stream.Stream;
import java.util.stream.StreamSupport;
import org.junit.jupiter.api.DynamicTest;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestFactory;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

/** F-106 AC-46: the state of a box is the rule of F-105 AC-16 on the sums of the month. */
class MonthSumsTest {

    private static final LocalDate TODAY = LocalDate.of(2026, 10, 5);
    private static final LocalDate YESTERDAY = TODAY.minusDays(1);

    // the same table as the frontend (docs/testing/fee-months.json)
    @TestFactory
    Stream<DynamicTest> monthOf_sharedTable() throws Exception {
        var cases = Json.MAPPER
                .readTree(Files.readString(Path.of("../docs/testing/fee-months.json")))
                .get("cases");
        assertThat(cases).isNotEmpty();
        return StreamSupport.stream(cases.spliterator(), false)
                .map(item -> DynamicTest.dynamicTest(
                        item.get("name").asString(),
                        () -> assertThat(MonthSums.monthOf(
                                        item.get("periodKey").asString(),
                                        LocalDate.parse(item.get("dueDate").asString())))
                                .isEqualTo(item.get("month").asString())));
    }

    // one installment: exactly the label of its own page
    @ParameterizedTest
    @CsvSource({
        "0, 0, 0, 0",
        "280, 0, 0, 0",
        "280, 280, 0, 0",
        "280, 100, 0, 0",
        "280, 0, 280, 0",
        "280, 0, 0, 280",
        "280, 80, 100, 100",
        "280, 0, 100, 0",
        "280, 279.999, 0, 0"
    })
    void of_oneInstallment_sameAsItsOwnLabel(String amount, String paid, String byCheque, String byBill) {
        for (LocalDate due : List.of(YESTERDAY, TODAY, TODAY.plusDays(1))) {
            AccountRow row = row(amount, paid, byCheque, byBill, due);
            MonthSums sums = MonthSums.of(List.of(row), TODAY);
            assertThat(sums.label()).as(due.toString()).isEqualTo(row.label(TODAY));
            assertThat(sums.left()).isEqualByComparingTo(row.left());
        }
    }

    // late as soon as one late installment has something left
    @Test
    void of_severalInstallments() {
        AccountRow paidLate = row("280", "280", "0", "0", YESTERDAY);
        AccountRow openLate = row("90", "0", "0", "0", YESTERDAY);
        AccountRow later = row("150", "0", "0", "0", TODAY.plusDays(10));
        AccountRow covered = row("100", "0", "100", "0", YESTERDAY);
        AccountRow bill = row("100", "0", "0", "100", YESTERDAY);

        assertThat(MonthSums.of(List.of(paidLate, openLate, later), TODAY).label())
                .isEqualTo(Label.LATE);
        // the late one is paid, the other is not due yet
        assertThat(MonthSums.of(List.of(paidLate, later), TODAY).label()).isEqualTo(Label.PARTIAL);
        assertThat(MonthSums.of(List.of(paidLate, covered), TODAY).label()).isEqualTo(Label.COVERED_BY_CHEQUE);
        assertThat(MonthSums.of(List.of(covered, bill), TODAY).label()).isEqualTo(Label.COVERED_BY_BOTH);
        assertThat(MonthSums.of(List.of(later), TODAY).label()).isEqualTo(Label.UPCOMING);
        MonthSums none = MonthSums.of(List.of(), TODAY);
        assertThat(none.label()).isNull();
        assertThat(none.total()).isEqualByComparingTo("0");
    }

    private static AccountRow row(String amount, String paid, String byCheque, String byBill, LocalDate due) {
        UUID id = UUID.randomUUID();
        return new AccountRow(
                new OwedInstallment(id, id, id, id, FeeKind.TUITION, 1, "x", null, "2026-10", due, due, money(amount)),
                "1",
                new AccountRow.SchoolYear(id, "2026-2027", false),
                new Received(money(paid), money(byCheque), money(byBill)));
    }

    private static BigDecimal money(String value) {
        return new BigDecimal(value).setScale(3);
    }
}
