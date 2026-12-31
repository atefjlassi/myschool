package com.myschool.testsupport;

import com.myschool.TestcontainersConfiguration;
import com.myschool.identity.internal.invitation.PublicInvitationRateLimiter;
import com.myschool.identity.internal.security.MembershipAuthorities;
import com.myschool.identity.internal.security.UserProvisioner;
import com.myschool.platform.internal.service.OrganizationStatusCache;
import com.myschool.shared.tenant.TenantContext;
import com.myschool.shared.tenant.TenantScope;
import com.myschool.student.internal.service.FamilyLookupRateLimiter;
import com.zaxxer.hikari.HikariDataSource;
import java.util.List;
import java.util.UUID;
import java.util.function.Supplier;
import javax.sql.DataSource;
import org.jspecify.annotations.Nullable;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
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

    /** F-101: DIRECTOR of establishment {@link #ESTABLISHMENT_A1} only (created by {@link #withEstablishments()}). */
    public static final TestUser DIRECTOR_A1 = user(7, "director.a1@test.local", "Director A1", false);

    /** F-102: SECRETARY of {@link #ESTABLISHMENT_A1} only (created by {@link #withEstablishments()}). */
    public static final TestUser SECRETARY_A1 = user(8, "secretary.a1@test.local", "Secretary A1", false);

    /** F-102: ACCOUNTANT of {@link #ESTABLISHMENT_A1} only (created by {@link #withEstablishments()}). */
    public static final TestUser ACCOUNTANT_A1 = user(9, "accountant.a1@test.local", "Accountant A1", false);

    /** F-101 establishments ({@link #withEstablishments()}): two in ORG_A, one in ORG_B. */
    public static final UUID ESTABLISHMENT_A1 = UUID.fromString("00000000-0000-7000-8000-000000000501");

    public static final UUID ESTABLISHMENT_A2 = UUID.fromString("00000000-0000-7000-8000-000000000502");
    public static final UUID ESTABLISHMENT_B1 = UUID.fromString("00000000-0000-7000-8000-000000000503");

    public static final UUID MEMBERSHIP_OWNER_A = membershipId(1);
    public static final UUID MEMBERSHIP_OWNER_B = membershipId(2);
    public static final UUID MEMBERSHIP_SECRETARY_B = membershipId(3);
    public static final UUID MEMBERSHIP_PARENT_A = membershipId(4);
    public static final UUID MEMBERSHIP_PARENT_B = membershipId(5);
    public static final UUID MEMBERSHIP_TEACHER_A = membershipId(6);
    public static final UUID MEMBERSHIP_DIRECTOR_A1 = membershipId(7);
    public static final UUID MEMBERSHIP_SECRETARY_A1 = membershipId(8);
    public static final UUID MEMBERSHIP_ACCOUNTANT_A1 = membershipId(9);

    private final JdbcClient superuser;
    private final TransactionTemplate superuserTransaction;
    private @Nullable String emptyTables;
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
    private final FamilyLookupRateLimiter familyLookupRateLimiter;

    public TenantFixture(
            PostgreSQLContainer postgres,
            PlatformTransactionManager appTransactionManager,
            TestJwtIssuer jwtIssuer,
            TenantContext tenantContext,
            UserProvisioner userProvisioner,
            MembershipAuthorities membershipAuthorities,
            OrganizationStatusCache organizationStatusCache,
            RecordingEmailSender emailSender,
            PublicInvitationRateLimiter publicInvitationRateLimiter,
            FamilyLookupRateLimiter familyLookupRateLimiter) {
        DataSource ownerDataSource =
                pool(postgres, TestcontainersConfiguration.OWNER_USER, TestcontainersConfiguration.OWNER_PASSWORD);
        DataSource superuserDataSource = pool(postgres, postgres.getUsername(), postgres.getPassword());
        this.superuser = JdbcClient.create(superuserDataSource);
        this.superuserTransaction = new TransactionTemplate(new DataSourceTransactionManager(superuserDataSource));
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
        this.familyLookupRateLimiter = familyLookupRateLimiter;
    }

    /** Kept open: a new connection for each statement was most of the time of a short test. */
    private static DataSource pool(PostgreSQLContainer postgres, String user, String password) {
        HikariDataSource pool = new HikariDataSource();
        pool.setJdbcUrl(postgres.getJdbcUrl());
        pool.setUsername(user);
        pool.setPassword(password);
        pool.setMinimumIdle(0);
        return pool;
    }

    /**
     * Empties the tables (incl. F-004 invitation and audit_event) and recreates both tenants, users
     * and memberships; clears caches and the recorded emails.
     */
    public void reset() {
        emptyTables();
        asOwner(() -> {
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
        familyLookupRateLimiter.reset();
        SecurityContextHolder.clearContext();
        TenantTestSupport.clear();
    }

    /**
     * Same result as {@code TRUNCATE invitation, membership, app_user, organization, audit_event CASCADE}, several
     * times faster (212 ms before, 37 ms now): TRUNCATE makes new files for each table and index, and this runs before each test. The
     * container's superuser turns the triggers off (foreign keys, append-only tables). The locks wait for a
     * transaction that a test left running, as TRUNCATE does.
     */
    private void emptyTables() {
        if (emptyTables == null) {
            List<String> tables = superuser.sql("""
                            WITH RECURSIVE reached AS (
                                SELECT oid FROM pg_class
                                WHERE relnamespace = 'public'::regnamespace AND relname IN
                                    ('invitation', 'membership', 'app_user', 'organization', 'audit_event')
                                UNION
                                SELECT fk.conrelid FROM pg_constraint fk JOIN reached ON fk.confrelid = reached.oid
                                WHERE fk.contype = 'f')
                            SELECT oid::regclass::text FROM reached ORDER BY 1""").query(String.class).list();
            emptyTables = "SET LOCAL session_replication_role = replica; LOCK TABLE " + String.join(", ", tables)
                    + "; DELETE FROM " + String.join("; DELETE FROM ", tables);
        }
        superuserTransaction.executeWithoutResult(
                status -> superuser.sql(emptyTables).update());
    }

    /**
     * F-101 (design 11): establishments {@link #ESTABLISHMENT_A1}, {@link #ESTABLISHMENT_A2} (ORG_A, created
     * in this order) and {@link #ESTABLISHMENT_B1} (ORG_B), and {@link #DIRECTOR_A1}, a DIRECTOR whose
     * membership is scoped to ESTABLISHMENT_A1. Call after {@link #reset()}.
     */
    public void withEstablishments() {
        asOwner(() -> {
            insertEstablishment(ESTABLISHMENT_A1, ORG_A, "Alpha Primaire", "PRIMARY", "now() - interval '2 minutes'");
            insertEstablishment(ESTABLISHMENT_A2, ORG_A, "Alpha Collège", "PREPARATORY", "now() - interval '1 minute'");
            insertEstablishment(ESTABLISHMENT_B1, ORG_B, "Beta Primaire", "PRIMARY", "now()");
            insertScopedUser(DIRECTOR_A1, MEMBERSHIP_DIRECTOR_A1, "DIRECTOR");
            insertScopedUser(SECRETARY_A1, MEMBERSHIP_SECRETARY_A1, "SECRETARY");
            insertScopedUser(ACCOUNTANT_A1, MEMBERSHIP_ACCOUNTANT_A1, "ACCOUNTANT");
            return null;
        });
        userProvisioner.invalidateAll();
        membershipAuthorities.evictAll();
    }

    private void insertScopedUser(TestUser user, UUID membershipId, String role) {
        owner.sql("INSERT INTO app_user (id, keycloak_sub, email, display_name) VALUES (?, ?, ?, ?)")
                .params(user.id(), user.sub(), user.email(), user.displayName())
                .update();
        owner.sql("INSERT INTO membership (id, tenant_id, user_id, role, establishment_id) VALUES (?, ?, ?, ?, ?)")
                .params(membershipId, ORG_A, user.id(), role, ESTABLISHMENT_A1)
                .update();
    }

    /** Ids of one row in each F-101 structure table (see {@link #insertStructure}). */
    public record StructureIds(
            UUID establishmentId, UUID yearId, UUID termId, UUID offeredLevelId, UUID classId, UUID serviceId) {}

    /**
     * Inserts (owner connection, RLS bypass) a year 2026-2027 with term 1, offered level PRIMARY_1, class
     * "1B1", service "Cantine" and the ACADEMIC_YEAR setup step for {@code establishmentId} of
     * {@code tenantId}.
     */
    public StructureIds insertStructure(UUID tenantId, UUID establishmentId) {
        StructureIds ids = new StructureIds(
                establishmentId,
                UUID.randomUUID(),
                UUID.randomUUID(),
                UUID.randomUUID(),
                UUID.randomUUID(),
                UUID.randomUUID());
        asOwner(() -> {
            owner.sql("INSERT INTO academic_year (id, tenant_id, establishment_id, label, start_date, end_date)"
                            + " VALUES (?, ?, ?, '2026-2027', DATE '2026-09-15', DATE '2027-06-30')")
                    .params(ids.yearId(), tenantId, establishmentId)
                    .update();
            owner.sql("INSERT INTO term (id, tenant_id, establishment_id, academic_year_id, ordinal, start_date,"
                            + " end_date) VALUES (?, ?, ?, ?, 1, DATE '2026-09-15', DATE '2026-12-19')")
                    .params(ids.termId(), tenantId, establishmentId, ids.yearId())
                    .update();
            owner.sql("INSERT INTO offered_level (id, tenant_id, establishment_id, academic_year_id, catalog_level_id,"
                            + " catalog_version, label_fr, label_ar, short_code, sort_order)"
                            + " VALUES (?, ?, ?, ?, ?::uuid, 1, '1ère année de base', 'السنة الأولى أساسي', '1B', 400)")
                    .params(ids.offeredLevelId(), tenantId, establishmentId, ids.yearId(), CatalogIds.PRIMARY_1)
                    .update();
            owner.sql("INSERT INTO school_class (id, tenant_id, establishment_id, academic_year_id, offered_level_id,"
                            + " name) VALUES (?, ?, ?, ?, ?, '1B1')")
                    .params(ids.classId(), tenantId, establishmentId, ids.yearId(), ids.offeredLevelId())
                    .update();
            owner.sql("INSERT INTO school_service (id, tenant_id, establishment_id, type, name_fr)"
                            + " VALUES (?, ?, ?, 'CANTEEN', 'Cantine')")
                    .params(ids.serviceId(), tenantId, establishmentId)
                    .update();
            owner.sql("INSERT INTO setup_progress (tenant_id, establishment_id, step, completed_at)"
                            + " VALUES (?, ?, 'ACADEMIC_YEAR', now())")
                    .params(tenantId, establishmentId)
                    .update();
            return null;
        });
        return ids;
    }

    private void insertEstablishment(UUID id, UUID tenantId, String nameFr, String cycle, String createdAt) {
        owner.sql("INSERT INTO establishment (id, tenant_id, name_fr, cycles, created_at) VALUES (?, ?, ?,"
                        + " ARRAY[?]::varchar[], " + createdAt + ")")
                .params(id, tenantId, nameFr, cycle)
                .update();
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
