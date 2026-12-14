package com.myschool.platform;

import static com.myschool.testsupport.TenantFixture.ORG_A;
import static com.myschool.testsupport.TenantFixture.ORG_A_NAME_AR;
import static com.myschool.testsupport.TenantFixture.ORG_A_NAME_FR;
import static com.myschool.testsupport.TenantFixture.ORG_B;
import static com.myschool.testsupport.TenantFixture.ORG_B_NAME_FR;
import static org.assertj.core.api.Assertions.assertThat;

import com.myschool.testsupport.TenantFixture;
import com.myschool.testsupport.TenantIsolationTest;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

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
                .sql("INSERT INTO organization (id, legal_name_fr) VALUES (?, 'École Delta')")
                .param(id)
                .update());

        assertThat(organizationApi.findSummaries(List.of(id)))
                .singleElement()
                .extracting(OrganizationSummary::status)
                .isEqualTo(OrganizationStatus.TRIAL);
    }
}
