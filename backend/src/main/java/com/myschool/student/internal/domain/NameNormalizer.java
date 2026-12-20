package com.myschool.student.internal.domain;

import com.myschool.shared.web.ApiProblem;
import com.myschool.shared.web.ProblemCodes;
import com.myschool.student.PersonNames;
import java.text.Normalizer;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import org.jspecify.annotations.Nullable;

/**
 * The one implementation of person-name rules (F-102 design 4.2-4.4), used by the entities (derived
 * columns), the services (validation) and the search queries. F-109 calls the same class. Never log its
 * input or output (personal data).
 *
 * <p><b>Display</b> ({@link #cleanFr}, {@link #cleanAr}): NFC, invisible formatting characters removed,
 * whitespace collapsed, trimmed, empty to null; French is capitalized, Arabic is kept as typed.
 *
 * <p><b>Folding</b> ({@link #fold}) for search, duplicate keys and sort keys (never displayed):
 *
 * <ul>
 *   <li>Latin: accents removed (NFD + combining marks), lower case, {@code œ→oe}, {@code æ→ae},
 *       {@code ß→ss}.
 *   <li>Arabic <b>[VERIFY with an Arabic-speaking reviewer]</b>: harakat and Quranic marks
 *       (U+064B–U+065F, U+0670, U+06D6–U+06ED) and tatweel (U+0640) removed; {@code أ إ آ ٱ → ا};
 *       {@code ة → ه}; {@code ى → ي}; {@code ؤ → و}; {@code ئ → ي}; Persian-keyboard {@code ی → ي},
 *       {@code ک → ك}. Not folded: {@code ء} alone, the article {@code ال}, {@code بن}/{@code ابن}. Each
 *       change is a one-line rule plus a {@link #VERSION} bump and a Java migration (design 4.4).
 *   <li>Both: apostrophes removed, hyphens to spaces, whitespace collapsed.
 * </ul>
 */
public final class NameNormalizer {

    /** Version of the folding rules stored in {@code name_norm_version} (design 4.4). */
    public static final short VERSION = 1;

    public static final int MAX_NAME_LENGTH = 100;
    static final int SEARCH_TEXT_LENGTH = 600;
    static final int NAME_KEY_LENGTH = 200;
    static final int SORT_KEY_LENGTH = 210;

    /** Zero-width and bidi formatting characters (often pasted with Arabic text); invisible, removed. */
    private static final Pattern INVISIBLE =
            Pattern.compile("[\\u200B-\\u200F\\u061C\\uFEFF\\u202A-\\u202E\\u2066-\\u2069]");

    private static final Pattern WHITESPACE = Pattern.compile("[\\p{IsWhite_Space}]+");
    private static final Pattern APOSTROPHES = Pattern.compile("[\\u2019\\u2018\\u02BC\\u0060\\u00B4]");
    private static final Pattern LATIN_NAME = Pattern.compile("^[\\p{IsLatin}' -]+$");
    /**
     * Arabic-script letters and marks, plus the harakat (U+064B–U+065F, U+0670: Unicode script "Inherited")
     * and tatweel (U+0640: script "Common") that design 4.2 allows; no Arabic digits or punctuation.
     */
    private static final Pattern ARABIC_NAME =
            Pattern.compile("^[[\\p{IsArabic}&&[\\p{L}\\p{M}]]\\u064B-\\u065F\\u0670\\u0640 -]+$");

    private static final Pattern LETTER = Pattern.compile("\\p{L}");

    // [VERIFY] Arabic folding: marks (incl. hamza above/below and maddah after NFD), Quranic marks, tatweel
    private static final Pattern FOLD_REMOVED = Pattern.compile("[\\p{M}\\u0640\\u0670\\u06D6-\\u06ED]");
    private static final Pattern FOLD_APOSTROPHES = Pattern.compile("['\\u2019\\u2018\\u02BC\\u0060\\u00B4]");
    private static final Pattern FOLD_HYPHENS = Pattern.compile("[-\\u2010\\u2011\\u2012\\u2013\\u2014]");

