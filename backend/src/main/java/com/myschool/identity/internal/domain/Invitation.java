package com.myschool.identity.internal.domain;

import com.myschool.shared.security.Role;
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

/**
 * Invitation of a person (by email) to a role in a tenant (F-004 AC-2..AC-6, ADR-0011). Tenant-owned,
 * RLS ({@code tenant_isolation} + read-only {@code invitation_token_read}). PII: {@code email} (never
 * logged or audited). Only the SHA-256 of the token is stored.
 */
@Entity
@Table(name = "invitation")
@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class Invitation extends TenantAwareEntity {

    /** Lowercase, trimmed. */
    @Column(name = "email", nullable = false, length = 320)
    private String email;

    @Enumerated(EnumType.STRING)
    @Column(name = "role", nullable = false, length = 20)
    private Role role;

    /** The school of the access; {@code null} = all schools. */
    @Column(name = "establishment_id")
    private UUID establishmentId;

    /** Who sent it last (F-107): must still be allowed to give this access when it is accepted. */
    @Column(name = "sent_by")
    private UUID sentBy;

    /** {@code fr} or {@code ar}: email language and Keycloak user locale. */
    @Column(name = "language", nullable = false, length = 2)
    private String language;

    /** Lowercase hex SHA-256 of the raw token. */
    @Column(name = "token_hash", nullable = false, length = 64)
    private String tokenHash;

    @Enumerated(EnumType.STRING)
    @Column(name = "status", nullable = false, length = 20)
    private InvitationStatus status;

    @Column(name = "expires_at", nullable = false)
    private Instant expiresAt;

    @Column(name = "sent_count", nullable = false)
    private Integer sentCount;

    @Column(name = "last_sent_at", nullable = false)
    private Instant lastSentAt;

    @Column(name = "account_email_sent_at")
    private Instant accountEmailSentAt;

    @Column(name = "accepted_at")
    private Instant acceptedAt;

    @Column(name = "accepted_by")
    private UUID acceptedBy;

    @Column(name = "revoked_at")
    private Instant revokedAt;

    @Column(name = "revoked_by")
    private UUID revokedBy;

    public boolean isExpired(Instant now) {
        return status == InvitationStatus.PENDING && !expiresAt.isAfter(now);
    }
}
