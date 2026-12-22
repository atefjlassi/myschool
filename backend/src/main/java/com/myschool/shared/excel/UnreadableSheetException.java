package com.myschool.shared.excel;

/** The file cannot be read; never carries its content. */
public class UnreadableSheetException extends RuntimeException {

    public enum Reason {
        NOT_XLSX,
        TOO_LARGE,
        TOO_MANY_ROWS
    }

    private final Reason reason;

    public UnreadableSheetException(Reason reason) {
        super(reason.name());
        this.reason = reason;
    }

    public Reason reason() {
        return reason;
    }
}
