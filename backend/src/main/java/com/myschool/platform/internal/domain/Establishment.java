package com.myschool.platform.internal.domain;

import com.myschool.platform.Cycle;
import com.myschool.shared.tenant.TenantAwareEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Table;
import java.util.ArrayList;
import java.util.List;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

/**
 * An establishment of the organization (F-101 design 3.2). Tenant-owned, RLS. PII (never logged or
 * audited): {@code phone}, {@code directorNameFr/Ar}.
 */
@Entity
@Table(name = "establishment")
@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class Establishment extends TenantAwareEntity {

    @Column(name = "name_fr", nullable = false, length = 200)
    private String nameFr;

    @Column(name = "name_ar", length = 200)
    private String nameAr;

    /** Sorted, distinct; {@code VARCHAR(20)[]}. */
    @Builder.Default
    @Enumerated(EnumType.STRING)
    @JdbcTypeCode(SqlTypes.ARRAY)
    @Column(name = "cycles", nullable = false, columnDefinition = "varchar(20)[]")
    private List<Cycle> cycles = new ArrayList<>();

    @Column(name = "address_fr", length = 300)
    private String addressFr;

    @Column(name = "address_ar", length = 300)
    private String addressAr;

    /** E.164. */
    @Column(name = "phone", length = 16)
    private String phone;

    @Column(name = "director_name_fr", length = 200)
    private String directorNameFr;

    @Column(name = "director_name_ar", length = 200)
    private String directorNameAr;

    @Column(name = "authorization_number", length = 50)
    private String authorizationNumber;
}
