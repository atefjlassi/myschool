package com.myschool.shared.text;

import java.util.Optional;
import java.util.regex.Pattern;
import org.jspecify.annotations.Nullable;

/**
 * Phone normalization to E.164 (F-102 design 4.1, AC-4, rule 6). Shared by F-102 (guardians), F-109
 * (import) and later SMS (F-302).
 *
 * <ul>
 *   <li>spaces, dots, dashes and parentheses are ignored;
 *   <li>8 digits = a Tunisian number: {@code +216} + the digits;
 *   <li>{@code +216}/{@code 00216} + exactly 8 digits = Tunisian;
 *   <li>{@code +}/{@code 00} + another country code + 8–15 digits in total = foreign, kept as typed;
 *   <li>anything else (7 digits, {@code +216} with another length, letters, {@code 216…} without
 *       {@code +}/{@code 00}) is invalid.
 * </ul>
 *
 * Which leading digits are valid Tunisian mobiles/landlines is <b>[VERIFY]</b> and not enforced. No phone
 * library (design Q9). Never log the input or the result (personal data).
 */
public final class PhoneNumbers {

    public static final String TUNISIA = "+216";

    private static final Pattern IGNORED = Pattern.compile("[\\s\\u00A0.\\-()]");
    private static final Pattern LOCAL = Pattern.compile("^[0-9]{8}$");
    private static final Pattern TUNISIAN = Pattern.compile("^(?:\\+|00)216([0-9]{8})$");
    private static final Pattern INTERNATIONAL = Pattern.compile("^(?:\\+|00)([1-9][0-9]{7,14})$");
    private static final Pattern E164 = Pattern.compile("^\\+[1-9][0-9]{7,14}$");

    private PhoneNumbers() {}

    /** The E.164 form of {@code raw}, or empty when it is not a valid phone (field code {@code phone.invalid}). */
    public static Optional<String> normalize(@Nullable String raw) {
        if (raw == null) {
            return Optional.empty();
        }
        String compact = IGNORED.matcher(raw).replaceAll("");
        if (LOCAL.matcher(compact).matches()) {
            return Optional.of(TUNISIA + compact);
        }
        var tunisian = TUNISIAN.matcher(compact);
        if (tunisian.matches()) {
            return Optional.of(TUNISIA + tunisian.group(1));
        }
        var international = INTERNATIONAL.matcher(compact);
        if (international.matches() && !international.group(1).startsWith("216")) {
            return Optional.of("+" + international.group(1));
        }
        return Optional.empty();
    }

    /** True for a stored E.164 value ({@code ^\+[1-9][0-9]{7,14}$}, same rule as the database CHECKs). */
    public static boolean isE164(@Nullable String value) {
        return value != null && E164.matcher(value).matches();
    }
}
