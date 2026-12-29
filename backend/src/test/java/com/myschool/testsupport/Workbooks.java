package com.myschool.testsupport;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.time.LocalDate;
import java.util.List;
import org.dhatim.fastexcel.Workbook;
import org.dhatim.fastexcel.Worksheet;

/** Generated {@code .xlsx} files for the import (F-109): the traits of a real school sheet, invented people. */
public final class Workbooks {

    /** The headers of a school's own sheet, months included. */
    public static final List<Object> HEADER = java.util.Arrays.asList(
            "الاسم و اللقب",
            "العنوان",
            "*",
            null,
            null,
            null,
            null,
            "الجنس",
            "رقم الهاتف",
            "القسم",
            "التسجيل",
            "سبتمبر");

    private Workbooks() {}

    /** One visible sheet; null = empty cell, numbers and dates stay what they are. */
    @SafeVarargs
    public static byte[] of(List<Object>... rows) {
        return of(List.of(rows));
    }

    public static byte[] of(List<List<Object>> rows) {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        try (Workbook workbook = new Workbook(out, "MySchoolTests", "1.0")) {
            Worksheet sheet = workbook.newWorksheet("ورقة1");
            for (int r = 0; r < rows.size(); r++) {
                List<Object> row = rows.get(r);
                for (int c = 0; c < row.size(); c++) {
                    switch (row.get(c)) {
                        case null -> {}
                        case Number number -> sheet.value(r, c, number);
                        case LocalDate date -> {
                            sheet.value(r, c, date);
                            sheet.style(r, c).format("dd/mm/yyyy").set();
                        }
                        case Object text -> sheet.value(r, c, text.toString());
                    }
                }
            }
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
        return out.toByteArray();
    }

    /** A student line of {@link #HEADER}: the fee makes it more than a title. */
    public static List<Object> student(String name, String address, String gender, Object phone) {
        return java.util.Arrays.asList(name, address, null, null, null, null, null, gender, phone, null, 50, 80);
    }
}
