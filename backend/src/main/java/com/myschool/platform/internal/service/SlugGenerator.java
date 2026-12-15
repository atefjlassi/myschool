package com.myschool.platform.internal.service;

import java.text.Normalizer;
import java.util.Collection;
import java.util.Locale;
import java.util.Optional;
import java.util.regex.Pattern;

/**
 * Organization slug from the FR legal name (F-004 design 2.2): NFD, accents stripped, lowercase, runs
 * of non-{@code [a-z0-9]} become {@code -}, trimmed, max 60 chars; empty gives {@code org}, shorter
 * than 3 chars is prefixed {@code org-} (the column check needs 3+ chars). Collisions get {@code -2}
 * .. {@code -6} (max 5 suffixes).
 */
final class SlugGenerator {

    static final int MAX_BASE_LENGTH = 60;
    static final int MAX_SUFFIX = 6;
    static final Pattern SLUG = Pattern.compile("^[a-z0-9](?:[a-z0-9-]{1,61}[a-z0-9])$");

    private static final Pattern MARKS = Pattern.compile("\\p{M}+");
    private static final Pattern NON_ALNUM = Pattern.compile("[^a-z0-9]+");

    private SlugGenerator() {}

    static String base(String legalName) {
        String text = legalName == null ? "" : legalName;
        String ascii =
                MARKS.matcher(Normalizer.normalize(text, Normalizer.Form.NFD)).replaceAll("");
        String slug = NON_ALNUM.matcher(ascii.toLowerCase(Locale.ROOT)).replaceAll("-");
        slug = trimHyphens(slug);
        if (slug.length() > MAX_BASE_LENGTH) {
            slug = trimHyphens(slug.substring(0, MAX_BASE_LENGTH));
        }
        if (slug.isEmpty()) {
            return "org";
        }
        return slug.length() < 3 ? "org-" + slug : slug;
    }

    /** First free candidate among {@code base}, {@code base-2} .. {@code base-6}; empty if all are taken. */
    static Optional<String> firstFree(String base, Collection<String> taken) {
        if (!taken.contains(base)) {
            return Optional.of(base);
        }
        for (int suffix = 2; suffix <= MAX_SUFFIX; suffix++) {
            String candidate = base + "-" + suffix;
            if (!taken.contains(candidate)) {
                return Optional.of(candidate);
            }
        }
        return Optional.empty();
    }

    static boolean isValid(String slug) {
        return slug != null && SLUG.matcher(slug).matches();
    }

    private static String trimHyphens(String value) {
        int start = 0;
        int end = value.length();
        while (start < end && value.charAt(start) == '-') {
            start++;
        }
        while (end > start && value.charAt(end - 1) == '-') {
            end--;
        }
        return value.substring(start, end);
    }
}
