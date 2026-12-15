package com.myschool.identity.internal.invitation;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.HashSet;
import java.util.Set;
import org.junit.jupiter.api.Test;

/** F-004 design 6.6: 256-bit base64url tokens, stored as lowercase hex SHA-256 only. */
class InvitationTokensTest {

    @Test
    void generate_always_43CharBase64UrlAndUnique() {
        Set<String> tokens = new HashSet<>();
        for (int i = 0; i < 100; i++) {
            String token = InvitationTokens.generate();
            assertThat(InvitationTokens.isWellFormed(token)).isTrue();
            tokens.add(token);
        }
        assertThat(tokens).hasSize(100);
    }

    // the dev seed token and its documented hash
    @Test
    void hash_knownToken_lowercaseHexSha256() {
        assertThat(InvitationTokens.hash("dev-only-invitation-token-el-amal-owner-b00"))
                .isEqualTo("a2cc54e1a94e2fa01a4553bc59184c8badcf51922b5c0ecd22ce55c63da992ef");
    }

    @Test
    void isWellFormed_otherShapes_false() {
        assertThat(InvitationTokens.isWellFormed(null)).isFalse();
        assertThat(InvitationTokens.isWellFormed("a".repeat(42))).isFalse();
        assertThat(InvitationTokens.isWellFormed("a".repeat(42) + "=")).isFalse();
        assertThat(InvitationTokens.isWellFormed("a".repeat(42) + "/")).isFalse();
    }
}
