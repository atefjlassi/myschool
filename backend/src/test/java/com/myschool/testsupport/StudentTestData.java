package com.myschool.testsupport;

import com.myschool.student.PersonNames;
import com.myschool.student.internal.domain.NameNormalizer;
import java.time.LocalDate;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * F-102 rows written through the fixture's owner connection (RLS bypass), independent of the code under
 * test, like {@link TenantFixture}. Derived name columns are computed with {@link NameNormalizer}. Invented
 * names and phones only.
 */
public final class StudentTestData {

    private static final AtomicInteger PHONES = new AtomicInteger();

    private final TenantFixture fixture;

    public StudentTestData(TenantFixture fixture) {
        this.fixture = fixture;
    }

    /** A family with one primary guardian (unique invented phone); returns the family id. */
    public UUID family(UUID tenantId) {
        UUID familyId = UUID.randomUUID();
        fixture.asOwner(() -> {
            fixture.owner()
                    .sql("INSERT INTO family (id, tenant_id) VALUES (?, ?)")
                    .params(familyId, tenantId)
                    .update();
            insertGuardian(UUID.randomUUID(), tenantId, familyId, true, nextPhone());
            return null;
        });
        return familyId;
    }

    /** A non-primary guardian of an existing family; returns its id. */
    public UUID guardian(UUID tenantId, UUID familyId, String phone) {
        UUID id = UUID.randomUUID();
        fixture.asOwner(() -> {
            insertGuardian(id, tenantId, familyId, false, phone);
            return null;
        });
        return id;
    }

    /** An active student; returns its id. Also reserves its matricule in {@code used_matricule}. */
    public UUID student(UUID tenantId, UUID familyId, UUID establishmentId, String matricule) {
        return student(tenantId, familyId, establishmentId, matricule, "ACTIVE");
    }

    /** A student with {@code status} ({@code ACTIVE} or {@code ARCHIVED}); returns its id. */
    public UUID student(UUID tenantId, UUID familyId, UUID establishmentId, String matricule, String status) {
        UUID id = UUID.randomUUID();
        PersonNames names = new PersonNames("Testeur", "Enfant", "المختبر", "طفل");
        boolean archived = status.equals("ARCHIVED");
        fixture.asOwner(() -> {
            fixture.owner()
                    .sql("INSERT INTO student (id, tenant_id, family_id, establishment_id, matricule, last_name_fr,"
                            + " first_name_fr, last_name_ar, first_name_ar, birth_date, status, archived_on,"
                            + " archive_reason, name_key_fr, name_key_ar, search_text, sort_key_fr, sort_key_ar,"
                            + " name_norm_version) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
                    .params(
                            id,
                            tenantId,
                            familyId,
                            establishmentId,
                            matricule,
                            names.lastNameFr(),
                            names.firstNameFr(),
                            names.lastNameAr(),
                            names.firstNameAr(),
                            LocalDate.of(2016, 3, 14),
                            status,
                            archived ? LocalDate.of(2026, 11, 15) : null,
                            archived ? "LEFT" : null,
                            NameNormalizer.nameKey(names.lastNameFr(), names.firstNameFr()),
                            NameNormalizer.nameKey(names.lastNameAr(), names.firstNameAr()),
                            NameNormalizer.searchText(names),
                            NameNormalizer.sortKey(names.lastNameFr(), names.firstNameFr()),
                            NameNormalizer.sortKey(names.lastNameAr(), names.firstNameAr()),
                            NameNormalizer.VERSION)
                    .update();
            fixture.owner()
                    .sql("INSERT INTO used_matricule (tenant_id, matricule_key, student_id) VALUES (?, upper(?), ?)")
                    .params(tenantId, matricule, id)
                    .update();
            return null;
        });
        return id;
    }

    /** A fresh invented Tunisian phone ({@code +216 29 xxx xxx}). */
    public static String nextPhone() {
        return "+21629" + "%06d".formatted(PHONES.incrementAndGet());
    }

    private void insertGuardian(UUID id, UUID tenantId, UUID familyId, boolean primary, String phone) {
        PersonNames names = new PersonNames("Testeur", "Parent", null, null);
        fixture.owner()
                .sql("INSERT INTO guardian (id, tenant_id, family_id, last_name_fr, first_name_fr, relationship,"
                        + " phone, is_primary, search_text, sort_key_fr, name_norm_version)"
                        + " VALUES (?, ?, ?, ?, ?, 'MOTHER', ?, ?, ?, ?, ?)")
                .params(
                        id,
                        tenantId,
                        familyId,
                        names.lastNameFr(),
                        names.firstNameFr(),
                        phone,
                        primary,
                        NameNormalizer.searchText(names),
                        NameNormalizer.sortKey(names.lastNameFr(), names.firstNameFr()),
                        NameNormalizer.VERSION)
                .update();
    }
}
