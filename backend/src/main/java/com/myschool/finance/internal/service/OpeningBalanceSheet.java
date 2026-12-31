package com.myschool.finance.internal.service;

import com.myschool.finance.internal.service.OpeningCalculation.Month;
import com.myschool.shared.excel.SheetRow;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.EnumMap;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.TreeMap;
import java.util.regex.Pattern;
import org.dhatim.fastexcel.BorderStyle;
import org.dhatim.fastexcel.Workbook;
import org.dhatim.fastexcel.Worksheet;
import org.jspecify.annotations.Nullable;

/**
 * The Excel file of the opening balances (F-110 AC-23 to AC-31): written and read here, so that the columns cannot
 * differ. Line 1 is the help, line 2 the titles, then one line per student. Personal data of minors: never logged.
 */
final class OpeningBalanceSheet {

    static final int MAX_STUDENTS = 3_000;
    /** With the help and the titles. */
    static final int MAX_ROWS = MAX_STUDENTS + 2;

    /** The titles are near the top, also when the school adds a line above. */
    private static final int TITLES_WITHIN = 10;

    private static final int MAX_UNREADABLE = 50;
    private static final Pattern AMOUNT = Pattern.compile("\\d{1,9}(\\.\\d+)?");
    private static final Pattern SPACES = Pattern.compile("[\\s\\u00A0\\u202F\\u2009]+");
    private static final Pattern DASH = Pattern.compile("[-\\u2010-\\u2015\\u2212]");
    /** A sum made by Excel can be 279.99999999999994. */
    private static final BigDecimal EXCEL_NOISE = new BigDecimal("0.000001");

    private static final String FILLED = "DFE9E4";
    private static final String TO_FILL = "FDF1D6";
    private static final String KNOWN = "F1F5F3";
    private static final String LINE = "C9D1CC";

