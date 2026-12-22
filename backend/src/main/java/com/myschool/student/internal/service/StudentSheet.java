package com.myschool.student.internal.service;

import com.myschool.shared.excel.SheetRow;
import com.myschool.shared.text.PhoneNumbers;
import com.myschool.student.Gender;
import com.myschool.student.internal.domain.ArabicFullName;
import com.myschool.student.internal.domain.NameNormalizer;
import java.util.ArrayList;
import java.util.List;
import java.util.function.Predicate;
import java.util.regex.Pattern;
import org.jspecify.annotations.Nullable;

/**
 * Finds the students in a school's own sheet (F-109 AC-2..AC-6): the header row, the four columns, and the
 * rows that are students among titles, totals and notes. Pure function of the rows; never logs them.
 */
record StudentSheet(List<Row> students, List<SheetRow> ignored, int nameColumn) {

    static final int HEADER_SEARCH_ROWS = 20;
    private static final Pattern NOT_LETTER = Pattern.compile("[^\\p{L}]");
    private static final Pattern PHONE_SEPARATOR = Pattern.compile("[/\\\\,;|\\n\\r]+|\\s[-–]\\s");
    private static final Pattern NUMERIC = Pattern.compile("^[-+]?[0-9.,\\s]+$");
    private static final Pattern DIGIT = Pattern.compile("[0-9]");

    /** A student row. {@code phones}: E.164 when readable, else as typed. */
    record Row(
            int number,
            String originalName,
            ArabicFullName name,
            @Nullable Gender gender,
            List<String> phones,
            @Nullable String address) {}

    /** Null when no header names the full-name column. */
    static @Nullable StudentSheet of(List<SheetRow> rows) {
        for (int i = 0; i < Math.min(rows.size(), HEADER_SEARCH_ROWS); i++) {
            Integer name = column(rows.get(i), StudentSheet::isNameHeader);
            if (name != null) {
                return read(rows, i, name);
            }
        }
        return null;
    }

    private static StudentSheet read(List<SheetRow> rows, int headerIndex, int nameColumn) {
        SheetRow header = rows.get(headerIndex);
        Integer address = column(header, text -> text.contains("عنوان") || text.contains("سكن"));
        Integer gender = column(header, text -> text.contains("جنس"));
        Integer phone = column(header, text -> text.contains("هاتف") || text.contains("جوال"));
        List<Row> students = new ArrayList<>();
        List<SheetRow> ignored = new ArrayList<>();
        for (SheetRow row : rows.subList(headerIndex + 1, rows.size())) {
            String original = row.cell(nameColumn);
            if (original == null) {
                continue; // no name: nothing the user could take back
            }
            ArabicFullName name = ArabicFullName.split(original);
            String home = cell(row, address);
            // a title has only its text; a line of totals has a number where the address should be
            boolean alone = row.cells().size() == 1;
            boolean total = home != null && NUMERIC.matcher(home).matches();
            if (name == null || alone || total) {
                ignored.add(row);
                continue;
            }
            students.add(
                    new Row(row.number(), original, name, gender(cell(row, gender)), phones(cell(row, phone)), home));
        }
        return new StudentSheet(students, ignored, nameColumn);
    }

    private static @Nullable String cell(SheetRow row, @Nullable Integer column) {
        return column == null ? null : row.cell(column);
    }

    private static @Nullable Integer column(SheetRow header, Predicate<String> matches) {
        return header.cells().entrySet().stream()
                .filter(cell -> matches.test(letters(cell.getValue())))
                .map(java.util.Map.Entry::getKey)
                .min(Integer::compare)
                .orElse(null);
    }

    /** {@code الاسم و اللقب} and its variants: first name, then family name, in one column. */
    private static boolean isNameHeader(String letters) {
        int first = letters.indexOf("اسم");
        int last = letters.indexOf("لقب");
        return (first >= 0 && last > first) || letters.contains("اسمالكامل") || letters.contains("اسمالثلاثي");
    }

    private static String letters(String text) {
        return NOT_LETTER.matcher(NameNormalizer.fold(text)).replaceAll("");
    }

    private static @Nullable Gender gender(@Nullable String text) {
        return switch (text == null ? "" : letters(text)) {
            case "ذكر" -> Gender.MALE;
            case "انثي" -> Gender.FEMALE;
            default -> null;
        };
    }

    static List<String> phones(@Nullable String text) {
        if (text == null) {
            return List.of();
        }
        List<String> phones = new ArrayList<>();
        for (String part : PHONE_SEPARATOR.split(text)) {
            String typed = part.strip();
            if (!DIGIT.matcher(typed).find()) {
                continue;
            }
            String phone = PhoneNumbers.normalize(typed).orElse(typed);
            if (!phones.contains(phone)) {
                phones.add(phone);
            }
        }
        return phones;
    }

    @Override
    public String toString() {
        return "StudentSheet[students=" + students.size() + ", ignored=" + ignored.size() + "]";
    }
}
