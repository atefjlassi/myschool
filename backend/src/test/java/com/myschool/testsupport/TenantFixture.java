package com.myschool.testsupport;

import com.myschool.TestcontainersConfiguration;
import com.myschool.identity.internal.invitation.PublicInvitationRateLimiter;
import com.myschool.identity.internal.security.MembershipAuthorities;
import com.myschool.identity.internal.security.UserProvisioner;
import com.myschool.platform.internal.service.OrganizationStatusCache;
import com.myschool.shared.tenant.TenantContext;
import com.myschool.shared.tenant.TenantScope;
import java.util.List;
import java.util.UUID;
import java.util.function.Supplier;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.security.authentication.TestingAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.testcontainers.postgresql.PostgreSQLContainer;

/**
 * Two tenants and their users (AC-6). Data is written through an owner-role connection with the
 * script-scoped {@code app.platform} bypass (like the dev seed), so it never depends on the code
 * under test. Call {@link #reset()} before each test.
 *
 * <pre>
 *   ORG_A: ownerA (OWNER), parentAB (PARENT), teacherA (TEACHER)
 *   ORG_B: ownerB (OWNER), secretaryB (SECRETARY), parentAB (PARENT)
 *   platformAdmin: realm role PLATFORM_ADMIN, no membership
 * </pre>
 *
 * <p>F-006 / ADR-0013: only a family-only account (parentAB) may belong to two organizations; a staff
 * account (teacherA) belongs to one.
 */
public class TenantFixture {

    public static final UUID ORG_A = UUID.fromString("00000000-0000-7000-8000-00000000000a");
    public static final UUID ORG_B = UUID.fromString("00000000-0000-7000-8000-00000000000b");
    public static final UUID ORG_WITHOUT_MEMBERS = UUID.fromString("00000000-0000-7000-8000-00000000000c");

    public static final String ORG_A_NAME_FR = "École Alpha";
    public static final String ORG_A_NAME_AR = "مدرسة ألفا";
    public static final String ORG_B_NAME_FR = "École Beta";

    /** A fixture user: {@code id} = app_user.id, {@code sub} = Keycloak subject. */
    public record TestUser(UUID id, String sub, String email, String displayName, boolean platformAdmin) {}

    public static final TestUser OWNER_A = user(1, "owner.a@test.local", "Owner A", false);
    public static final TestUser OWNER_B = user(2, "owner.b@test.local", "Owner B", false);
    public static final TestUser SECRETARY_B = user(3, "secretary.b@test.local", "Secretary B", false);
    public static final TestUser PARENT_AB = user(4, "parent@test.local", "Parent AB", false);
    public static final TestUser PLATFORM_ADMIN = user(5, "admin@test.local", "Platform Admin", true);
    public static final TestUser TEACHER_A = user(6, "teacher.a@test.local", "Teacher A", false);

    public static final UUID MEMBERSHIP_OWNER_A = membershipId(1);
    public static final UUID MEMBERSHIP_OWNER_B = membershipId(2);
    public static final UUID MEMBERSHIP_SECRETARY_B = membershipId(3);
    public static final UUID MEMBERSHIP_PARENT_A = membershipId(4);
    public static final UUID MEMBERSHIP_PARENT_B = membershipId(5);
    public static final UUID MEMBERSHIP_TEACHER_A = membershipId(6);

    private final JdbcClient owner;
    private final TransactionTemplate ownerTransaction;
    private final TransactionTemplate appTransaction;
    private final TestJwtIssuer jwtIssuer;
    private final TenantContext tenantContext;
    private final UserProvisioner userProvisioner;
    private final MembershipAuthorities membershipAuthorities;
    private final OrganizationStatusCache organizationStatusCache;
    private final RecordingEmailSender emailSender;
    private final PublicInvitationRateLimiter publicInvitationRateLimiter;

