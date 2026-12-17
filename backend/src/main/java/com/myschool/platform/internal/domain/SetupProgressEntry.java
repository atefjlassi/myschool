package com.myschool.platform.internal.domain;

import com.myschool.platform.SetupStep;
import com.myschool.shared.tenant.TenantAwareEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

/** One completed setup step (F-101 design 3.7); {@code establishmentId} null for organization steps. */
@Entity
@Table(name = "setup_progress")
@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class SetupProgressEntry extends TenantAwareEntity {

    @Column(name = "establishment_id", updatable = false)
    private UUID establishmentId;

    @Enumerated(EnumType.STRING)
    @Column(name = "step", nullable = false, length = 20, updatable = false)
    private SetupStep step;

    @Column(name = "completed_at", nullable = false)
    private Instant completedAt;

    /** app_user.id */
    @Column(name = "completed_by")
    private UUID completedBy;
}
