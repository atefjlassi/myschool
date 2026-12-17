package com.myschool.identity.internal.domain;

import static com.myschool.testsupport.TenantFixture.MEMBERSHIP_PARENT_A;
import static com.myschool.testsupport.TenantFixture.MEMBERSHIP_TEACHER_A;
import static com.myschool.testsupport.TenantFixture.ORG_A;
import static com.myschool.testsupport.TenantFixture.ORG_B;
import static com.myschool.testsupport.TenantFixture.ORG_WITHOUT_MEMBERS;
import static com.myschool.testsupport.TenantFixture.OWNER_A;
import static com.myschool.testsupport.TenantFixture.OWNER_B;
import static com.myschool.testsupport.TenantFixture.PARENT_AB;
import static com.myschool.testsupport.TenantFixture.TEACHER_A;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.myschool.testsupport.TenantFixture;
import com.myschool.testsupport.TenantFixture.TestUser;
import com.myschool.testsupport.TenantIsolationTest;
import java.sql.SQLException;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.assertj.core.api.ThrowableAssert.ThrowingCallable;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * F-006 AC-1..AC-4 (ADR-0013 section 3.1): the database guard on {@code membership}, exercised as the
 * app role ({@code myschool_app}, RLS active) in tenant scope. After each test the binding tables equal a
 * recompute from {@code membership} (no counter drift).
 */
@TenantIsolationTest
@RequiredArgsConstructor
class AccountBindingGuardIT {

    private static final String GUARD = "ck_account_binding_staff_single_org";

    private final TenantFixture fixture;
    private final JdbcClient jdbcClient;

    @BeforeEach
    void setUp() {
        fixture.reset();
    }

    @AfterEach
    void bindingTablesMatchMemberships() {
        AccountBindingVerification.assertConsistent(fixture);
    }

    // AC-1: staff in A -> a family membership in B is refused
    @Test
    void insert_staffOfAFamilyInB_refused() {
        assertGuardRefuses(() -> insert(ORG_B, TEACHER_A, "PARENT"));
    }

    // AC-1: staff in A -> a staff membership in B is refused
    @Test
    void insert_staffOfAStaffInB_refused() {
        assertGuardRefuses(() -> insert(ORG_B, TEACHER_A, "TEACHER"));
        assertGuardRefuses(() -> insert(ORG_WITHOUT_MEMBERS, OWNER_A, "OWNER"));
    }

    // AC-2: family in A (and B) -> a staff membership in another organization is refused
    @Test
    void insert_familyOfAStaffInC_refused() {
        assertGuardRefuses(() -> insert(ORG_WITHOUT_MEMBERS, PARENT_AB, "TEACHER"));
    }

    // AC-2: a family-only account of A and B cannot become staff even in A
    @Test
    void insert_familyOfABStaffInA_refused() {
        assertGuardRefuses(() -> insert(ORG_A, PARENT_AB, "SECRETARY"));
    }

    // AC-3: family-only in A and B -> family in C succeeds
    @Test
    void insert_familyOfABFamilyInC_succeeds() {
        assertThat(insert(ORG_WITHOUT_MEMBERS, PARENT_AB, "STUDENT")).isEqualTo(1);
    }

    // AC-4: teacher in A also becomes parent in A
    @Test
    void insert_teacherOfAParentInA_succeeds() {
        assertThat(insert(ORG_A, TEACHER_A, "PARENT")).isEqualTo(1);
        assertThat(insert(ORG_A, TEACHER_A, "DIRECTOR")).isEqualTo(1);
    }

    // Business rule: a revoked membership frees the account; reactivating it while in B is refused
    @Test
    void revokeInA_freesB_thenReactivatingAIsRefused() {
        fixture.asTenant(ORG_A, OWNER_A, () -> setStatus(MEMBERSHIP_TEACHER_A, "REVOKED"));

        assertThat(insert(ORG_B, TEACHER_A, "TEACHER")).isEqualTo(1);
        assertGuardRefuses(() -> fixture.asTenant(ORG_A, OWNER_A, () -> setStatus(MEMBERSHIP_TEACHER_A, "ACTIVE")));
    }

    // AC-2: changing a family role into a staff role in A while also in B is refused
    @Test
    void update_parentToTeacherInAWhileInB_refused() {
        assertGuardRefuses(() -> fixture.asTenant(
                ORG_A,
                OWNER_A,
                () -> jdbcClient
                        .sql("UPDATE membership SET role = 'TEACHER' WHERE id = ?")
                        .param(MEMBERSHIP_PARENT_A)
                        .update()));
    }