    public TenantFixture(
            PostgreSQLContainer postgres,
            PlatformTransactionManager appTransactionManager,
            TestJwtIssuer jwtIssuer,
            TenantContext tenantContext,
            UserProvisioner userProvisioner,
            MembershipAuthorities membershipAuthorities,
            OrganizationStatusCache organizationStatusCache,
            RecordingEmailSender emailSender,
            PublicInvitationRateLimiter publicInvitationRateLimiter) {
        DriverManagerDataSource ownerDataSource = new DriverManagerDataSource(
                postgres.getJdbcUrl(),
                TestcontainersConfiguration.OWNER_USER,
                TestcontainersConfiguration.OWNER_PASSWORD);
        this.owner = JdbcClient.create(ownerDataSource);
        this.ownerTransaction = new TransactionTemplate(new DataSourceTransactionManager(ownerDataSource));
        this.appTransaction = new TransactionTemplate(appTransactionManager);
        this.jwtIssuer = jwtIssuer;
        this.tenantContext = tenantContext;
        this.userProvisioner = userProvisioner;
        this.membershipAuthorities = membershipAuthorities;
        this.organizationStatusCache = organizationStatusCache;
        this.emailSender = emailSender;
        this.publicInvitationRateLimiter = publicInvitationRateLimiter;
    }

    /**
     * Truncates the tables (incl. F-004 invitation and audit_event) and recreates both tenants, users
     * and memberships; clears caches and the recorded emails.
     */
    public void reset() {
        asOwner(() -> {
            owner.sql("TRUNCATE invitation, membership, app_user, organization, audit_event CASCADE")
                    .update();
            insertOrganization(ORG_A, ORG_A_NAME_FR, ORG_A_NAME_AR);
            insertOrganization(ORG_B, ORG_B_NAME_FR, null);
            insertOrganization(ORG_WITHOUT_MEMBERS, "École Gamma", null);
            for (TestUser user : List.of(OWNER_A, OWNER_B, SECRETARY_B, PARENT_AB, PLATFORM_ADMIN, TEACHER_A)) {
                owner.sql("INSERT INTO app_user (id, keycloak_sub, email, display_name) VALUES (?, ?, ?, ?)")
                        .params(user.id(), user.sub(), user.email(), user.displayName())
                        .update();
            }
            insertMembership(MEMBERSHIP_OWNER_A, ORG_A, OWNER_A, "OWNER");
            insertMembership(MEMBERSHIP_OWNER_B, ORG_B, OWNER_B, "OWNER");
            insertMembership(MEMBERSHIP_SECRETARY_B, ORG_B, SECRETARY_B, "SECRETARY");
            insertMembership(MEMBERSHIP_PARENT_A, ORG_A, PARENT_AB, "PARENT");
            insertMembership(MEMBERSHIP_PARENT_B, ORG_B, PARENT_AB, "PARENT");
            insertMembership(MEMBERSHIP_TEACHER_A, ORG_A, TEACHER_A, "TEACHER");
            return null;
        });
        userProvisioner.invalidateAll();
        membershipAuthorities.evictAll();
        organizationStatusCache.evictAll();
        emailSender.reset();
        publicInvitationRateLimiter.reset();
        SecurityContextHolder.clearContext();
        TenantTestSupport.clear();
    }

    /** {@code Authorization} header value for {@code user}; {@code tenantId} null = no claim. */
    public String bearer(TestUser user, UUID tenantId) {
        return "Bearer " + jwtIssuer.token(user, tenantId);
    }

    /** Runs {@code action} in an app-role transaction as {@code user} in {@code tenantId}. */
    public <T> T asTenant(UUID tenantId, TestUser user, Supplier<T> action) {
        return inScope(TenantScope.tenant(user.id(), tenantId), action);
    }

    /** Runs {@code action} in an app-role transaction with the user bound but no tenant. */
    public <T> T asUserWithoutTenant(TestUser user, Supplier<T> action) {
        return inScope(TenantScope.user(user.id()), action);
    }