    private NameNormalizer() {}

    /** The four display names, cleaned per script (each may become null). */
    public static PersonNames clean(PersonNames names) {
        return new PersonNames(
                cleanFr(names.lastNameFr()),
                cleanFr(names.firstNameFr()),
                cleanAr(names.lastNameAr()),
                cleanAr(names.firstNameAr()));
    }

    /**
     * Cleans and validates the four names of a person (design 4.2, AC-5) and appends field errors to {@code
     * errors}, with paths {@code pathPrefix + "lastNameFr"} etc. (e.g. {@code "guardians[0]."}):
     *
     * <ul>
     *   <li>wrong script: {@code person.latinOnly} / {@code person.arabicOnly}; over 100 characters:
     *       {@code validation.tooLong};
     *   <li>a script with only one of last/first name: {@code person.lastNameMissing} /
     *       {@code person.firstNameMissing} on the empty one;
     *   <li>no name at all: {@code person.nameMissing} on {@code lastNameFr}.
     * </ul>
     *
     * Returns the cleaned names (meaningful only when no error was added). Never logs its input.
     */
    public static PersonNames validate(PersonNames raw, String pathPrefix, List<ApiProblem.FieldError> errors) {
        PersonNames names = clean(raw);
        checkScript(names.lastNameFr(), true, pathPrefix + "lastNameFr", errors);
        checkScript(names.firstNameFr(), true, pathPrefix + "firstNameFr", errors);
        checkScript(names.lastNameAr(), false, pathPrefix + "lastNameAr", errors);
        checkScript(names.firstNameAr(), false, pathPrefix + "firstNameAr", errors);
        boolean anyFr = names.lastNameFr() != null || names.firstNameFr() != null;
        boolean anyAr = names.lastNameAr() != null || names.firstNameAr() != null;
        checkPair(
                names.lastNameFr(), names.firstNameFr(), pathPrefix + "lastNameFr", pathPrefix + "firstNameFr", errors);
        checkPair(
                names.lastNameAr(), names.firstNameAr(), pathPrefix + "lastNameAr", pathPrefix + "firstNameAr", errors);
        if (!anyFr && !anyAr) {
            errors.add(new ApiProblem.FieldError(pathPrefix + "lastNameFr", ProblemCodes.PERSON_NAME_MISSING));
        }
        return names;
    }

    private static void checkScript(
            @Nullable String name, boolean latin, String path, List<ApiProblem.FieldError> errors) {
        if (name == null) {
            return;
        }
        if (name.length() > MAX_NAME_LENGTH) {
            errors.add(new ApiProblem.FieldError(path, ProblemCodes.VALIDATION_TOO_LONG));
        } else if (latin && !isLatinName(name)) {
            errors.add(new ApiProblem.FieldError(path, ProblemCodes.PERSON_LATIN_ONLY));
        } else if (!latin && !isArabicName(name)) {
            errors.add(new ApiProblem.FieldError(path, ProblemCodes.PERSON_ARABIC_ONLY));
        }
    }

    private static void checkPair(
            @Nullable String last,
            @Nullable String first,
            String lastPath,
            String firstPath,
            List<ApiProblem.FieldError> errors) {
        if (last != null && first == null) {
            errors.add(new ApiProblem.FieldError(firstPath, ProblemCodes.PERSON_FIRST_NAME_MISSING));
        } else if (last == null && first != null) {
            errors.add(new ApiProblem.FieldError(lastPath, ProblemCodes.PERSON_LAST_NAME_MISSING));
        }
    }

    /** French display form: {@code "  ben  salah "} → {@code "Ben Salah"}; blank → null. */
    public static @Nullable String cleanFr(@Nullable String raw) {
        String text = cleanCommon(raw);
        if (text == null) {
            return null;
        }
        return capitalize(APOSTROPHES.matcher(text).replaceAll("'"));
    }

