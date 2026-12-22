package com.myschool.shared.excel;

import java.util.Map;
import org.jspecify.annotations.Nullable;

/** A non-empty row: its number in the sheet (from 1) and its non-blank cells by column index (from 0). */
public record SheetRow(int number, Map<Integer, String> cells) {

    public @Nullable String cell(int column) {
        return cells.get(column);
    }
}
