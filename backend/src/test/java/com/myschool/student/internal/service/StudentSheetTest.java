package com.myschool.student.internal.service;

import static org.assertj.core.api.Assertions.assertThat;

import com.myschool.shared.excel.SheetReader;
import com.myschool.shared.excel.SheetRow;
import com.myschool.student.Gender;
import com.myschool.testsupport.Workbooks;
import java.util.Arrays;
import java.util.List;
import org.junit.jupiter.api.Test;

/** F-109 AC-2, AC-3, AC-6 on a sheet with the traits of a real one. */
class StudentSheetTest {

    private static StudentSheet sheet(List<List<Object>> rows) {
        return StudentSheet.of(SheetReader.read(Workbooks.of(rows), 100));
    }

    @Test
    void of_schoolSheet_studentsAmongTotals() {
        StudentSheet sheet = sheet(List.of(
                Workbooks.HEADER,
                Workbooks.student(" ياسين محمد الزواري", "أريانة", "ذكر", "22456781/29118603"),
                Workbooks.student("لينا سامي الشعري", null, "أنثي", 98220415),
                Workbooks.student("آدم حاتم الماجري", "المرسى", null, null),
                // titles, totals and notes under the list
                Arrays.asList("مجموع الأشهر", 99, null, null, null, null, null, null, null, null, 10),
                List.of("سبتمبر"),
                Arrays.asList("rest a payer", 9),
                List.of("بطاقة عدد 3"),
                List.of("ملاحظات أخرى هامة")));

        assertThat(sheet.students())
                .extracting(StudentSheet.Row::number, StudentSheet.Row::gender, StudentSheet.Row::address)
                .containsExactly(
                        org.assertj.core.groups.Tuple.tuple(2, Gender.MALE, "أريانة"),
                        org.assertj.core.groups.Tuple.tuple(3, Gender.FEMALE, null),
                        org.assertj.core.groups.Tuple.tuple(4, null, "المرسى"));
        assertThat(sheet.students().get(0).phones()).containsExactly("+21622456781", "+21629118603");
        assertThat(sheet.students().get(1).phones()).containsExactly("+21698220415");
        assertThat(sheet.ignored()).extracting(SheetRow::number).containsExactly(5, 6, 7, 8, 9);
    }

    @Test
    void of_headerVariantsLowerInTheSheet() {
        StudentSheet sheet = sheet(List.of(
                List.of("مدرسة الزيتون"),
                Arrays.asList("ع/ر", "الإسم واللّقب", "هاتف الولي"),
                Arrays.asList(1, "ياسين محمد الزواري", "22 456 781")));

        assertThat(sheet.students())
                .singleElement()
                .satisfies(row -> assertThat(row.phones()).containsExactly("+21622456781"));
    }

    @Test
    void of_noNameColumn_null() {
        assertThat(sheet(List.of(List.of("Nom", "Téléphone"), List.of("Zouari", "22 456 781"))))
                .isNull();
    }

    @Test
    void phones_keepsWhatCannotBeRead() {
        assertThat(StudentSheet.phones("22456781/")).containsExactly("+21622456781");
        assertThat(StudentSheet.phones("2245678 / 22456781 / 22456781")).containsExactly("2245678", "+21622456781");
        assertThat(StudentSheet.phones("****")).isEmpty();
        assertThat(StudentSheet.phones(null)).isEmpty();
    }
}