    // [VERIFY] Arabic by a native speaker
    private static final List<String> MONTHS_FR = List.of(
            "janvier",
            "février",
            "mars",
            "avril",
            "mai",
            "juin",
            "juillet",
            "août",
            "septembre",
            "octobre",
            "novembre",
            "décembre");
    private static final List<String> MONTHS_AR = List.of(
            "جانفي", "فيفري", "مارس", "أفريل", "ماي", "جوان", "جويلية", "أوت", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر");

    /** The columns that are always there; the months are between {@code MONTHLY} and {@code OTHER_OWED}. */
    enum Column {
        MATRICULE("Matricule", "المعرف"),
        NAME("Élève", "التلميذ"),
        SCHOOL_CLASS("Classe", "القسم"),
        MONTHLY("À payer par mois", "المبلغ الشهري"),
        OTHER_OWED("Autre reste dû", "باقٍ آخر للدفع"),
        PAID_AHEAD("Payé d'avance", "مدفوع مسبقا");

        private final String fr;
        private final String ar;

        Column(String fr, String ar) {
            this.fr = fr;
            this.ar = ar;
        }

        String title(boolean arabic) {
            return arabic ? ar : fr;
        }
    }

    /** A student in the file to fill in. */
    record Student(String matricule, String name, @Nullable String className, BigDecimal monthly) {

        @Override
        public String toString() {
            return "Student[redacted]";
        }
    }

    /**
     * A cell with an amount.
     *
     * @param amount null when empty, or not an amount
     * @param unreadable what it holds when it is not an amount
     */
    record Cell(@Nullable BigDecimal amount, @Nullable String unreadable) {

        static final Cell EMPTY = new Cell(null, null);

        boolean filled() {
            return amount != null || unreadable != null;
        }
    }

    /** One line. {@code months}: every month of the file, in order. */
    record Line(
            int number,
            String matricule,
            String name,
            Cell monthly,
            Map<YearMonth, MonthCell> months,
            Cell otherOwed,
            Cell paidAhead) {

        /** AC-29: nothing filled in by the school. Without any month before, it only means "up to date". */
        boolean empty() {
            return !months.isEmpty()
                    && months.values().stream().noneMatch(MonthCell::filled)
                    && !otherOwed.filled()
                    && !paidAhead.filled();
        }

        boolean readable() {
            return monthly.amount() != null
                    && otherOwed.unreadable() == null
                    && paidAhead.unreadable() == null
                    && months.values().stream()
                            .allMatch(month -> month.received().unreadable() == null);
        }

        OpeningCalculation.Result result() {
            return OpeningCalculation.of(
                    monthly.amount(),
                    months.values().stream()
                            .map(month ->
                                    new Month(month.counts(), month.received().amount()))
                            .toList(),
                    otherOwed.amount(),
                    paidAhead.amount());
        }

        @Override
        public String toString() {
            return "Line[" + number + "]";
        }
    }

    /** @param counts false: a dash */
    record MonthCell(boolean counts, Cell received) {

        boolean filled() {
            return !counts || received.filled();
        }
    }

    /** Why a file is refused. */
    enum Refusal {
        /** A column of the model is missing. */
        NOT_THE_FILE,
        /** Made for another first month billed. */
        OTHER_START
    }

    static final class RefusedSheetException extends RuntimeException {

        private final Refusal refusal;

        private RefusedSheetException(Refusal refusal) {
            super(refusal.name());
            this.refusal = refusal;
        }

        Refusal refusal() {
            return refusal;
        }
    }

    private OpeningBalanceSheet() {}

    // ------------------------------------------------------------------------------------- write

    static byte[] write(List<Student> students, List<YearMonth> months, boolean arabic) {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        try (Workbook workbook = new Workbook(out, "MySchool", "1.0")) {
            Worksheet sheet = workbook.newWorksheet(arabic ? "الأرصدة الافتتاحية" : "Soldes d'ouverture");
            if (arabic) {
                sheet.rightToLeft();
            }
            List<String> titles = titles(months, arabic);
            int known = Column.MONTHLY.ordinal() + 1;

            sheet.value(0, 0, help(arabic));
            sheet.range(0, 0, 0, titles.size() - 1).merge();
            sheet.style(0, 0).wrapText(true).verticalAlignment("center").set();
            sheet.rowHeight(0, 62);
            for (int c = 0; c < titles.size(); c++) {
                sheet.value(1, c, titles.get(c));
                sheet.style(1, c)
                        .bold()
                        .wrapText(true)
                        .verticalAlignment("center")
                        .fillColor(c < known ? FILLED : TO_FILL)
                        .borderStyle(BorderStyle.THIN)
                        .borderColor(LINE)
                        .set();
                sheet.width(c, c == Column.NAME.ordinal() ? 30 : 15);
            }
            sheet.rowHeight(1, 34);
            for (int i = 0; i < students.size(); i++) {
                Student student = students.get(i);
                int row = i + 2;
                // text, so that 00214 keeps its zeros
                sheet.value(row, Column.MATRICULE.ordinal(), student.matricule());
                sheet.value(row, Column.NAME.ordinal(), student.name());
                if (student.className() != null) {
                    sheet.value(row, Column.SCHOOL_CLASS.ordinal(), student.className());
                }
                sheet.value(row, Column.MONTHLY.ordinal(), student.monthly());
            }
            if (!students.isEmpty()) {
                int last = students.size() + 1;
                sheet.range(2, 0, last, Column.SCHOOL_CLASS.ordinal())
                        .style()
                        .format("@")
                        .fillColor(KNOWN)
                        .borderStyle(BorderStyle.THIN)
                        .borderColor(LINE)
                        .set();
                sheet.range(2, Column.MONTHLY.ordinal(), last, Column.MONTHLY.ordinal())
                        .style()
                        .format("#,##0.###")
                        .fillColor(KNOWN)
                        .borderStyle(BorderStyle.THIN)
                        .borderColor(LINE)
                        .set();
                sheet.range(2, known, last, titles.size() - 1)
                        .style()
                        .format("#,##0.###")
                        .borderStyle(BorderStyle.THIN)
                        .borderColor(LINE)
                        .set();
            }
            sheet.freezePane(2, 2);
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
        return out.toByteArray();
    }

    private static List<String> titles(List<YearMonth> months, boolean arabic) {
        List<String> titles = new ArrayList<>();
        for (Column column : Column.values()) {
            if (column == Column.OTHER_OWED) {
                months.forEach(month -> titles.add(title(month, arabic)));
            }
            titles.add(column.title(arabic));
        }
        return titles;
    }

    /** With its year: a file made for another start is recognized. */
    private static String title(YearMonth month, boolean arabic) {
        return (arabic
                        ? "المقبوض في " + MONTHS_AR.get(month.getMonthValue() - 1)
                        : "Reçu en " + MONTHS_FR.get(month.getMonthValue() - 1))
                + " " + month.getYear();
    }

    private static String help(boolean arabic) {
        return arabic
                ? "اكتبوا المال المقبوض فعلا في كل شهر. صك لا يزال في الدرج: اتركوا الشهر فارغا. شرطة (-): الشهر لا يخص هذا"
                        + " التلميذ. باقٍ آخر للدفع: الترسيم، معاليم الثلاثيات، السنة الماضية."
                : "Écrivez l'argent vraiment reçu chaque mois. Chèque encore dans le tiroir : laissez vide. Tiret (-) :"
                        + " le mois ne compte pas pour cet élève. Autre reste dû : inscription, frais par trimestre,"
                        + " année passée.";
    }

    // ------------------------------------------------------------------------------------- read

    /**
     * @param rows of the file, empty ones left out
     * @param months those before the first month billed
     */
    static List<Line> read(List<SheetRow> rows, List<YearMonth> months) {
        for (int i = 0; i < Math.min(rows.size(), TITLES_WITHIN); i++) {
            Titles titles = Titles.of(rows.get(i));
            if (titles != null) {
                titles.check(months);
                return rows.subList(i + 1, rows.size()).stream()
                        .map(row -> line(row, titles))
                        .toList();
            }
        }
        throw new RefusedSheetException(Refusal.NOT_THE_FILE);
    }

    /** Where each column is: the school may have moved one. */
    private record Titles(Map<Column, Integer> columns, TreeMap<YearMonth, Integer> months) {

        private static final Map<String, Column> COLUMNS = new HashMap<>();
        private static final Map<String, Integer> MONTHS = new HashMap<>();

        static {
            for (Column column : Column.values()) {
                COLUMNS.put(key(column.fr), column);
                COLUMNS.put(key(column.ar), column);
            }
            for (int m = 1; m <= 12; m++) {
                MONTHS.put(key("Reçu en " + MONTHS_FR.get(m - 1)), m);
                MONTHS.put(key("المقبوض في " + MONTHS_AR.get(m - 1)), m);
            }
        }

        /** Null when it is not the line of the titles. */
        static @Nullable Titles of(SheetRow row) {
            Map<Column, Integer> columns = new EnumMap<>(Column.class);
            TreeMap<YearMonth, Integer> months = new TreeMap<>();
            row.cells().forEach((index, text) -> {
                String key = key(text);
                Column column = COLUMNS.get(key);
                if (column != null) {
                    columns.putIfAbsent(column, index);
                } else {
                    month(key).ifPresent(month -> months.putIfAbsent(month, index));
                }
            });
            return columns.containsKey(Column.MATRICULE) ? new Titles(columns, months) : null;
        }

        private static Optional<YearMonth> month(String key) {
            int space = key.lastIndexOf(' ');
            Integer month = space < 0 ? null : MONTHS.get(key.substring(0, space));
            String year = key.substring(space + 1);
            return month != null && year.matches("\\d{4}")
                    ? Optional.of(YearMonth.of(Integer.parseInt(year), month))
                    : Optional.empty();
        }

        private static String key(String title) {
            return SPACES.matcher(title.strip().replace('’', '\''))
                    .replaceAll(" ")
                    .toLowerCase(Locale.ROOT);
        }

        void check(List<YearMonth> expected) {
            for (Column column : Column.values()) {
                // the class is only there to help the reader
                if (column != Column.SCHOOL_CLASS && !columns.containsKey(column)) {
                    throw new RefusedSheetException(Refusal.NOT_THE_FILE);
                }
            }
            if (!List.copyOf(months.keySet()).equals(expected)) {
                boolean sameStart = !months.isEmpty()
                        && !expected.isEmpty()
                        && months.lastKey().equals(expected.getLast());
                throw new RefusedSheetException(sameStart ? Refusal.NOT_THE_FILE : Refusal.OTHER_START);
            }
        }

        @Nullable
        String cell(SheetRow row, Column column) {
            return row.cell(columns.get(column));
        }
    }

    private static Line line(SheetRow row, Titles titles) {
        Map<YearMonth, MonthCell> months = new TreeMap<>();
        titles.months().forEach((month, column) -> {
            String text = row.cell(column);
            boolean dash = text != null && DASH.matcher(text.strip()).matches();
            months.put(month, new MonthCell(!dash, dash ? Cell.EMPTY : amount(text)));
        });
        String matricule = titles.cell(row, Column.MATRICULE);
        String name = titles.cell(row, Column.NAME);
        return new Line(
                row.number(),
                matricule == null ? "" : matricule.strip(),
                name == null ? "" : name.strip(),
                amount(titles.cell(row, Column.MONTHLY)),
                months,
                amount(titles.cell(row, Column.OTHER_OWED)),
                amount(titles.cell(row, Column.PAID_AHEAD)));
    }

    /** {@code 280}, {@code 280,5}, {@code 1 120.000}; never below zero, 3 decimals at most. */
    static Cell amount(@Nullable String text) {
        if (text == null || text.isBlank()) {
            return Cell.EMPTY;
        }
        String number = SPACES.matcher(text).replaceAll("").replace(',', '.');
        if (AMOUNT.matcher(number).matches()) {
            BigDecimal value = new BigDecimal(number);
            BigDecimal rounded = value.setScale(PlanPrices.MONEY_SCALE, RoundingMode.HALF_UP);
            if (value.subtract(rounded).abs().compareTo(EXCEL_NOISE) < 0) {
                return new Cell(rounded, null);
            }
        }
        String shown = text.strip();
        return new Cell(null, shown.length() <= MAX_UNREADABLE ? shown : shown.substring(0, MAX_UNREADABLE));
    }
}
