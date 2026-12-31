package com.myschool.finance.internal.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatExceptionOfType;

import com.myschool.finance.internal.domain.OpeningBalances.Kind;
import com.myschool.finance.internal.service.OpeningBalanceSheet.Cell;
import com.myschool.finance.internal.service.OpeningBalanceSheet.Line;
import com.myschool.finance.internal.service.OpeningBalanceSheet.Refusal;
import com.myschool.finance.internal.service.OpeningBalanceSheet.RefusedSheetException;
import com.myschool.finance.internal.service.OpeningBalanceSheet.Student;
import com.myschool.shared.excel.SheetReader;
import com.myschool.shared.excel.SheetRow;
import java.math.BigDecimal;
import java.time.YearMonth;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;

/** F-110 AC-23, AC-25, AC-28, AC-29, AC-31: what is written is what is read. Invented people. */
class OpeningBalanceSheetTest {

    private static final List<YearMonth> MONTHS =
            List.of(YearMonth.of(2026, 9), YearMonth.of(2026, 10), YearMonth.of(2026, 11), YearMonth.of(2026, 12));

    @ParameterizedTest
    @ValueSource(booleans = {false, true})
    void write_thenRead_sameColumnsInBothLanguages(boolean arabic) {
        byte[] file = OpeningBalanceSheet.write(
                List.of(
                        new Student("00214", "Ayari Yasmine", "7B1", new BigDecimal("280.000")),
                        new Student("A-7", "=1+1", null, new BigDecimal("93.335"))),
                MONTHS,
                arabic);

        List<SheetRow> rows = rows(file);
        assertThat(rows.get(1).cells().values())
                .hasSize(10)
                .contains(arabic ? "المقبوض في سبتمبر 2026" : "Reçu en septembre 2026");
        List<Line> lines = OpeningBalanceSheet.read(rows, MONTHS);
        assertThat(lines).hasSize(2);
        assertThat(lines.getFirst().number()).isEqualTo(3);
        assertThat(lines.getFirst().matricule()).isEqualTo("00214");
        assertThat(lines.getFirst().name()).isEqualTo("Ayari Yasmine");
        assertThat(lines.getFirst().monthly().amount()).isEqualTo(new BigDecimal("280.000"));
        assertThat(lines.getFirst().months().keySet()).containsExactlyElementsOf(MONTHS);
        // nothing filled in yet
        assertThat(lines).allSatisfy(line -> assertThat(line.empty()).isTrue());
        // a name is never a formula
        assertThat(lines.get(1).name()).isEqualTo("=1+1");
        assertThat(lines.get(1).monthly().amount()).isEqualTo(new BigDecimal("93.335"));
    }

    @Test
    void read_filledLine_isCalculated() {
        Map<Integer, String> cells = new HashMap<>(Map.of(0, "00214", 1, "Ayari Yasmine", 3, "280"));
        cells.putAll(Map.of(4, "-", 5, "280", 6, "0", 7, "0"));

        Line line = OpeningBalanceSheet.read(List.of(titles(), new SheetRow(3, cells)), MONTHS)
                .getFirst();

        assertThat(line.empty()).isFalse();
        assertThat(line.readable()).isTrue();
        assertThat(line.result().kind()).isEqualTo(Kind.OWED);
        assertThat(line.result().amount()).isEqualTo(new BigDecimal("560.000"));
    }

    // AC-29: a dash, a zero or a word is an answer; nothing at all is not
    @ParameterizedTest
    @CsvSource({"-, false", "0, false", "abc, false", "'  ', true"})
    void empty_onlyWhenNothingIsWritten(String september, boolean empty) {
        Line line = OpeningBalanceSheet.read(
                        List.of(titles(), new SheetRow(3, Map.of(0, "1", 1, "x", 3, "280", 4, september))), MONTHS)
                .getFirst();

        assertThat(line.empty()).isEqualTo(empty);
    }

    // AC-31: a start in September has no month before; an empty line is a family up to date
    @Test
    void empty_withoutAnyMonthBefore_isUpToDate() {
        byte[] file = OpeningBalanceSheet.write(
                List.of(new Student("1", "x", null, new BigDecimal("280.000"))), List.of(), false);

        Line line = OpeningBalanceSheet.read(rows(file), List.of()).getFirst();

        assertThat(line.empty()).isFalse();
        assertThat(line.result().kind()).isNull();
    }

    @ParameterizedTest
    @CsvSource(
            delimiter = '|',
            value = {
                "280 | 280.000",
                "280,5 | 280.500",
                "1 120.250 | 1120.250",
                "'1\u00a0120,250' | 1120.250",
                "0 | 0.000",
                "279.99999999999994 | 280.000",
                "0.30000000000000004 | 0.300",
            })
    void amount_readable(String text, BigDecimal expected) {
        assertThat(OpeningBalanceSheet.amount(text)).isEqualTo(new Cell(expected, null));
    }

    @ParameterizedTest
    @ValueSource(strings = {"28O", "-5", "280 DT", "1.120,000", "1.2345", "2026-09-05", "#ERR", "1234567890", "="})
    void amount_unreadable_keepsTheText(String text) {
        assertThat(OpeningBalanceSheet.amount(text)).isEqualTo(new Cell(null, text));
    }

    @Test
    void amount_veryLongText_isCut() {
        assertThat(OpeningBalanceSheet.amount("x".repeat(500)).unreadable()).hasSize(50);
    }

    @Test
    void read_otherFiles_refused() {
        byte[] february = OpeningBalanceSheet.write(
                List.of(),
                List.of(MONTHS.get(0), MONTHS.get(1), MONTHS.get(2), MONTHS.get(3), YearMonth.of(2027, 1)),
                false);
        assertRefused(rows(february), Refusal.OTHER_START);
        assertRefused(rows(OpeningBalanceSheet.write(List.of(), List.of(), true)), Refusal.OTHER_START);
        // the same months of another year
        assertRefused(
                rows(OpeningBalanceSheet.write(
                        List.of(),
                        MONTHS.stream().map(month -> month.minusYears(1)).toList(),
                        false)),
                Refusal.OTHER_START);
        // a column was deleted
        Map<Integer, String> cut = new HashMap<>(titles().cells());
        cut.remove(5);
        assertRefused(List.of(new SheetRow(2, cut)), Refusal.NOT_THE_FILE);
        cut = new HashMap<>(titles().cells());
        cut.remove(8);
        assertRefused(List.of(new SheetRow(2, cut)), Refusal.NOT_THE_FILE);
        assertRefused(List.of(new SheetRow(1, Map.of(0, "Nom", 1, "Septembre"))), Refusal.NOT_THE_FILE);
        assertRefused(List.of(), Refusal.NOT_THE_FILE);
    }

    private static void assertRefused(List<SheetRow> rows, Refusal refusal) {
        assertThatExceptionOfType(RefusedSheetException.class)
                .isThrownBy(() -> OpeningBalanceSheet.read(rows, MONTHS))
                .satisfies(e -> assertThat(e.refusal()).isEqualTo(refusal));
    }

    private static List<SheetRow> rows(byte[] file) {
        return SheetReader.readWithErrors(file, OpeningBalanceSheet.MAX_ROWS);
    }

    private static SheetRow titles() {
        return rows(OpeningBalanceSheet.write(List.of(), MONTHS, false)).get(1);
    }
}
