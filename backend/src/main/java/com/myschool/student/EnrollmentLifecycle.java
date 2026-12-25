package com.myschool.student;

import java.time.LocalDate;
import java.util.Collection;
import java.util.Set;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * SPI (F-104, ADR-0017): told about every change of an enrollment, <strong>inside its transaction</strong> and
 * after the change is written, so that what depends on it (the fees) commits or rolls back with it. Implemented by
 * other modules, so that student does not depend on them. An implementation may refuse with a problem.
 */
public interface EnrollmentLifecycle {

    /** A student in a school year. */
    record Key(UUID studentId, UUID establishmentId, UUID academicYearId) {}

    /**
     * Enrolled, or back in the same year after an archive or a move.
     *
     * @param from first day at the level
     * @param leftOn last day in the establishment the student moved from, where the periods begun by then stay
     *     due (AC-35); null = did not move
     * @param chargeRegistration false = no registration fee (AC-35)
     */
    record Arrival(
            Key key,
            UUID offeredLevelId,
            LocalDate from,
            @Nullable LocalDate leftOn,
            boolean chargeRegistration) {}

    /**
     * Another level in the same year (never a change of class only).
     *
     * @param previousLevelId the level it replaces
     * @param feesFromMonth first day of the first month at the new prices, null = periods that start on or after
     *     {@code from} (AC-32, AC-34)
     * @param onceFeeIds fees charged once to add or correct (AC-33)
     */
    record LevelChange(
            Key key,
            UUID previousLevelId,
            UUID offeredLevelId,
            LocalDate from,
            @Nullable LocalDate feesFromMonth,
            Set<UUID> onceFeeIds) {}

    /** All in the same establishment and year. */
    void enrolled(Collection<Arrival> arrivals);

    void levelChanged(LevelChange change, PaidInstallments paid);

    /** Archived or moved: {@code lastDay} is the last day of the enrollment. */
    void ended(Key key, LocalDate lastDay, PaidInstallments paid);

    /** After the student moved to another family (F-102 AC-12). */
    void familyChanged(UUID studentId, UUID previousFamilyId);

    /**
     * Before enrollments are deleted: removes what was created automatically, or refuses.
     *
     * @param leftOn null = made by mistake: refused once something was added by hand or paid (AC-39, F-105 AC-34);
     *     otherwise a later year, or a place taken the same day, of a student who left on that day: never refused, what
     *     is paid stays (AC-37, F-105 AC-31)
     */
    void beforeRemoved(Collection<Key> keys, @Nullable LocalDate leftOn, PaidInstallments paid);
}
