package com.myschool.teaching.internal.domain;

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

/** One teacher in one class, from one day to another (F-111). Closed with a date, never deleted. */
@Entity
@Table(name = "teacher_class")
@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class TeacherClass extends TenantAwareEntity {

    @Column(name = "user_id", nullable = false, updatable = false)
    private UUID userId;

    @Column(name = "establishment_id", nullable = false, updatable = false)
    private UUID establishmentId;

    @Column(name = "academic_year_id", nullable = false, updatable = false)
    private UUID academicYearId;

    @Column(name = "school_class_id", nullable = false, updatable = false)
    private UUID schoolClassId;

    @Column(name = "from_date", nullable = false, updatable = false)
    private LocalDate fromDate;

    /** Last day; null while the teacher has the class. Written by {@code TeacherClassLinks.close}. */
    @Column(name = "to_date", insertable = false, updatable = false)
    private LocalDate toDate;
}
