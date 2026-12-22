package com.myschool.student.internal.domain;

import com.myschool.shared.tenant.TenantAwareEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

/** A saved import of students (F-109 AC-11, AC-12). Families and students point to it. */
@Entity
@Table(name = "student_import")
@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class StudentImport extends TenantAwareEntity {

    @Column(name = "establishment_id", nullable = false, updatable = false)
    private UUID establishmentId;

    @Column(name = "file_name", nullable = false, updatable = false, length = 200)
    private String fileName;

    @Column(name = "student_count", nullable = false, updatable = false)
    private int studentCount;

    @Column(name = "new_family_count", nullable = false, updatable = false)
    private int newFamilyCount;

    @Column(name = "joined_family_count", nullable = false, updatable = false)
    private int joinedFamilyCount;

    @Column(name = "without_phone_count", nullable = false, updatable = false)
    private int withoutPhoneCount;

    @Column(name = "with_enrollment", nullable = false, updatable = false)
    private boolean withEnrollment;

    @Column(name = "undone_at")
    private Instant undoneAt;

    @Column(name = "undone_by")
    private UUID undoneBy;
}
