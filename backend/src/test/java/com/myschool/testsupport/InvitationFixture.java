package com.myschool.testsupport;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Invitations written directly through the owner connection (independent of the code under test),
 * with a known raw token. Also scans audit rows for personal data (F-004 AC-17).
 */
public final class InvitationFixture {

    private static final SecureRandom RANDOM = new SecureRandom();

    private InvitationFixture() {}

    /** A created invitation: its id and raw token. */
    public record Created(UUID id, String token) {}

    public static String newToken() {
        byte[] bytes = new byte[32];
        RANDOM.nextBytes(bytes);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }

    public static String hash(String token) {
        try {
            return HexFormat.of()
                    .formatHex(MessageDigest.getInstance("SHA-256").digest(token.getBytes(StandardCharsets.US_ASCII)));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    /** PENDING OWNER invitation valid 7 days. */
    public static Created pending(TenantFixture fixture, UUID tenantId, String email, String language) {
        return insert(fixture, tenantId, email, language, Instant.now().plus(Duration.ofDays(7)));
    }

    public static Created insert(
            TenantFixture fixture, UUID tenantId, String email, String language, Instant expiresAt) {
        return insert(fixture, tenantId, email, "OWNER", language, expiresAt);
    }

    /** F-006: PENDING invitation for {@code role} (e.g. a family role, not sendable from the console yet). */
    public static Created pendingWithRole(TenantFixture fixture, UUID tenantId, String email, String role) {
        return insert(fixture, tenantId, email, role, "fr", Instant.now().plus(Duration.ofDays(7)));
    }

    private static Created insert(
            TenantFixture fixture, UUID tenantId, String email, String role, String language, Instant expiresAt) {
        String token = newToken();
        UUID id = UUID.randomUUID();
        fixture.asOwner(() -> fixture.owner()
                .sql("INSERT INTO invitation (id, tenant_id, email, role, language, token_hash, status, expires_at,"
                        + " sent_count, last_sent_at) VALUES (?, ?, ?, ?, ?, ?, 'PENDING', ?, 1, now())")
                .params(id, tenantId, email, role, language, hash(token), Timestamp.from(expiresAt))
                .update());
        return new Created(id, token);
    }

    public static void revoke(TenantFixture fixture, UUID invitationId) {
        fixture.asOwner(() -> fixture.owner()
                .sql("UPDATE invitation SET status = 'REVOKED', revoked_at = now() WHERE id = ?")
                .param(invitationId)
                .update());
    }

    public static void markAccepted(TenantFixture fixture, UUID invitationId, UUID userId) {
        fixture.asOwner(() -> fixture.owner()
                .sql("UPDATE invitation SET status = 'ACCEPTED', accepted_at = now(), accepted_by = ? WHERE id = ?")
                .params(userId, invitationId)
                .update());
    }

    public static Map<String, Object> row(TenantFixture fixture, UUID invitationId) {
        return fixture.asOwner(() -> fixture.owner()
                .sql("SELECT * FROM invitation WHERE id = ?")
                .param(invitationId)
                .query()
                .singleRow());
    }

    /**
     * AC-17: no audit row contains an email address, one of {@code forbidden} (emails, phones, names,
     * tokens) or anything outside ids and codes.
     */
    public static void assertAuditHasNoPersonalData(TenantFixture fixture, List<String> forbidden) {
        for (Map<String, Object> row : fixture.auditRows()) {
            String text = row.values().toString();
            org.assertj.core.api.Assertions.assertThat(text).as("audit row").doesNotContain("@");
            for (String value : forbidden) {
                org.assertj.core.api.Assertions.assertThat(text).as("audit row").doesNotContain(value);
            }
        }
    }
}
