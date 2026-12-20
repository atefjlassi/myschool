package com.myschool.identity.internal.service;

import static com.myschool.testsupport.TenantFixture.DIRECTOR_A1;
import static com.myschool.testsupport.TenantFixture.MEMBERSHIP_TEACHER_A;
import static com.myschool.testsupport.TenantFixture.ORG_A;
import static com.myschool.testsupport.TenantFixture.ORG_B;
import static com.myschool.testsupport.TenantFixture.OWNER_A;
import static com.myschool.testsupport.TenantFixture.OWNER_B;
import static com.myschool.testsupport.TenantFixture.PARENT_AB;
import static com.myschool.testsupport.TenantFixture.SECRETARY_B;
import static com.myschool.testsupport.TenantFixture.TEACHER_A;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.myschool.identity.StaffDirectory;
import com.myschool.identity.StaffMember;
import com.myschool.shared.security.Role;
import com.myschool.shared.tenant.TenantMissingException;
import com.myschool.testsupport.TenantFixture;
import com.myschool.testsupport.TenantIsolationTest;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/**
 * F-102 design 1 / AC-33 (Gate 2 Q3): {@link StaffDirectory} describes users that have or had a membership in
 * the current tenant, with their current staff roles; users of other tenants and unknown ids are absent.
 */
@TenantIsolationTest
@RequiredArgsConstructor
class StaffDirectoryIT {

    private final TenantFixture fixture;
    private final StaffDirectory staffDirectory;

    @BeforeEach
    void setUp() {
        fixture.reset();
        fixture.withEstablishments();
    }

    // AC-33: display names and current roles; a family-only member has no staff role
    @Test
    void describe_tenantMembers_namesAndCurrentStaffRoles() {
        Map<UUID, StaffMember> members = describeInA(List.of(OWNER_A.id(), DIRECTOR_A1.id(), PARENT_AB.id()));

        assertThat(members.get(OWNER_A.id())).isEqualTo(new StaffMember(OWNER_A.id(), "Owner A", Set.of(Role.OWNER)));
        assertThat(members.get(DIRECTOR_A1.id()).roles()).containsExactly(Role.DIRECTOR);
        assertThat(members.get(PARENT_AB.id()).roles()).isEmpty();
    }

    // G11: a revoked member keeps a name (row exists) but no current role
    @Test
    void describe_revokedMember_nameWithoutRoles() {
        fixture.revokeMembership(MEMBERSHIP_TEACHER_A);

        assertThat(describeInA(List.of(TEACHER_A.id())).get(TEACHER_A.id()))
                .isEqualTo(new StaffMember(TEACHER_A.id(), "Teacher A", Set.of()));
    }

    // AC-29: other tenants' users and unknown ids are not described (UI: former staff)
    @Test
    void describe_otherTenantOrUnknown_absent() {
        assertThat(describeInA(List.of(OWNER_B.id(), SECRETARY_B.id(), UUID.randomUUID())))
                .isEmpty();
        assertThat(fixture.asTenant(ORG_B, OWNER_B, () -> staffDirectory.describe(List.of(OWNER_A.id()))))
                .isEmpty();
        assertThat(describeInA(List.of())).isEmpty();
    }

    // design 1: current tenant only
    @Test
    void describe_noTenant_refused() {
        assertThatThrownBy(() ->
                        fixture.asUserWithoutTenant(OWNER_A, () -> staffDirectory.describe(List.of(OWNER_A.id()))))
                .isInstanceOf(TenantMissingException.class);
    }

    private Map<UUID, StaffMember> describeInA(List<UUID> ids) {
        return fixture.asTenant(ORG_A, OWNER_A, () -> staffDirectory.describe(ids));
    }
}
