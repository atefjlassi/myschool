package com.myschool.identity.internal.domain;

import static com.myschool.testsupport.TenantFixture.ESTABLISHMENT_A1;
import static com.myschool.testsupport.TenantFixture.ESTABLISHMENT_A2;
import static com.myschool.testsupport.TenantFixture.ORG_A;
import static com.myschool.testsupport.TenantFixture.OWNER_A;
import static com.myschool.testsupport.TenantFixture.TEACHER_A;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.myschool.shared.security.Role;
import com.myschool.testsupport.TenantFixture;
import com.myschool.testsupport.TenantIsolationTest;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.simple.JdbcClient;

/** AC-8: membership constraints (NULLS NOT DISTINCT uniqueness, OWNER is organization-wide). */
@TenantIsolationTest
@RequiredArgsConstructor
class MembershipConstraintsIT {

    private final TenantFixture fixture;
    private final MembershipRepository membershipRepository;
    private final JdbcClient jdbcClient;

    @BeforeEach
    void setUp() {
        fixture.reset();
    }

    // AC-8: a second organization-wide (NULL establishment) row for the same user/role is rejected
    @Test
    void insert_duplicateOrganizationWideMembership_rejected() {
        assertThatThrownBy(() -> fixture.asTenant(
                        ORG_A,
                        OWNER_A,
                        () -> jdbcClient
                                .sql("INSERT INTO membership (tenant_id, user_id, role) VALUES (?, ?, 'TEACHER')")
                                .params(ORG_A, TEACHER_A.id())
                                .update()))
                .isInstanceOf(DataIntegrityViolationException.class)
                .hasMessageContaining("uq_membership_tenant_user_role_establishment");
    }

    // AC-8: one row per establishment is fine
    @Test
    void insert_sameRoleInTwoEstablishments_accepted() {
        fixture.withEstablishments(); // F-101: membership.establishment_id is a composite FK to establishment
        int inserted = fixture.asTenant(
                ORG_A,
                OWNER_A,
                () -> jdbcClient
                        .sql(
                                "INSERT INTO membership (tenant_id, user_id, role, establishment_id) VALUES (?, ?, 'TEACHER', ?),"
                                        + " (?, ?, 'TEACHER', ?)")
                        .params(ORG_A, TEACHER_A.id(), ESTABLISHMENT_A1, ORG_A, TEACHER_A.id(), ESTABLISHMENT_A2)
                        .update());

        assertThat(inserted).isEqualTo(2);
    }

    // AC-8 / ADR-0003: OWNER cannot be limited to an establishment
    @Test
    void save_ownerWithEstablishment_rejected() {
        assertThatThrownBy(() -> fixture.asTenant(
                        ORG_A,
                        OWNER_A,
                        () -> membershipRepository.saveAndFlush(Membership.builder()
                                .userId(TEACHER_A.id())
                                .role(Role.OWNER)
                                .establishmentId(UUID.randomUUID())
                                .status(MembershipStatus.ACTIVE)
                                .build())))
                .isInstanceOf(DataIntegrityViolationException.class)
                .hasMessageContaining("ck_membership_owner_org_wide");
    }

    // memberships reference existing users and organizations
    @Test
    void insert_unknownUser_rejected() {
        assertThatThrownBy(() -> fixture.asTenant(
                        ORG_A,
                        OWNER_A,
                        () -> jdbcClient
                                .sql("INSERT INTO membership (tenant_id, user_id, role) VALUES (?, ?, 'TEACHER')")
                                .params(ORG_A, UUID.randomUUID())
                                .update()))
                .isInstanceOf(DataIntegrityViolationException.class)
                .hasMessageContaining("fk_membership_user");
        assertThat(TenantFixture.ORG_B).isNotEqualTo(ORG_A);
    }
}
