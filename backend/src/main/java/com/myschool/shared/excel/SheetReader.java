package com.myschool.shared.excel;

import com.myschool.shared.excel.UnreadableSheetException.Reason;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;
import java.util.stream.Stream;
import org.apache.commons.compress.archivers.zip.ZipArchiveEntry;
import org.apache.commons.compress.archivers.zip.ZipFile;
import org.apache.commons.compress.utils.SeekableInMemoryByteChannel;
import org.dhatim.fastexcel.reader.Cell;
import org.dhatim.fastexcel.reader.CellType;
import org.dhatim.fastexcel.reader.ReadableWorkbook;
import org.dhatim.fastexcel.reader.ReadingOptions;
import org.dhatim.fastexcel.reader.Row;
import org.dhatim.fastexcel.reader.Sheet;
import org.dhatim.fastexcel.reader.SheetVisibility;
import org.jspecify.annotations.Nullable;

/**
 * Non-empty rows of the first visible sheet of an {@code .xlsx} file (ADR-0016). The file comes from a
 * user: its unzipped size is measured before the library opens it, rows and columns are limited while
 * reading, and only stored values are read (no formula, link or macro). A number shown as a date is given as
 * {@code 2018-09-05}. Nothing is logged.
 */
public final class SheetReader {

    public static final int MAX_FILE_BYTES = 5 * 1024 * 1024;
    static final long MAX_UNZIPPED_BYTES = 50L * 1024 * 1024;
    static final int MAX_ZIP_ENTRIES = 1_000;
    static final int MAX_COLUMNS = 100;

    /** What {@link #readWithErrors} gives for an error of Excel. */
    public static final String ERROR = "#ERR";

    /** What a number format holds besides its codes: {@code "text"}, {@code [colour]}, {@code \-}. */
    private static final Pattern FORMAT_TEXT = Pattern.compile("\"[^\"]*\"|\\[[^\\]]*]|\\\\.");

    private static final Pattern DAY_OR_YEAR = Pattern.compile("[dy]", Pattern.CASE_INSENSITIVE);

    private SheetReader() {}

    /** A cell with an error of Excel ({@code #REF!}) is empty. */
    public static List<SheetRow> read(byte[] file, int maxRows) {
        return read(file, maxRows, false);
    }

    /** A cell with an error of Excel is given as {@link #ERROR}: for amounts, where empty would mean something else. */
    public static List<SheetRow> readWithErrors(byte[] file, int maxRows) {
        return read(file, maxRows, true);
    }

    private static List<SheetRow> read(byte[] file, int maxRows, boolean errors) {
        if (file.length > MAX_FILE_BYTES) {
            throw new UnreadableSheetException(Reason.TOO_LARGE);
        }
        if (file.length < 4 || !ReadableWorkbook.isOOXMLZipHeader(file)) {
            throw new UnreadableSheetException(Reason.NOT_XLSX);
        }
        checkUnzippedSize(file);
        try (ReadableWorkbook workbook =
                new ReadableWorkbook(new ByteArrayInputStream(file), new ReadingOptions(true, false))) {
            Sheet sheet = workbook.getSheets()
                    .filter(candidate -> candidate.getVisibility() == SheetVisibility.VISIBLE)
                    .findFirst()
                    .orElseThrow(() -> new UnreadableSheetException(Reason.NOT_XLSX));
            List<SheetRow> rows = new ArrayList<>();
            try (Stream<Row> stream = sheet.openStream()) {
                for (Row row : (Iterable<Row>) stream::iterator) {
                    Map<Integer, String> cells = cells(row, errors);
                    if (cells.isEmpty()) {
                        continue;
                    }
                    if (rows.size() == maxRows) {
                        throw new UnreadableSheetException(Reason.TOO_MANY_ROWS);
                    }
                    rows.add(new SheetRow(row.getRowNum(), cells));
                }
            }
            return rows;
        } catch (UnreadableSheetException e) {
            throw e;
        } catch (IOException | RuntimeException e) {
            // a zip that is not a workbook, or a damaged one: the cause may quote the content
            throw new UnreadableSheetException(Reason.NOT_XLSX);
        }
    }

    private static Map<Integer, String> cells(Row row, boolean errors) {
        Map<Integer, String> cells = new LinkedHashMap<>();
        for (Cell cell : row) {
            if (cell == null || cell.getColumnIndex() >= MAX_COLUMNS) {
                continue;
            }
            String text = errors && isError(cell) ? ERROR : text(cell);
            if (text != null && !text.isBlank()) {
                cells.put(cell.getColumnIndex(), text.strip());
            }
        }
        return cells;
    }

    private static boolean isError(Cell cell) {
        String raw = cell.getType() == CellType.FORMULA ? cell.getRawValue() : null;
        return cell.getType() == CellType.ERROR || raw != null && raw.startsWith("#");
    }

    private static @Nullable String text(Cell cell) {
        if (cell.getType() == CellType.EMPTY || cell.getType() == CellType.ERROR) {
            return null;
        }
        if (cell.getType() == CellType.NUMBER) {
            LocalDateTime date = isDate(cell) ? cell.asDate() : null;
            if (date != null) {
                return date.toLocalDate().toString();
            }
            // "2.2456781E7" is the phone 22456781
            BigDecimal number = cell.asNumber();
            return number == null ? null : number.stripTrailingZeros().toPlainString();
        }
        return cell.getType() == CellType.STRING ? cell.asString() : cell.getRawValue();
    }

    /** Excel keeps a date as a number of days: only its format says so. */
    private static boolean isDate(Cell cell) {
        String format = cell.getDataFormatString();
        return format != null
                && DAY_OR_YEAR
                        .matcher(FORMAT_TEXT.matcher(format).replaceAll(""))
                        .find();
    }

    /**
     * Counts the real unzipped bytes: the sizes written in the file cannot be trusted. Same zip reader as the
     * library, so that both see the same entries.
     */
    private static void checkUnzippedSize(byte[] file) {
        byte[] buffer = new byte[8192];
        long total = 0;
        int entries = 0;
        try (ZipFile zip = ZipFile.builder()
                .setSeekableByteChannel(new SeekableInMemoryByteChannel(file))
                .get()) {
            for (ZipArchiveEntry entry : Collections.list(zip.getEntries())) {
                if (++entries > MAX_ZIP_ENTRIES) {
                    throw new UnreadableSheetException(Reason.TOO_LARGE);
                }
                try (InputStream content = zip.getInputStream(entry)) {
                    for (int read = content.read(buffer); read > 0; read = content.read(buffer)) {
                        total += read;
                        if (total > MAX_UNZIPPED_BYTES) {
                            throw new UnreadableSheetException(Reason.TOO_LARGE);
                        }
                    }
                }
            }
        } catch (UnreadableSheetException e) {
            throw e;
        } catch (IOException | RuntimeException e) {
            throw new UnreadableSheetException(Reason.NOT_XLSX);
        }
    }
}
