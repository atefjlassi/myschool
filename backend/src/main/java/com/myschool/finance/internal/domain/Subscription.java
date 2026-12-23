package com.myschool.finance.internal.domain;

import com.myschool.shared.tenant.TenantAwareEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;
import java.time.LocalDate;
import java.util.UUID;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.jspecify.annotations.Nullable;

/** A student uses a service of the school, from a month to a month (F-104 AC-18). Whole periods are charged. */
@Entity
@Table(name = "subscription")
@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class Subscription extends TenantAwareEntity {

    @Column(name = "student_id", nullable = false, updatable = false)
    private UUID studentId;

    @Column(name = "establishment_id", nullable = false, updatable = false)
    private UUID establishmentId;

    @Column(name = "academic_year_id", nullable = false, updatable = false)
    private UUID academicYearId;

    @Column(name = "school_service_id", nullable = false, updatable = false)
    private UUID schoolServiceId;

    @Column(name = "from_month", nullable = false, updatable = false)
    private LocalDate fromMonth;

    /** Last month; null = until the end of the year. */
    @Column(name = "to_month")
    private LocalDate toMonth;

    /** At least one day in common with {@code from}..{@code to}; null = no end. */
    public boolean overlaps(LocalDate from, @Nullable LocalDate to) {
        return (toMonth == null || !lastDay(toMonth).isBefore(from)) && (to == null || !fromMonth.isAfter(to));
    }

    /** The same one with another last month, not saved. */
    public Subscription endingIn(LocalDate month) {
        return builder()
                .studentId(studentId)
                .establishmentId(establishmentId)
                .academicYearId(academicYearId)
                .schoolServiceId(schoolServiceId)
                .fromMonth(fromMonth)
                .toMonth(month)
                .build();
    }

    public static LocalDate lastDay(LocalDate month) {
        return month.withDayOfMonth(month.lengthOfMonth());
    }
}
