package com.myschool.finance.internal.service;

import java.math.BigDecimal;
import java.util.List;
import java.util.stream.Collectors;
import java.util.stream.Stream;

/**
 * An amount in dinars and millimes, in Arabic words (F-105 AC-44): "مائتان وعشرة دنانير وخمسمائة مليم". The noun follows
 * the number: one, two (dual), 3 to 10 (plural), 11 to 99 (singular with an ending), hundreds and thousands (singular).
 *
 * <p>[VERIFY] by a native speaker before the first sale.
 */
final class ArabicAmount {

    /** The forms of a counted noun. {@code construct}: the dual right before another noun. */
    private record Noun(String one, String two, String construct, String few, String many) {}

    private static final Noun DINAR = new Noun("دينار", "ديناران", "دينارا", "دنانير", "دينارا");
    private static final Noun MILLIME = new Noun("مليم", "مليمان", "مليما", "مليمات", "مليما");
    private static final Noun THOUSAND = new Noun("ألف", "ألفان", "ألفا", "آلاف", "ألفا");
    private static final Noun MILLION = new Noun("مليون", "مليونان", "مليونا", "ملايين", "مليونا");

    private static final List<String> SMALL = List.of(
            "",
            "واحد",
            "اثنان",
            "ثلاثة",
            "أربعة",
            "خمسة",
            "ستة",
            "سبعة",
            "ثمانية",
            "تسعة",
            "عشرة",
            "أحد عشر",
            "اثنا عشر");
    private static final List<String> TENS =
            List.of("", "", "عشرون", "ثلاثون", "أربعون", "خمسون", "ستون", "سبعون", "ثمانون", "تسعون");
    private static final List<String> HUNDREDS = List.of(
            "", "مائة", "مائتان", "ثلاثمائة", "أربعمائة", "خمسمائة", "ستمائة", "سبعمائة", "ثمانمائة", "تسعمائة");

    private ArabicAmount() {}

    static String words(BigDecimal amount) {
        long millimes = amount.movePointRight(PlanPrices.MONEY_SCALE).longValueExact();
        int dinars = Math.toIntExact(millimes / 1000);
        int rest = (int) (millimes % 1000);
        return and(
                dinars > 0 ? counted(dinars, DINAR) : rest == 0 ? "صفر " + DINAR.one() : "",
                rest > 0 ? counted(rest, MILLIME) : "");
    }

    /** From 1 to 999 999 999. */
    private static String counted(int n, Noun noun) {
        if (n == 1) {
            return noun.one() + " واحد";
        }
        if (n == 2) {
            return noun.two();
        }
        int last = n % 100;
        if (last == 1 || last == 2) {
            return and(counted(n - last, noun), counted(last, noun));
        }
        int millions = n / 1_000_000;
        int thousands = n / 1000 % 1000;
        int rest = n % 1000;
        if (rest == 0) {
            return and(
                            millions == 0 ? "" : scale(millions, MILLION, thousands == 0),
                            thousands == 0 ? "" : scale(thousands, THOUSAND, true))
                    + " " + noun.one();
        }
        String words = and(
                millions == 0 ? "" : scale(millions, MILLION, false),
                thousands == 0 ? "" : scale(thousands, THOUSAND, false),
                last == 0 ? hundreds(rest, true) : below1000(rest));
        return words + " " + (last == 0 ? noun.one() : last <= 10 ? noun.few() : noun.many());
    }

    /** Thousands or millions. {@code before}: the counted noun comes right after. */
    private static String scale(int n, Noun scale, boolean before) {
        String two = before ? scale.construct() : scale.two();
        if (n == 1) {
            return scale.one();
        }
        if (n == 2) {
            return two;
        }
        int last = n % 100;
        if (last == 0) {
            return hundreds(n, true) + " " + scale.one();
        }
        if (last <= 2) {
            return and(hundreds(n - last, true) + " " + scale.one(), last == 1 ? scale.one() : two);
        }
        return below1000(n) + " " + (last <= 10 ? scale.few() : before ? scale.one() : scale.many());
    }

    private static String below1000(int n) {
        int last = n % 100;
        return and(hundreds(n - last, false), last == 0 ? "" : tens(last));
    }

    private static String hundreds(int n, boolean before) {
        return n == 200 && before ? "مائتا" : HUNDREDS.get(n / 100);
    }

    private static String tens(int n) {
        if (n < SMALL.size()) {
            return SMALL.get(n);
        }
        return n < 20 ? SMALL.get(n - 10) + " عشر" : and(SMALL.get(n % 10), TENS.get(n / 10));
    }

    private static String and(String... parts) {
        return Stream.of(parts).filter(part -> !part.isEmpty()).collect(Collectors.joining(" و"));
    }
}
