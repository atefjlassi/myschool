package com.myschool.student.internal.domain;

import com.myschool.shared.tenant.TenantAwareEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

/**
 * Matricule settings of the organization (F-102 design 3.4, AC-27): one row per tenant ({@code
 * UNIQUE (tenant_id)}), created lazily by {@link MatriculeSequencer}. {@code nextNumber} is advanced only by
 * the sequencer (under its row lock), never by the settings endpoint; its changes do not bump {@code
 * version}.
 */
@Entity
@Table(name = "student_numbering")
@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class StudentNumbering extends TenantAwareEntity {

    public static final String DEFAULT_PREFIX = "";
    public static final int DEFAULT_WIDTH = 5;

    /** 0-6 characters {@code [A-Z0-9-]}. */
    @Column(name = "prefix", nullable = false, length = 6)
    private String prefix;

    /** Minimum number of digits, 4-8. */
    @JdbcTypeCode(SqlTypes.SMALLINT)
    @Column(name = "width", nullable = false)
    private Integer width;

    @Column(name = "next_number", nullable = false, insertable = false, updatable = false)
    private Long nextNumber;
}
