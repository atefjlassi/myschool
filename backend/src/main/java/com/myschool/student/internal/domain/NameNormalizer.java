package com.myschool.student.internal.domain;

import com.myschool.shared.text.TextFolding;
import com.myschool.shared.web.ApiProblem;
import com.myschool.shared.web.ProblemCodes;
import com.myschool.student.PersonNames;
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
 * <p><b>Folding</b> ({@link #fold}) for search, duplicate keys and sort keys: {@link TextFolding}. A change of its rules
 * needs a {@link #VERSION} bump and a Java migration (design 4.4).
 */
public final class NameNormalizer {

    /** Version of the folding rules stored in {@code name_norm_version} (design 4.4). */
    public static final short VERSION = 1;

    public static final int MAX_NAME_LENGTH = 100;
    static final int SEARCH_TEXT_LENGTH = 600;
    static final int NAME_KEY_LENGTH = 200;
    static final int SORT_KEY_LENGTH = 210;

    private static final Pattern APOSTROPHES = Pattern.compile("[\\u2019\\u2018\\u02BC\\u0060\\u00B4]");
    private static final Pattern LATIN_NAME = Pattern.compile("^[\\p{IsLatin}' -]+$");
    /**
     * Arabic-script letters and marks, plus the harakat (U+064B–U+065F, U+0670: Unicode script "Inherited")
     * and tatweel (U+0640: script "Common") that design 4.2 allows; no Arabic digits or punctuation.
     */
    private static final Pattern ARABIC_NAME =
            Pattern.compile("^[[\\p{IsArabic}&&[\\p{L}\\p{M}]]\\u064B-\\u065F\\u0670\\u0640 -]+$");

    private static final Pattern LETTER = Pattern.compile("\\p{L}");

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
        String text = TextFolding.clean(raw);
        if (text == null) {
            return null;
        }
        return capitalize(APOSTROPHES.matcher(text).replaceAll("'"));
    }

    /** Arabic display form: kept as typed after NFC, trim and whitespace collapse; blank → null. */
    public static @Nullable String cleanAr(@Nullable String raw) {
        return TextFolding.clean(raw);
    }

    /** Latin letters, apostrophe, hyphen and space only, with at least one letter (design 4.2). */
    public static boolean isLatinName(String cleaned) {
        return LATIN_NAME.matcher(cleaned).matches() && LETTER.matcher(cleaned).find();
    }

    /** Arabic letters (and their diacritics, tatweel), hyphen and space only, with at least one letter. */
    public static boolean isArabicName(String cleaned) {
        return ARABIC_NAME.matcher(cleaned).matches() && LETTER.matcher(cleaned).find();
    }

    /** Folded comparison form ({@link TextFolding#fold}); never displayed. */
    public static String fold(@Nullable String text) {
        return TextFolding.fold(text);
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
