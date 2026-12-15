package com.myschool.shared.tenant;

import static com.myschool.testsupport.TenantFixture.MEMBERSHIP_OWNER_B;
import static com.myschool.testsupport.TenantFixture.MEMBERSHIP_TEACHER_B;
import static com.myschool.testsupport.TenantFixture.ORG_A;
import static com.myschool.testsupport.TenantFixture.ORG_B;
import static com.myschool.testsupport.TenantFixture.OWNER_A;
import static com.myschool.testsupport.TenantFixture.SECRETARY_B;
import static com.myschool.testsupport.TenantFixture.TEACHER_AB;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.myschool.testsupport.TenantFixture;
import com.myschool.testsupport.TenantIsolationTest;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * AC-4 RLS proof: native SQL with NO tenant filter (Hibernate bypassed entirely), as the app role.
 * Only PostgreSQL row-level security stands between tenants here.
 */
@TenantIsolationTest
@RequiredArgsConstructor
class MembershipRlsIT {

    private final TenantFixture fixture;
    private final JdbcClient jdbcClient;

    @BeforeEach
    void setUp() {
        fixture.reset();
    }

    // AC-4
    @Test
    void nativeSelectAll_asTenantA_returnsOnlyTenantA() {
        List<UUID> tenants = fixture.asTenant(ORG_A, OWNER_A, this::allMembershipTenants);

        assertThat(tenants).hasSize(2).containsOnly(ORG_A);
    }

    // AC-4: fail closed; and the empty setting must not raise ''::uuid errors (NULLIF)
    @Test
    void nativeSelectAll_noScope_returnsNoRows() {
        assertThat(fixture.withoutScope(this::allMembershipTenants)).isEmpty();
    }

    // AC-4: WITH CHECK blocks writing into another tenant
    @Test
    void insert_tenantBRowWhileInTenantA_failsWithCheck() {
        assertThatThrownBy(() -> fixture.asTenant(
                        ORG_A,
                        OWNER_A,
                        () -> jdbcClient
                                .sql("INSERT INTO membership (tenant_id, user_id, role) VALUES (?, ?, 'DIRECTOR')")
                                .params(ORG_B, OWNER_A.id())
                                .update()))
                .isInstanceOf(DataAccessException.class)
                .rootCause()
                .hasMessageContaining("row-level security");
    }

    // AC-4: no scope = no tenant = inserts fail too
    @Test
    void insert_noScope_failsWithCheck() {
        assertThatThrownBy(() -> fixture.withoutScope(() -> jdbcClient
                        .sql("INSERT INTO membership (tenant_id, user_id, role) VALUES (?, ?, 'DIRECTOR')")
                        .params(ORG_A, OWNER_A.id())
                        .update()))
                .isInstanceOf(DataAccessException.class)
                .rootCause()
                .hasMessageContaining("row-level security");
    }

    // AC-4: tenant B rows cannot be changed from tenant A
    @Test
    void updateAndDelete_tenantBRowWhileInTenantA_affectNothing() {
        int updated = fixture.asTenant(
                ORG_A,
                OWNER_A,
                () -> jdbcClient
                        .sql("UPDATE membership SET status = 'REVOKED' WHERE id = ?")
                        .param(MEMBERSHIP_OWNER_B)
                        .update());
        int deleted = fixture.asTenant(
                ORG_A,
                OWNER_A,
                () -> jdbcClient
                        .sql("DELETE FROM membership WHERE tenant_id = ?")
                        .param(ORG_B)
                        .update());

        assertThat(updated).isZero();
        assertThat(deleted).isZero();
        assertThat(fixture.asOwner(() -> fixture.owner()
                        .sql("SELECT count(*) FROM membership WHERE tenant_id = ? AND status = 'ACTIVE'")
                        .param(ORG_B)
                        .query(Long.class)
                        .single()))
                .isEqualTo(3L);
    }

