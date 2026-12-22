package com.myschool.student.internal.domain;

import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import org.jspecify.annotations.Nullable;

/**
 * Splits a full Arabic name written in one cell, in the order first name, father's first name, family
 * name (F-109 AC-4). A particle ({@code بن}, {@code عبد}…) stays with the word after it. Never log.
 *
 * <p><b>[VERIFY with an Arabic-speaking reviewer]</b> the particles and the compound first names.
 *
 * @param father null when the name has two parts
 * @param uncertain the parts are not exactly three: a person must check (AC-5)
 */
public record ArabicFullName(String firstName, @Nullable String father, String lastName, boolean uncertain) {

    /** Compared folded ({@link NameNormalizer#fold}). */
    private static final Set<String> PARTICLES =
            folded("بن", "ابن", "بنت", "ولد", "بل", "بو", "أبو", "أم", "آل", "عبد", "الحاج", "حاج", "سي", "سيدي");

    /** First words that often start a first name of two words ({@code محمد أمين}, {@code نور الهدى}). */
    private static final Set<String> COMPOUND_FIRST = folded(
            "محمد", "نور", "سيف", "زين", "عز", "شمس", "صلاح", "علاء", "بهاء", "ضياء", "تاج", "نصر", "خير", "حسام",
            "لالة");

    /** Null when the text is not at least two Arabic words. */
    public static @Nullable ArabicFullName split(@Nullable String raw) {
        String clean = NameNormalizer.cleanAr(raw);
        if (clean == null || !NameNormalizer.isArabicName(clean)) {
            return null;
        }
        List<String> parts = parts(clean.split(" "));
        if (parts.size() < 2) {
            String[] words = clean.split(" ");
            if (words.length < 2) {
                return null;
            }
            // only a particle and a word: two words all the same, for a person to check
            parts = List.of(words[0], String.join(" ", List.of(words).subList(1, words.length)));
        }
        int last = parts.size() - 1;
        int firstEnd = parts.size() > 3 && COMPOUND_FIRST.contains(NameNormalizer.fold(parts.getFirst())) ? 2 : 1;
        String father = firstEnd < last ? String.join(" ", parts.subList(firstEnd, last)) : null;
        return new ArabicFullName(
                String.join(" ", parts.subList(0, firstEnd)), father, parts.get(last), parts.size() != 3);
    }

    private static List<String> parts(String[] words) {
        List<String> parts = new ArrayList<>();
        StringBuilder current = new StringBuilder();
        for (int i = 0; i < words.length; i++) {
            if (!current.isEmpty()) {
                current.append(' ');
            }
            current.append(words[i]);
            boolean particle = PARTICLES.contains(NameNormalizer.fold(words[i])) && i < words.length - 1;
            if (!particle) {
                parts.add(current.toString());
                current.setLength(0);
            }
        }
        return parts;
    }

    private static Set<String> folded(String... words) {
        return Set.of(words).stream()
                .map(NameNormalizer::fold)
                .collect(java.util.stream.Collectors.toUnmodifiableSet());
    }

    @Override
    public String toString() {
        return "ArabicFullName[uncertain=" + uncertain + "]";
    }
}