    // Business rule: a deleted membership frees the account
    @Test
    void deleteInA_freesB() {
        fixture.asTenant(
                ORG_A,
                OWNER_A,
                () -> jdbcClient
                        .sql("DELETE FROM membership WHERE id = ?")
                        .param(MEMBERSHIP_TEACHER_A)
                        .update());

        assertThat(insert(ORG_B, TEACHER_A, "OWNER")).isEqualTo(1);
    }

    // design 2.3.2: a membership never moves to another tenant or user (even for the owner)
    @Test
    void update_tenantOrUser_refused() {
        assertThatThrownBy(() -> fixture.asOwner(() -> fixture.owner()
                        .sql("UPDATE membership SET user_id = ? WHERE id = ?")
                        .params(OWNER_B.id(), MEMBERSHIP_TEACHER_A)
                        .update()))
                .isInstanceOf(DataIntegrityViolationException.class)
                .hasMessageContaining("ck_membership_identity_immutable");
        assertThatThrownBy(() -> fixture.asOwner(() -> fixture.owner()
                        .sql("UPDATE membership SET tenant_id = ? WHERE id = ?")
                        .params(ORG_B, MEMBERSHIP_TEACHER_A)
                        .update()))
                .isInstanceOf(DataIntegrityViolationException.class)
                .hasMessageContaining("ck_membership_identity_immutable");
    }

    // Unrelated updates (Hibernate writes every column) do not touch the guard
    @Test
    void update_sameTenantAndUser_allowed() {
        int updated = fixture.asTenant(
                ORG_A,
                OWNER_A,
                () -> jdbcClient
                        .sql(
                                "UPDATE membership SET tenant_id = tenant_id, user_id = user_id, updated_at = now() WHERE id = ?")
                        .param(MEMBERSHIP_TEACHER_A)
                        .update());

        assertThat(updated).isEqualTo(1);
    }

    // The guard also holds for the owner role (it is a trigger, not a privilege)
    @Test
    void insert_asOwner_alsoRefused() {
        assertGuardRefuses(() -> fixture.asOwner(() -> fixture.owner()
                .sql("INSERT INTO membership (tenant_id, user_id, role) VALUES (?, ?, 'TEACHER')")
                .params(ORG_B, TEACHER_A.id())
                .update()));
    }

    // design 2.3.4: the pre-check function answers like the guard
    @Test
    void allows_matchesTheGuard() {
        List<Boolean> answers = fixture.asTenant(
                ORG_A,
                OWNER_A,
                () -> List.of(
                        allows(TEACHER_A, ORG_B, "PARENT"),
                        allows(TEACHER_A, ORG_A, "PARENT"),
                        allows(PARENT_AB, ORG_WITHOUT_MEMBERS, "TEACHER"),
                        allows(PARENT_AB, ORG_WITHOUT_MEMBERS, "PARENT"),
                        allows(PARENT_AB, ORG_A, "TEACHER"),
                        allows(UUID.randomUUID(), ORG_A, "OWNER")));

        assertThat(answers).containsExactly(false, true, false, true, false, true);
    }

    private boolean allows(TestUser user, UUID tenantId, String role) {
        return allows(user.id(), tenantId, role);
    }

    private boolean allows(UUID userId, UUID tenantId, String role) {
        return jdbcClient
                .sql("SELECT account_binding_allows(?, ?, ?)")
                .params(userId, tenantId, role)
                .query(Boolean.class)
                .single();
    }

    private int insert(UUID tenantId, TestUser user, String role) {
        return fixture.asTenant(
                tenantId,
                OWNER_A,
                () -> jdbcClient
                        .sql("INSERT INTO membership (tenant_id, user_id, role) VALUES (?, ?, ?)")
                        .params(tenantId, user.id(), role)
                        .update());
    }

    private int setStatus(UUID membershipId, String status) {
        return jdbcClient
                .sql("UPDATE membership SET status = ? WHERE id = ?")
                .params(status, membershipId)
                .update();
    }

    /** 23514 with the guard's constraint name, as the app role sees it. */
    static void assertGuardRefuses(ThrowingCallable write) {
        assertThatThrownBy(write)
                .isInstanceOf(DataIntegrityViolationException.class)
                .satisfies(e -> {
                    Throwable cause = ((DataIntegrityViolationException) e).getMostSpecificCause();
                    assertThat(cause).isInstanceOf(SQLException.class);
                    assertThat(((SQLException) cause).getSQLState()).isEqualTo("23514");
                    assertThat(cause.getMessage()).contains(GUARD).doesNotContain(ORG_A.toString());
                    assertThat(AccountBindingViolation.matches(e)).isTrue();
                });
    }
}