    // ADR-0009 section 4: self-read shows the user's own rows in every tenant, nobody else's
    @Test
    void selfRead_teacherWithoutTenant_seesOnlyOwnRowsInBothTenants() {
        List<UUID> users = fixture.asUserWithoutTenant(
                TEACHER_AB,
                () -> jdbcClient
                        .sql("SELECT user_id FROM membership")
                        .query(UUID.class)
                        .list());
        List<UUID> tenants = fixture.asUserWithoutTenant(TEACHER_AB, this::allMembershipTenants);

        assertThat(users).hasSize(2).containsOnly(TEACHER_AB.id());
        assertThat(tenants).containsExactlyInAnyOrder(ORG_A, ORG_B);
    }

    // ADR-0009 section 4: self-read is read-only
    @Test
    void selfRead_ownRowInOtherTenant_cannotBeUpdatedDeletedOrInserted() {
        int updated = fixture.asTenant(
                ORG_A,
                TEACHER_AB,
                () -> jdbcClient
                        .sql("UPDATE membership SET role = 'DIRECTOR' WHERE id = ?")
                        .param(MEMBERSHIP_TEACHER_B)
                        .update());
        int deleted = fixture.asUserWithoutTenant(
                TEACHER_AB,
                () -> jdbcClient
                        .sql("DELETE FROM membership WHERE user_id = ?")
                        .param(TEACHER_AB.id())
                        .update());

        assertThat(updated).isZero();
        assertThat(deleted).isZero();
        assertThatThrownBy(() -> fixture.asUserWithoutTenant(
                        TEACHER_AB,
                        () -> jdbcClient
                                .sql("INSERT INTO membership (tenant_id, user_id, role) VALUES (?, ?, 'OWNER')")
                                .params(ORG_B, TEACHER_AB.id())
                                .update()))
                .isInstanceOf(DataAccessException.class)
                .rootCause()
                .hasMessageContaining("row-level security");
    }

    // ADR-0009 section 4, pinned behaviour: membership_self_read is OR'ed with tenant_isolation, so inside
    // tenant A an unfiltered native SELECT also returns the caller's OWN rows in other tenants (never
    // anybody else's). Hence the backend/CLAUDE.md rule: native queries on membership filter tenant_id.
    @Test
    void nativeSelectAll_memberOfTwoTenantsInTenantA_returnsTenantARowsPlusOwnRowsElsewhere() {
        List<Map<String, Object>> rows = fixture.asTenant(
                ORG_A,
                TEACHER_AB,
                () -> jdbcClient.sql("SELECT * FROM membership").query().listOfRows());

        assertThat(rows).filteredOn(row -> ORG_A.equals(row.get("tenant_id"))).hasSize(2);
        assertThat(rows)
                .filteredOn(row -> !ORG_A.equals(row.get("tenant_id")))
                .singleElement()
                .satisfies(row -> {
                    assertThat(row).containsEntry("tenant_id", ORG_B);
                    assertThat(row).containsEntry("user_id", TEACHER_AB.id());
                });
        // filtering tenant_id explicitly (the rule) gives tenant A only
        assertThat(fixture.asTenant(
                        ORG_A,
                        TEACHER_AB,
                        () -> jdbcClient
                                .sql("SELECT tenant_id FROM membership WHERE tenant_id = ?")
                                .param(ORG_A)
                                .query(UUID.class)
                                .list()))
                .hasSize(2)
                .containsOnly(ORG_A);
    }

    // tenant B member in tenant B sees B rows plus nothing of A
    @Test
    void nativeSelectAll_asTenantB_returnsOnlyTenantB() {
        assertThat(fixture.asTenant(ORG_B, SECRETARY_B, this::allMembershipTenants))
                .hasSize(3)
                .containsOnly(ORG_B);
    }

    private List<UUID> allMembershipTenants() {
        return jdbcClient
                .sql("SELECT * FROM membership")
                .query((rs, n) -> rs.getObject("tenant_id", UUID.class))
                .list();
    }
}