    /** Runs {@code action} in an app-role transaction with no scope bound at all. */
    public <T> T withoutScope(Supplier<T> action) {
        TenantTestSupport.clear();
        return appTransaction.execute(status -> action.get());
    }

    /** {@code runAsPlatform} as the fixture platform admin (authenticated with {@code ROLE_PLATFORM_ADMIN}). */
    public <T> T asPlatformAdmin(String reason, Supplier<T> action) {
        SecurityContextHolder.getContext()
                .setAuthentication(new TestingAuthenticationToken(
                        PLATFORM_ADMIN.id().toString(), null, TenantContext.PLATFORM_ADMIN_AUTHORITY));
        TenantTestSupport.bind(TenantScope.user(PLATFORM_ADMIN.id()));
        try {
            return tenantContext.runAsPlatform(reason, action);
        } finally {
            TenantTestSupport.clear();
            SecurityContextHolder.clearContext();
        }
    }

    /** Owner-role connection with the RLS bypass, for setup and for asserting raw table state. */
    public <T> T asOwner(Supplier<T> action) {
        return ownerTransaction.execute(status -> {
            owner.sql("SELECT set_config('app.platform', 'on', true)").query().singleValue();
            return action.get();
        });
    }

    public JdbcClient owner() {
        return owner;
    }

    /** Sets an organization's status directly (owner connection) and evicts the status cache. */
    public void setOrganizationStatus(UUID organizationId, String status) {
        asOwner(() -> owner.sql("UPDATE organization SET status = ? WHERE id = ?")
                .params(status, organizationId)
                .update());
        organizationStatusCache.evictAll();
    }

    /** {@code audit_event} rows as seen by the owner (bypass), oldest first. */
    public java.util.List<java.util.Map<String, Object>> auditRows() {
        return asOwner(() -> owner.sql("SELECT * FROM audit_event ORDER BY occurred_at, id")
                .query()
                .listOfRows());
    }

    /** Audit rows of one action, oldest first. */
    public java.util.List<java.util.Map<String, Object>> auditRows(String action) {
        return auditRows().stream()
                .filter(row -> action.equals(row.get("action")))
                .toList();
    }

    public RecordingEmailSender emails() {
        return emailSender;
    }

    public void revokeMembership(UUID membershipId) {
        asOwner(() -> owner.sql("UPDATE membership SET status = 'REVOKED' WHERE id = ?")
                .param(membershipId)
                .update());
        membershipAuthorities.evictAll();
    }

    private <T> T inScope(TenantScope scope, Supplier<T> action) {
        TenantTestSupport.bind(scope);
        try {
            return appTransaction.execute(status -> action.get());
        } finally {
            TenantTestSupport.clear();
        }
    }

    private void insertOrganization(UUID id, String nameFr, String nameAr) {
        owner.sql("INSERT INTO organization (id, slug, legal_name_fr, legal_name_ar, status, phone,"
                        + " plan_max_students, plan_expires_on)"
                        + " VALUES (?, ?, ?, ?, 'ACTIVE', '+21671000000', 300, DATE '2027-09-30')")
                .params(id, "org-" + id.toString().substring(34), nameFr, nameAr)
                .update();
    }

    private void insertMembership(UUID id, UUID tenantId, TestUser user, String role) {
        owner.sql("INSERT INTO membership (id, tenant_id, user_id, role) VALUES (?, ?, ?, ?)")
                .params(id, tenantId, user.id(), role)
                .update();
    }

    private static TestUser user(int n, String email, String displayName, boolean platformAdmin) {
        return new TestUser(
                UUID.fromString("00000000-0000-7000-8000-0000000002%02d".formatted(n)),
                "kc-" + UUID.fromString("00000000-0000-7000-8000-0000000001%02d".formatted(n)),
                email,
                displayName,
                platformAdmin);
    }

    private static UUID membershipId(int n) {
        return UUID.fromString("00000000-0000-7000-8000-0000000003%02d".formatted(n));
    }
}
