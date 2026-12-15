package com.myschool.shared.logging;

/**
 * Message-free copies of exceptions for logging (no PII in logs, CLAUDE.md non-negotiable 6).
 * Exception messages are not under our control: the PostgreSQL driver, for example, puts row values
 * ({@code Failing row contains (... email ...)}) into them. {@link #sanitize} keeps the exception
 * classes and stack frames of the whole cause chain and drops every message.
 */
public final class LogSafe {

    private static final int MAX_CAUSES = 20;

    private static final java.util.regex.Pattern PUBLIC_INVITATION_PATH =
            java.util.regex.Pattern.compile("(/api/v1/invitations/)[^/?#]+");
    private static final java.util.regex.Pattern INVITATION_TOKEN =
            java.util.regex.Pattern.compile("(invitations/)[A-Za-z0-9_-]{43}(?=$|[/?#])");

    private LogSafe() {}

    /**
     * Masks secret invitation tokens in a request path or URL (F-004 design 6.6): the segment after
     * {@code /api/v1/invitations/}, and any 43-char token after {@code invitations/} (frontend links),
     * become {@code :token} (valid in a URI, unlike the {@code {token}} template).
     */
    public static String maskPath(String path) {
        if (path == null) {
            return null;
        }
        String masked = PUBLIC_INVITATION_PATH.matcher(path).replaceAll("$1:token");
        return INVITATION_TOKEN.matcher(masked).replaceAll("$1:token");
    }

    /** A copy of {@code throwable} (and its causes) whose messages are only the original class names. */
    public static Throwable sanitize(Throwable throwable) {
        return sanitize(throwable, 0);
    }

    private static Throwable sanitize(Throwable throwable, int depth) {
        if (throwable == null) {
            return null;
        }
        Throwable cause = throwable.getCause() == null || throwable.getCause() == throwable || depth >= MAX_CAUSES
                ? null
                : sanitize(throwable.getCause(), depth + 1);
        SanitizedException copy = new SanitizedException(throwable.getClass().getName(), cause);
        copy.setStackTrace(throwable.getStackTrace());
        return copy;
    }

    /** Stand-in exception: its message is the original exception class name only. */
    static final class SanitizedException extends RuntimeException {

        SanitizedException(String originalClassName, Throwable cause) {
            super(originalClassName, cause, false, true);
        }

        @Override
        public String toString() {
            return getMessage() + " (message removed)";
        }
    }
}
