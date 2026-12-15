package com.myschool.shared.tenant;

import static com.myschool.testsupport.TenantFixture.ORG_A;
import static com.myschool.testsupport.TenantFixture.ORG_B;
import static com.myschool.testsupport.TenantFixture.OWNER_A;
import static com.myschool.testsupport.TenantFixture.OWNER_B;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.myschool.identity.internal.domain.Invitation;
import com.myschool.identity.internal.domain.InvitationRepository;
import com.myschool.testsupport.InvitationFixture;
import com.myschool.testsupport.TenantFixture;
import com.myschool.testsupport.TenantIsolationTest;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * F-004 tenant isolation of {@code invitation} (ADR-0002/0009/0011): tenant A never sees B's rows
 * (native and JPA), {@code WITH CHECK} blocks writes into B, and the token policy exposes exactly the
 * token's row, read-only.
 */
@TenantIsolationTest
@RequiredArgsConstructor
class InvitationRlsIT {

    private final TenantFixture fixture;
    private final JdbcClient jdbcClient;
    private final InvitationRepository invitationRepository;

    private InvitationFixture.Created inA;
    private InvitationFixture.Created inB;

    @BeforeEach
    void setUp() {
        fixture.reset();
        inA = InvitationFixture.pending(fixture, ORG_A, "a@example.tn", "fr");
        inB = InvitationFixture.pending(fixture, ORG_B, "b@example.tn", "fr");
    }

    // tenant isolation: native SQL without a tenant filter only returns tenant A's rows
    @Test
    void nativeSelect_asTenantA_onlyTenantARows() {
        assertThat(fixture.asTenant(
                        ORG_A,
                        OWNER_A,
                        () -> jdbcClient
                                .sql("SELECT tenant_id FROM invitation")
                                .query(UUID.class)
                                .list()))
                .containsExactly(ORG_A);
    }

    // tenant isolation: JPA repository in tenant B never returns A's invitation
    @Test
    void repository_asTenantB_doesNotSeeTenantA() {
        assertThat(fixture.asTenant(
                        ORG_B,
                        OWNER_B,
                        () -> invitationRepository.findAll().stream()
                                .map(Invitation::getId)
                                .toList()))
                .containsExactly(inB.id());
        assertThat(fixture.asTenant(ORG_B, OWNER_B, () -> invitationRepository.findById(inA.id())))
                .isEmpty();
    }

    // WITH CHECK: an insert into B from A's scope fails
    @Test
    void insert_intoTenantBFromTenantA_rejectedByRls() {
        assertThatThrownBy(() -> fixture.asTenant(
                        ORG_A,
                        OWNER_A,
                        () -> jdbcClient
                                .sql("INSERT INTO invitation (tenant_id, email, role, language, token_hash, expires_at,"
                                        + " last_sent_at) VALUES (?, 'x@example.tn', 'OWNER', 'fr', ?, now(), now())")
                                .params(ORG_B, InvitationFixture.hash("x"))
                                .update()))
                .hasStackTraceContaining("row-level security");
    }

    // ADR-0011: without tenant, the token setting exposes exactly one row, and only for reading
    @Test
    void tokenPolicy_withoutTenant_exposesOnlyThatRowReadOnly() {
        // the test binds the setting itself: production code may only do it in InvitationTokenLookup
        String setting = "app.invitation" + "_token_hash";
        int[] visibleAndUpdated = fixture.withoutScope(() -> {
            jdbcClient
                    .sql("SELECT set_config('" + setting + "', ?, true)")
                    .param(InvitationFixture.hash(inA.token()))
                    .query()
                    .singleValue();
            int visible = jdbcClient
                    .sql("SELECT count(*) FROM invitation")
                    .query(Integer.class)
                    .single();
            int updated = jdbcClient
                    .sql("UPDATE invitation SET language = 'ar' WHERE id = ?")
                    .param(inA.id())
                    .update();
            return new int[] {visible, updated};
        });

        assertThat(visibleAndUpdated).containsExactly(1, 0);
        assertThat(fixture.withoutScope(() -> jdbcClient
                        .sql("SELECT count(*) FROM invitation")
                        .query(Integer.class)
                        .single()))
                .isZero();
    }
}
