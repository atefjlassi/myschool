package com.myschool.identity.internal.domain;

import static com.myschool.testsupport.TenantFixture.MEMBERSHIP_OWNER_A;
import static com.myschool.testsupport.TenantFixture.ORG_A;
import static com.myschool.testsupport.TenantFixture.ORG_B;
import static com.myschool.testsupport.TenantFixture.OWNER_A;
import static com.myschool.testsupport.TenantFixture.OWNER_B;
import static org.assertj.core.api.Assertions.assertThat;

import com.myschool.shared.security.Role;
import com.myschool.testsupport.TenantFixture;
import com.myschool.testsupport.TenantIsolationTest;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** AC-1 + tenant isolation of the membership repository (Hibernate @TenantId and RLS). */
@TenantIsolationTest
@RequiredArgsConstructor
class MembershipRepositoryIT {

    private final TenantFixture fixture;
    private final MembershipRepository membershipRepository;

    @BeforeEach
    void setUp() {
        fixture.reset();
    }

    // AC-1: the tenant comes from the scope (JWT claim), stamped by Hibernate; audit fields filled
    @Test
    void save_inTenantA_stampsTenantA() {
        Membership saved = fixture.asTenant(
                ORG_A,
                OWNER_A,
                () -> membershipRepository.save(Membership.builder()
                        // F-006: a second role in A for a staff account of A (OWNER_B would break ADR-0013)
                        .userId(TenantFixture.TEACHER_A.id())
                        .role(Role.DIRECTOR)
                        .status(MembershipStatus.ACTIVE)
                        .build()));

        assertThat(saved.getTenantId()).isEqualTo(ORG_A);
        Map<String, Object> row = fixture.asOwner(() -> fixture.owner()
                .sql("SELECT tenant_id, created_by, version FROM membership WHERE id = ?")
                .param(saved.getId())
                .query()
                .singleRow());
        assertThat(row)
                .containsEntry("tenant_id", ORG_A)
                .containsEntry("created_by", OWNER_A.id())
                .containsEntry("version", 0L);
        assertThat(saved.getId().version()).as("UUIDv7").isEqualTo(7);
    }

    // tenant isolation: data of tenant A is invisible from tenant B
    @Test
    void findAll_asTenantB_doesNotSeeTenantA() {
        List<Membership> asB = fixture.asTenant(ORG_B, OWNER_B, () -> membershipRepository.findAll());

        assertThat(asB).isNotEmpty().allSatisfy(m -> assertThat(m.getTenantId()).isEqualTo(ORG_B));
        assertThat(asB).extracting(Membership::getId).doesNotContain(MEMBERSHIP_OWNER_A);
    }

    // tenant isolation
    @Test
    void findById_tenantARowAsTenantB_isEmpty() {
        assertThat(fixture.asTenant(ORG_B, OWNER_B, () -> membershipRepository.findById(MEMBERSHIP_OWNER_A)))
                .isEmpty();
        assertThat(fixture.asTenant(ORG_A, OWNER_A, () -> membershipRepository.findById(MEMBERSHIP_OWNER_A)))
                .isPresent();
    }

    // fail closed: no scope, no rows
    @Test
    void findAll_noScope_isEmpty() {
        assertThat(fixture.withoutScope(() -> membershipRepository.findAll())).isEmpty();
    }

    // the derived query is tenant-restricted too
    @Test
    void findByUserId_userOfBothTenantsAsA_returnsOnlyTenantA() {
        List<UUID> tenants = fixture.asTenant(
                ORG_A,
                OWNER_A,
                () -> membershipRepository.findByUserId(TenantFixture.PARENT_AB.id()).stream()
                        .map(Membership::getTenantId)
                        .toList());

        assertThat(tenants).containsExactly(ORG_A);
    }
}
