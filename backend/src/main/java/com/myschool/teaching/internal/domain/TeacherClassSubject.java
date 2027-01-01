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

/** One subject that a teacher gives in one of their classes (F-201, ADR-0031). Closed with a date, never deleted. */
@Entity
@Table(name = "teacher_class_subject")
@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class TeacherClassSubject extends TenantAwareEntity {

    @Column(name = "teacher_class_id", nullable = false, updatable = false)
    private UUID teacherClassId;

    @Column(name = "school_class_id", nullable = false, updatable = false)
    private UUID schoolClassId;

    @Column(name = "offered_level_id", nullable = false, updatable = false)
    private UUID offeredLevelId;

    @Column(name = "level_subject_id", nullable = false, updatable = false)
    private UUID levelSubjectId;

    @Column(name = "from_date", nullable = false, updatable = false)
    private LocalDate fromDate;

    /** Last day; null while the teacher gives it. Written by {@code TeacherSubjectLinks}. */
    @Column(name = "to_date", insertable = false, updatable = false)
    private LocalDate toDate;
}
