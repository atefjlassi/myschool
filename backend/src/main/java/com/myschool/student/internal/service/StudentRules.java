package com.myschool.student.internal.service;

import com.myschool.shared.text.PhoneNumbers;
import com.myschool.shared.web.ApiProblem;
import com.myschool.shared.web.FieldValidationException;
import com.myschool.shared.web.ProblemCodes;
import com.myschool.student.GuardianRelationship;
import com.myschool.student.PersonNames;
import com.myschool.student.internal.domain.MatriculeSequencer;
import com.myschool.student.internal.domain.NameNormalizer;
import java.time.Clock;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.Locale;
import java.util.regex.Pattern;
import lombok.RequiredArgsConstructor;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Component;

/**
 * Field rules of students, guardians and families (F-102 design 4.1, 4.2, 6.2, 6.3). Each method appends
 * field errors (indexed paths, e.g. {@code guardians[1].phone}) and returns the cleaned value; {@link
 * #throwIfAny} raises {@code 400 request.invalid}. Never logs a value (personal data).
 */
@Component
@RequiredArgsConstructor
class StudentRules {

    static final ZoneId TUNIS = ZoneId.of("Africa/Tunis");
    static final int MAX_NOTES = 500;
    static final int MAX_ADDRESS = 300;
    private static final Pattern EMAIL = Pattern.compile("^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$");

    private final Clock clock;
    private final StudentProperties properties;

    LocalDate today() {
        return LocalDate.now(clock.withZone(TUNIS));
    }

    PersonNames names(PersonNames raw, String prefix, List<ApiProblem.FieldError> errors) {
        return NameNormalizer.validate(raw, prefix, errors);
    }

    /** AC-7: not in the future, not more than {@code birth-date-max-age-years} ago. */
    @Nullable
    LocalDate birthDate(@Nullable LocalDate value, String path, List<ApiProblem.FieldError> errors) {
        if (value == null) {
            return null;
        }
        LocalDate today = today();
        if (value.isAfter(today) || value.isBefore(today.minusYears(properties.birthDateMaxAgeYears()))) {
            errors.add(new ApiProblem.FieldError(path, ProblemCodes.STUDENT_BIRTH_DATE_OUT_OF_RANGE));
        }
        return value;
    }

    @Nullable
    String notes(@Nullable String raw, String path, List<ApiProblem.FieldError> errors) {
        String notes = trimToNull(raw);
        if (notes != null && notes.length() > MAX_NOTES) {
            errors.add(new ApiProblem.FieldError(path, ProblemCodes.STUDENT_NOTES_TOO_LONG));
        }
        return notes;
    }

    @Nullable
    String matricule(@Nullable String raw, String path, List<ApiProblem.FieldError> errors) {
        String matricule = trimToNull(raw);
        if (matricule != null && !MatriculeSequencer.isValidFormat(matricule)) {
            errors.add(new ApiProblem.FieldError(path, ProblemCodes.STUDENT_MATRICULE_FORMAT));
        }
        return matricule;
    }

    @Nullable
    String address(@Nullable String raw, String path, List<ApiProblem.FieldError> errors) {
        String address = trimToNull(raw);
        if (address != null && address.length() > MAX_ADDRESS) {
            errors.add(new ApiProblem.FieldError(path, ProblemCodes.FAMILY_ADDRESS_TOO_LONG));
        }
        return address;
    }

    /** As {@link #phone}; the same number as the first one is dropped (F-109). */
    @Nullable
    String secondPhone(
            @Nullable String raw, @Nullable String phone, String prefix, List<ApiProblem.FieldError> errors) {
        String second = phone(raw, prefix + "secondPhone", errors);
        return second != null && second.equals(phone) ? null : second;
    }

    /** E.164 or null (blank); {@code phone.invalid} otherwise. */
    @Nullable
    String phone(@Nullable String raw, String path, List<ApiProblem.FieldError> errors) {
        if (trimToNull(raw) == null) {
            return null;
        }
        var phone = PhoneNumbers.normalize(raw);
        if (phone.isEmpty()) {
            errors.add(new ApiProblem.FieldError(path, ProblemCodes.PHONE_INVALID));
            return null;
        }
        return phone.get();
    }

    /** Lower case or null (blank); {@code email.invalid} otherwise. */
    @Nullable
    String email(@Nullable String raw, String path, List<ApiProblem.FieldError> errors) {
        String email = trimToNull(raw);
        if (email == null) {
            return null;
        }
        email = email.toLowerCase(Locale.ROOT);
        if (email.length() > 254 || !EMAIL.matcher(email).matches()) {
            errors.add(new ApiProblem.FieldError(path, ProblemCodes.EMAIL_INVALID));
        }
        return email;
    }

    /** {@code validation.required} when the relationship is missing. */
    @Nullable
    GuardianRelationship relationship(@Nullable Enum<?> raw, String path, List<ApiProblem.FieldError> errors) {
        if (raw == null) {
            errors.add(new ApiProblem.FieldError(path, ProblemCodes.VALIDATION_REQUIRED));
            return null;
        }
        return GuardianRelationship.valueOf(raw.name());
    }

    static void throwIfAny(List<ApiProblem.FieldError> errors) {
        if (!errors.isEmpty()) {
            throw new FieldValidationException(errors);
        }
    }

    static @Nullable String trimToNull(@Nullable String value) {
        if (value == null) {
            return null;
        }
        String trimmed = value.strip();
        return trimmed.isEmpty() ? null : trimmed;
    }
}
