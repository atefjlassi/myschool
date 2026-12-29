package com.myschool.shared.excel;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatExceptionOfType;

import com.myschool.shared.excel.UnreadableSheetException.Reason;
import com.myschool.testsupport.Workbooks;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;
import org.junit.jupiter.api.Test;

/** ADR-0016: values of an untrusted file, within limits. */
class SheetReaderTest {

    @Test
    void read_valuesByColumn_emptyRowsLeftOut() {
        List<SheetRow> rows = SheetReader.read(
                Workbooks.of(List.of("أ", "ب"), Arrays.asList(null, " "), Arrays.asList(null, 22456781, "x")), 10);

        assertThat(rows).hasSize(2);
        assertThat(rows.get(1).number()).isEqualTo(3);
        assertThat(rows.get(1).cell(0)).isNull();
        assertThat(rows.get(1).cell(1)).isEqualTo("22456781");
    }

    // IMP-008: a date is a number whose format says so
    @Test
    void read_dateCell_isoText_otherNumbersUnchanged() {
        List<SheetRow> rows =
                SheetReader.read(Workbooks.of(List.of(LocalDate.of(2018, 9, 5), 43348, 22456781, 12.5)), 10);

        assertThat(rows.getFirst().cells().values()).containsExactly("2018-09-05", "43348", "22456781", "12.5");
    }

    @Test
    void read_tooManyRows_refused() {
        List<List<Object>> rows = new ArrayList<>();
        for (int i = 0; i < 4; i++) {
            rows.add(List.of("x"));
        }

        assertThat(SheetReader.read(Workbooks.of(rows), 4)).hasSize(4);
        assertReason(Workbooks.of(rows), 3, Reason.TOO_MANY_ROWS);
    }

    @Test
    void read_notAWorkbook_refused() throws IOException {
        assertReason("nom;prenom".getBytes(StandardCharsets.UTF_8), 10, Reason.NOT_XLSX);
        assertReason(new byte[0], 10, Reason.NOT_XLSX);
        assertReason(zip("readme.txt", 10), 10, Reason.NOT_XLSX);
        byte[] cut = Workbooks.of(List.of("x"));
        assertReason(Arrays.copyOf(cut, cut.length / 2), 10, Reason.NOT_XLSX);
    }

    @Test
    void read_tooLarge_refused() throws IOException {
        assertReason(new byte[SheetReader.MAX_FILE_BYTES + 1], 10, Reason.TOO_LARGE);
        // a small zip that unzips to more than the limit
        byte[] bomb = zip("xl/worksheets/sheet1.xml", SheetReader.MAX_UNZIPPED_BYTES + 1);
        assertThat(bomb.length).isLessThan(SheetReader.MAX_FILE_BYTES);
        assertReason(bomb, 10, Reason.TOO_LARGE);
    }

    private static void assertReason(byte[] file, int maxRows, Reason reason) {
        assertThatExceptionOfType(UnreadableSheetException.class)
                .isThrownBy(() -> SheetReader.read(file, maxRows))
                .satisfies(e -> assertThat(e.reason()).isEqualTo(reason));
    }

    private static byte[] zip(String name, long zeros) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        try (ZipOutputStream zip = new ZipOutputStream(out)) {
            zip.putNextEntry(new ZipEntry(name));
            byte[] block = new byte[64 * 1024];
            for (long left = zeros; left > 0; left -= block.length) {
                zip.write(block, 0, (int) Math.min(block.length, left));
            }
            zip.closeEntry();
        }
        return out.toByteArray();
    }
}