    /** Arabic display form: kept as typed after NFC, trim and whitespace collapse; blank → null. */
    public static @Nullable String cleanAr(@Nullable String raw) {
        return cleanCommon(raw);
    }

    /** Latin letters, apostrophe, hyphen and space only, with at least one letter (design 4.2). */
    public static boolean isLatinName(String cleaned) {
        return LATIN_NAME.matcher(cleaned).matches() && LETTER.matcher(cleaned).find();
    }

    /** Arabic letters (and their diacritics, tatweel), hyphen and space only, with at least one letter. */
    public static boolean isArabicName(String cleaned) {
        return ARABIC_NAME.matcher(cleaned).matches() && LETTER.matcher(cleaned).find();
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

    /** Search tokens of a query: folded words, empty ones dropped. */
    public static List<String> searchTokens(@Nullable String query) {
        String folded = fold(query);
        if (folded.isEmpty()) {
            return List.of();
        }
        return Arrays.stream(folded.split(" "))
                .filter(token -> !token.isEmpty())
                .toList();
    }

    /** {@code search_text}: {@code ' ' || fold(all names, FR then AR) || ' '}, for word-prefix LIKE. */
    public static String searchText(PersonNames names) {
        List<String> parts = new ArrayList<>(4);
        for (String part : List.of(
                nullToEmpty(names.lastNameFr()),
                nullToEmpty(names.firstNameFr()),
                nullToEmpty(names.lastNameAr()),
                nullToEmpty(names.firstNameAr()))) {
            if (!part.isEmpty()) {
                parts.add(part);
            }
        }
        String folded = fold(parts.stream().collect(Collectors.joining(" ")));
        return truncate(" " + folded + " ", SEARCH_TEXT_LENGTH);
    }

    /**
     * Duplicate key of one script (AC-10): {@code fold(last)|fold(first)} with spaces removed, so that
     * {@code Ben Salah} and {@code Bensalah} collide; null when the script is incomplete.
     */
    public static @Nullable String nameKey(@Nullable String lastName, @Nullable String firstName) {
        if (lastName == null || firstName == null) {
            return null;
        }
        return truncate(fold(lastName).replace(" ", "") + "|" + fold(firstName).replace(" ", ""), NAME_KEY_LENGTH);
    }

    /** Sort key of one script (AC-17): {@code fold(last) fold(first)}; null when the script is incomplete. */
    public static @Nullable String sortKey(@Nullable String lastName, @Nullable String firstName) {
        if (lastName == null || firstName == null) {
            return null;
        }
        return truncate(fold(lastName) + " " + fold(firstName), SORT_KEY_LENGTH);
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

    private static @Nullable String cleanCommon(@Nullable String raw) {
        if (raw == null) {
            return null;
        }
        String text = Normalizer.normalize(raw, Normalizer.Form.NFC);
        text = INVISIBLE.matcher(text).replaceAll("");
        text = WHITESPACE.matcher(text).replaceAll(" ").strip();
        return text.isEmpty() ? null : text;
    }

    /** Lower case, then upper (title) case after start, space, hyphen or apostrophe. */
    private static String capitalize(String text) {
        String lower = text.toLowerCase(Locale.ROOT);
        StringBuilder out = new StringBuilder(lower.length());
        boolean wordStart = true;
        for (int i = 0; i < lower.length(); ) {
            int codePoint = lower.codePointAt(i);
            out.appendCodePoint(
                    wordStart && Character.isLetter(codePoint) ? Character.toTitleCase(codePoint) : codePoint);
            wordStart = codePoint == ' ' || codePoint == '-' || codePoint == '\'';
            i += Character.charCount(codePoint);
        }
        return out.toString();
    }

    private static String nullToEmpty(@Nullable String text) {
        return text == null ? "" : text;
    }

    private static String truncate(String text, int max) {
        return text.length() <= max ? text : text.substring(0, max);
    }
}
