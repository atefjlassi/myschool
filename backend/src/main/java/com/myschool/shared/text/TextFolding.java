package com.myschool.shared.text;

import java.text.Normalizer;
import java.util.Locale;
import java.util.regex.Pattern;
import org.jspecify.annotations.Nullable;

/**
 * Cleaning and comparison of French and Arabic text, for names of persons (F-102) and of subjects (F-201, ADR-0031).
 * Never log its input or output: it may be personal data.
 *
 * <p>{@link #fold} is for search, duplicate keys and sort keys; it is never displayed:
 *
 * <ul>
 *   <li>Latin: accents removed (NFD + combining marks), lower case, {@code œ→oe}, {@code æ→ae},
 *       {@code ß→ss}.
 *   <li>Arabic <b>[VERIFY with an Arabic-speaking reviewer]</b>: harakat and Quranic marks
 *       (U+064B–U+065F, U+0670, U+06D6–U+06ED) and tatweel (U+0640) removed; {@code أ إ آ ٱ → ا};
 *       {@code ة → ه}; {@code ى → ي}; {@code ؤ → و}; {@code ئ → ي}; Persian-keyboard {@code ی → ي},
 *       {@code ک → ك}. Not folded: {@code ء} alone, the article {@code ال}, {@code بن}/{@code ابن}. Stored
 *       keys depend on these rules: a change needs a migration of {@code student} and {@code guardian} (F-102 design
 *       4.4) and of {@code subject}.
 *   <li>Both: apostrophes removed, hyphens to spaces, whitespace collapsed.
 * </ul>
 */
public final class TextFolding {

    /** Zero-width and bidi formatting characters (often pasted with Arabic text); invisible, removed. */
    private static final Pattern INVISIBLE =
            Pattern.compile("[\\u200B-\\u200F\\u061C\\uFEFF\\u202A-\\u202E\\u2066-\\u2069]");

    private static final Pattern WHITESPACE = Pattern.compile("[\\p{IsWhite_Space}]+");
    // [VERIFY] Arabic folding: marks (incl. hamza above/below and maddah after NFD), Quranic marks, tatweel
    private static final Pattern FOLD_REMOVED = Pattern.compile("[\\p{M}\\u0640\\u0670\\u06D6-\\u06ED]");
    private static final Pattern FOLD_APOSTROPHES = Pattern.compile("['\\u2019\\u2018\\u02BC\\u0060\\u00B4]");
    private static final Pattern FOLD_HYPHENS = Pattern.compile("[-\\u2010\\u2011\\u2012\\u2013\\u2014]");

    private TextFolding() {}

    /** Display form: NFC, invisible formatting characters removed, whitespace collapsed, trimmed; blank becomes null. */
    public static @Nullable String clean(@Nullable String raw) {
        if (raw == null) {
            return null;
        }
        String text = Normalizer.normalize(raw, Normalizer.Form.NFC);
        text = INVISIBLE.matcher(text).replaceAll("");
        text = WHITESPACE.matcher(text).replaceAll(" ").strip();
        return text.isEmpty() ? null : text;
    }

    /** Folded comparison form (see class comment); never displayed. */
    public static String fold(@Nullable String text) {
        if (text == null) {
            return "";
        }
        String folded = Normalizer.normalize(text, Normalizer.Form.NFD);
        folded = INVISIBLE.matcher(folded).replaceAll("");
        folded = FOLD_REMOVED.matcher(folded).replaceAll("");
        StringBuilder out = new StringBuilder(folded.length());
        folded.codePoints().forEach(codePoint -> out.append(foldCodePoint(codePoint)));
        folded = out.toString().toLowerCase(Locale.ROOT);
        folded = folded.replace("œ", "oe").replace("æ", "ae").replace("ß", "ss");
        folded = FOLD_APOSTROPHES.matcher(folded).replaceAll("");
        folded = FOLD_HYPHENS.matcher(folded).replaceAll(" ");
        return WHITESPACE.matcher(folded).replaceAll(" ").strip();
    }

    private static String foldCodePoint(int codePoint) {
        return switch (codePoint) {
            // [VERIFY] alef variants without a decomposition (hamza/madda forms are handled by NFD + marks)
            case 0x0671 -> "\u0627"; // ٱ alef wasla -> ا
            case 0x0629 -> "\u0647"; // ة ta marbuta -> ه
            case 0x0649 -> "\u064A"; // ى alef maqsura -> ي
            case 0x06CC -> "\u064A"; // ی Farsi yeh -> ي
            case 0x06A9 -> "\u0643"; // ک keheh -> ك
            default -> new String(Character.toChars(codePoint));
        };
    }
}
