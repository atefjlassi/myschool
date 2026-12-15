package com.myschool.platform;

import static com.myschool.testsupport.TenantFixture.ORG_A;
import static com.myschool.testsupport.TenantFixture.ORG_A_NAME_AR;
import static com.myschool.testsupport.TenantFixture.ORG_A_NAME_FR;
import static com.myschool.testsupport.TenantFixture.ORG_B;
import static com.myschool.testsupport.TenantFixture.ORG_B_NAME_FR;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.myschool.testsupport.TenantFixture;
import com.myschool.testsupport.TenantIsolationTest;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.dao.DataIntegrityViolationException;

/** AC-12: minimal organization table and the platform module's public API. */
@TenantIsolationTest
@RequiredArgsConstructor
class OrganizationApiIT {

    private final TenantFixture fixture;
    private final OrganizationApi organizationApi;

    @BeforeEach
    void setUp() {
        fixture.reset();
    }

    // AC-12
    @Test
    void findSummaries_requestedIds_returnsOnlyThoseSortedByLegalNameFr() {
        List<OrganizationSummary> summaries = organizationApi.findSummaries(List.of(ORG_B, ORG_A, UUID.randomUUID()));

        assertThat(summaries)
                .containsExactly(
                        new OrganizationSummary(ORG_A, ORG_A_NAME_FR, ORG_A_NAME_AR, OrganizationStatus.ACTIVE),
                        new OrganizationSummary(ORG_B, ORG_B_NAME_FR, null, OrganizationStatus.ACTIVE));
    }

    @Test
    void findSummaries_noIds_returnsEmpty() {
        assertThat(organizationApi.findSummaries(List.of())).isEmpty();
    }

    // AC-12: status is constrained; default TRIAL
    @Test
    void organization_insertWithoutStatus_defaultsToTrial() {
        UUID id = UUID.randomUUID();
        fixture.asOwner(() -> fixture.owner()
                .sql("INSERT INTO organization (id, slug, legal_name_fr, phone, plan_max_students, plan_expires_on)"
                        + " VALUES (?, 'ecole-delta', 'École Delta', '+21671000000', 10, DATE '2027-01-01')")
                .param(id)
                .update());

        assertThat(organizationApi.findSummaries(List.of(id)))
                .singleElement()
                .extracting(OrganizationSummary::status)
                .isEqualTo(OrganizationStatus.TRIAL);
    }

    // the Hibernate tenant sentinels can never be organization ids
    @ParameterizedTest
    @ValueSource(strings = {"00000000-0000-0000-0000-000000000000", "ffffffff-ffff-ffff-ffff-ffffffffffff"})
    void organization_insertSentinelId_rejected(String sentinel) {
        assertThatThrownBy(() -> fixture.asOwner(() -> fixture.owner()
                        .sql("INSERT INTO organization (id, slug, legal_name_fr, phone, plan_max_students,"
                                + " plan_expires_on) VALUES (?::uuid, 'sentinel', 'Sentinel', '+21671000000', 10,"
                                + " DATE '2027-01-01')")
                        .param(sentinel)
                        .update()))
                .isInstanceOf(DataIntegrityViolationException.class)
                .rootCause()
                .hasMessageContaining("ck_organization_id_not_tenant_sentinel");
    }
}
