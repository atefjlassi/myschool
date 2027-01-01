package com.myschool.academic.internal.service;

import com.myschool.shared.web.ProblemCodes;
import java.math.BigDecimal;
import java.util.Collection;
import java.util.Objects;
import org.jspecify.annotations.Nullable;

/** Rules of a coefficient (F-201 AC-7, AC-8): above 0, at most 20, two decimals; text in the API, like an amount. */
public final class Coefficients {

    static final BigDecimal MAX = BigDecimal.valueOf(20);
    static final int SCALE = 2;

    private Coefficients() {}

    /** Field code of a coefficient that the contract's pattern accepted, or null when it is right. */
    static @Nullable String error(boolean counted, @Nullable BigDecimal coefficient) {
        if (coefficient == null) {
            return null;
        }
        if (!counted) {
            return ProblemCodes.COEFFICIENT_NOT_ALLOWED;
        }
        if (coefficient.stripTrailingZeros().scale() > SCALE) {
            return ProblemCodes.VALIDATION_FORMAT;
        }
        return coefficient.signum() <= 0 || coefficient.compareTo(MAX) > 0
                ? ProblemCodes.COEFFICIENT_OUT_OF_RANGE
                : null;
    }

    static boolean same(@Nullable BigDecimal a, @Nullable BigDecimal b) {
        return a == null || b == null ? a == b : a.compareTo(b) == 0;
    }

    static BigDecimal total(Collection<@Nullable BigDecimal> coefficients) {
        return coefficients.stream().filter(Objects::nonNull).reduce(BigDecimal.ZERO, BigDecimal::add);
    }

    /** {@code 1.50} is written {@code 1.5}, and {@code 10.00} is written {@code 10}. */
    public static String text(BigDecimal coefficient) {
        return coefficient.stripTrailingZeros().toPlainString();
    }
}
