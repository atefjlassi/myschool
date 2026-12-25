package com.myschool.shared.pdf;

import java.util.ArrayList;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.jspecify.annotations.Nullable;

/**
 * A line of text ready for a template, cut into runs (ADR-0018, "Result of the spike"). In an Arabic document every run
 * of Latin letters and digits must be an isolated left-to-right piece, with no-break spaces around its numbers;
 * otherwise {@code 2 222,000} and {@code 2026-2027} come out in the wrong order.
 */
public record PdfText(List<Run> runs) {

    /** @param ltr to wrap in {@code fo:bidi-override direction="ltr"} */
    public record Run(String text, boolean ltr) {}

    private static final char NBSP = '\u00a0';
    /** Zero width space: a word may be cut there. */
    private static final char CUT = '\u200b';

    /** Right-to-left mark, invisible. */
    private static final char RLM = '\u200f';
    /** Anything that has a direction of its own; without it, two Latin runs would be read as one. */
    private static final Pattern DIRECTION = Pattern.compile("\\p{IsArabic}");

    private static final int LONGEST_WORD = 22;

    private static final String LATIN = "0-9\\p{IsLatin}";
    /** Starts and ends with a letter or a digit; the signs in between belong to it. */
    private static final Pattern LTR = Pattern.compile("[+]?[" + LATIN + "](?:[" + LATIN
            + ".,:;/\\\\ \u00a0\u202f\u200b\u00d7+_@&#'\u2019\u00b0\u2013-]*[" + LATIN + "\u00b0])?");

    /** Between two parts of a number, a date or a code. */
    private static final Pattern INSIDE_NUMBER = Pattern.compile("(?<=[0-9\u00b0\u00d7/]) (?=[0-9/\u00d7])");
    /** The same, and between a Latin word and a number: inside an Arabic line. */
    private static final Pattern AROUND_NUMBER =
            Pattern.compile("(?<=[0-9\u00b0\u00d7/]) (?=[" + LATIN + "/\u00d7])|(?<=[" + LATIN + "]) (?=[0-9/\u00d7])");

    /** What XML 1.0 cannot hold, and the marks that change the direction of the text. */
    private static final Pattern UNSAFE =
            Pattern.compile("[^\\x{20}-\\x{D7FF}\\x{E000}-\\x{FFFD}\\x{10000}-\\x{10FFFF}]"
                    + "|[\\x{200E}\\x{200F}\\x{202A}-\\x{202E}\\x{2066}-\\x{2069}\\x{FEFF}]");

    public PdfText {
        runs = List.copyOf(runs);
    }

    /**
     * @param arabic the document reads from right to left
     */
    public static PdfText of(@Nullable String value, boolean arabic) {
        String text =
                cut(UNSAFE.matcher(value == null ? "" : value).replaceAll(" ").strip());
        if (!arabic) {
            return new PdfText(List.of(new Run(glue(text, INSIDE_NUMBER), false)));
        }
        List<Run> runs = new ArrayList<>();
        Matcher matcher = LTR.matcher(text);
        int from = 0;
        while (matcher.find()) {
            if (matcher.start() > from) {
                String between = text.substring(from, matcher.start());
                boolean glued = from > 0 && !DIRECTION.matcher(between).find();
                runs.add(new Run(glued ? RLM + between : between, false));
            }
            runs.add(new Run(glue(matcher.group(), AROUND_NUMBER), true));
            from = matcher.end();
        }
        if (from < text.length() || runs.isEmpty()) {
            runs.add(new Run(text.substring(from), false));
        }
        return new PdfText(runs);
    }

    /** A number, a date or a code is never cut at the end of a line. */
    private static String glue(String text, Pattern spaces) {
        return spaces.matcher(text).replaceAll(String.valueOf(NBSP));
    }

    /** A word longer than any line of the paper can be cut. */
    private static String cut(String text) {
        StringBuilder out = new StringBuilder();
        int length = 0;
        for (int i = 0; i < text.length(); i++) {
            char c = text.charAt(i);
            length = Character.isWhitespace(c) ? 0 : length + 1;
            if (length > LONGEST_WORD && !Character.isLowSurrogate(c)) {
                out.append(CUT);
                length = 1;
            }
            out.append(c);
        }
        return out.toString();
    }

    /** Personal data: never logged. */
    @Override
    public String toString() {
        return "PdfText[" + runs.size() + " runs]";
    }
}
