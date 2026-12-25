package com.myschool.finance.internal.service;

import java.math.BigDecimal;
import java.util.List;
import java.util.stream.Collectors;
import java.util.stream.Stream;

/** An amount in dinars and millimes, in French words (F-105 AC-44): "Deux cent dix dinars et cinq cents millimes". */
final class FrenchAmount {

    private static final List<String> SMALL = List.of(
            "zéro",
            "un",
            "deux",
            "trois",
            "quatre",
            "cinq",
            "six",
            "sept",
            "huit",
            "neuf",
            "dix",
            "onze",
            "douze",
            "treize",
            "quatorze",
            "quinze",
            "seize");
    private static final List<String> TENS = List.of(
            "", "", "vingt", "trente", "quarante", "cinquante", "soixante", "soixante", "quatre-vingt", "quatre-vingt");
    private static final int MILLION = 1_000_000;

    private FrenchAmount() {}

    static String words(BigDecimal amount) {
        long millimes = amount.movePointRight(PlanPrices.MONEY_SCALE).longValueExact();
        int dinars = Math.toIntExact(millimes / 1000);
        int rest = (int) (millimes % 1000);
        String words = Stream.of(
                        dinars > 0 || rest == 0
                                ? number(dinars)
                                        + (dinars > 0 && dinars % MILLION == 0 ? " de dinar" : " dinar")
                                        + (dinars > 1 ? "s" : "")
                                : "",
                        rest > 0 ? number(rest) + " millime" + (rest > 1 ? "s" : "") : "")
                .filter(part -> !part.isEmpty())
                .collect(Collectors.joining(" et "));
        return Character.toUpperCase(words.charAt(0)) + words.substring(1);
    }

    /** From 0 to 999 999 999. */
    static String number(int n) {
        if (n == 0) {
            return SMALL.getFirst();
        }
        int millions = n / MILLION;
        int thousands = n / 1000 % 1000;
        int rest = n % 1000;
        return Stream.of(
                        millions == 0 ? "" : hundreds(millions, true) + (millions > 1 ? " millions" : " million"),
                        // "mille" never takes an s, and neither does "cent" or "vingt" before it
                        thousands == 0 ? "" : thousands == 1 ? "mille" : hundreds(thousands, false) + " mille",
                        rest == 0 ? "" : hundreds(rest, true))
                .filter(part -> !part.isEmpty())
                .collect(Collectors.joining(" "));
    }

    /** @param last "cents" and "quatre-vingts" take an s only at the end of the number */
    private static String hundreds(int n, boolean last) {
        int hundreds = n / 100;
        int rest = n % 100;
        String cent = hundreds == 0
                ? ""
                : (hundreds > 1 ? SMALL.get(hundreds) + " " : "") + "cent"
                        + (hundreds > 1 && rest == 0 && last ? "s" : "");
        return Stream.of(cent, rest == 0 ? "" : tens(rest, last))
                .filter(part -> !part.isEmpty())
                .collect(Collectors.joining(" "));
    }

    private static String tens(int n, boolean last) {
        if (n < SMALL.size()) {
            return SMALL.get(n);
        }
        if (n < 20) {
            return "dix-" + SMALL.get(n - 10);
        }
        int ten = n / 10;
        int unit = n % 10;
        String name = TENS.get(ten);
        return switch (ten) {
            case 7 -> unit == 1 ? "soixante et onze" : name + "-" + tens(10 + unit, last);
            case 8 -> unit == 0 ? name + (last ? "s" : "") : name + "-" + SMALL.get(unit);
            case 9 -> name + "-" + tens(10 + unit, last);
            default -> unit == 0 ? name : unit == 1 ? name + " et un" : name + "-" + SMALL.get(unit);
        };
    }
}
