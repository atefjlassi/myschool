package com.myschool.identity.internal.invitation;

import com.myschool.identity.internal.domain.InvitationStatus;
import com.myschool.identity.internal.domain.Role;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.Optional;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.jspecify.annotations.Nullable;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * Finds an invitation by its raw token without knowing the tenant (F-004 design 2.3, ADR-0011): sets
 * {@code app.invitation_token_hash} transaction-locally, which the read-only {@code
 * invitation_token_read} policy matches, and filters {@code token_hash} explicitly too. The only class
 * allowed to name that setting ({@code InvitationTokenSettingArchTest}). Nothing is written.
 */
@Component
@RequiredArgsConstructor
class InvitationTokenLookup {

    private static final String BIND_TOKEN_HASH = "SELECT set_config('app.invitation_token_hash', :hash, true)";
    private static final String FIND = """
            SELECT id, tenant_id, email, role, language, status, expires_at, account_email_sent_at, accepted_by
              FROM invitation
             WHERE token_hash = :hash
            """;

    private final JdbcClient jdbcClient;

    /** Empty for a malformed or unknown token (uniform 404 for callers). */
    @Transactional(readOnly = true)
    public Optional<TokenMatch> find(String rawToken) {
        if (!InvitationTokens.isWellFormed(rawToken)) {
            return Optional.empty();
        }
        String hash = InvitationTokens.hash(rawToken);
        jdbcClient.sql(BIND_TOKEN_HASH).param("hash", hash).query().singleValue();
        return jdbcClient
                .sql(FIND)
                .param("hash", hash)
                .query((rs, n) -> new TokenMatch(
                        rs.getObject("id", UUID.class),
                        rs.getObject("tenant_id", UUID.class),
                        rs.getString("email"),
                        Role.valueOf(rs.getString("role")),
                        rs.getString("language"),
                        InvitationStatus.valueOf(rs.getString("status")),
                        rs.getTimestamp("expires_at").toInstant(),
                        instant(rs.getTimestamp("account_email_sent_at")),
                        rs.getObject("accepted_by", UUID.class)))
                .optional();
    }

    private static @Nullable Instant instant(@Nullable Timestamp timestamp) {
        return timestamp == null ? null : timestamp.toInstant();
    }

    /** An invitation found by token. {@code email} is personal data: not in {@link #toString()}. */
    record TokenMatch(
            UUID id,
            UUID tenantId,
            String email,
            Role role,
            String language,
            InvitationStatus status,
            Instant expiresAt,
            @Nullable Instant accountEmailSentAt,
            @Nullable UUID acceptedBy) {

        boolean isExpired(Instant now) {
            return status == InvitationStatus.PENDING && !expiresAt.isAfter(now);
        }

        @Override
        public String toString() {
            return "TokenMatch[id=" + id + ", tenantId=" + tenantId + ", status=" + status + "]";
        }
    }
}
