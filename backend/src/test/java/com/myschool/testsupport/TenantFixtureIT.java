package com.myschool.testsupport;

import static com.myschool.testsupport.TenantFixture.ORG_A;
import static com.myschool.testsupport.TenantFixture.ORG_B;
import static com.myschool.testsupport.TenantFixture.OWNER_A;
import static com.myschool.testsupport.TenantFixture.OWNER_B;
import static org.assertj.core.api.Assertions.assertThat;

import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.web.servlet.assertj.MockMvcTester;

/** AC-6: the harness itself provides two tenants, users in each, and "as tenant A / B" helpers. */
@TenantIsolationTest
@RequiredArgsConstructor
class TenantFixtureIT {

    private final TenantFixture fixture;
    private final JdbcClient jdbcClient;
    private final MockMvcTester mvc;

    @BeforeEach
    void setUp() {
        fixture.reset();
    }

    // AC-6
    @Test
    void reset_always_createsTwoTenantsWithTheirMemberships() {
        assertThat(fixture.asOwner(() -> fixture.owner()
                        .sql("SELECT tenant_id FROM membership")
                        .query(UUID.class)
                        .list()))
                .containsOnly(ORG_A, ORG_B)
                .hasSize(6);
    }

    // AC-6
    @Test
    void asTenant_tenantAThenB_eachSeesOnlyItsOwnRows() {
        assertThat(fixture.asTenant(ORG_A, OWNER_A, this::membershipTenants)).containsOnly(ORG_A);
        assertThat(fixture.asTenant(ORG_B, OWNER_B, this::membershipTenants)).containsOnly(ORG_B);
    }

    // AC-6
    @Test
    void bearer_ownerOfA_callsTenantEndpointAsA() {
        assertThat(mvc.get()
                        .uri(TenantProbeController.PATH)
                        .header(HttpHeaders.AUTHORIZATION, fixture.bearer(OWNER_A, ORG_A)))
                .hasStatus(HttpStatus.OK)
                .bodyJson()
                .extractingPath("$.tenantId")
                .isEqualTo(ORG_A.toString());
    }

    private java.util.List<UUID> membershipTenants() {
        return jdbcClient
                .sql("SELECT tenant_id FROM membership")
                .query(UUID.class)
                .list();
    }
}
