package com.myschool.student.internal.service;

import static com.myschool.testsupport.TenantFixture.ESTABLISHMENT_A1;
import static com.myschool.testsupport.TenantFixture.ESTABLISHMENT_A2;
import static com.myschool.testsupport.TenantFixture.ESTABLISHMENT_B1;
import static com.myschool.testsupport.TenantFixture.ORG_A;
import static com.myschool.testsupport.TenantFixture.ORG_B;
import static com.myschool.testsupport.TenantFixture.ORG_WITHOUT_MEMBERS;
import static com.myschool.testsupport.TenantFixture.OWNER_A;
import static org.assertj.core.api.Assertions.assertThat;

import com.myschool.platform.ActiveStudentCounts;
import com.myschool.testsupport.StudentTestData;
import com.myschool.testsupport.TenantFixture;
import com.myschool.testsupport.TenantIsolationTest;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/**
 * F-102 AC-36 / design 8: the student module's {@link ActiveStudentCounts} counts {@code ACTIVE} students per
 * organization (archived excluded) with an explicit tenant filter, called under {@code runAsPlatform}.
 */
@TenantIsolationTest
@RequiredArgsConstructor
class ActiveStudentCountsIT {

    private final TenantFixture fixture;
    private final ActiveStudentCounts activeStudentCounts;

    @BeforeEach
    void setUp() {
        fixture.reset();
        fixture.withEstablishments();
        StudentTestData data = new StudentTestData(fixture);
        UUID familyA = data.family(ORG_A);
        data.student(ORG_A, familyA, ESTABLISHMENT_A1, "A1");
        data.student(ORG_A, familyA, ESTABLISHMENT_A2, "A2");
        data.student(ORG_A, familyA, ESTABLISHMENT_A1, "A3", "ARCHIVED");
        UUID familyB = data.family(ORG_B);
        data.student(ORG_B, familyB, ESTABLISHMENT_B1, "B1");
    }

    // AC-36: ACTIVE only, per organization, all establishments; an organization without students is absent
    @Test
    void countActive_underPlatformScope_activePerOrganization() {
        var counts = fixture.asPlatformAdmin(
                "test counts", () -> activeStudentCounts.countActive(List.of(ORG_A, ORG_B, ORG_WITHOUT_MEMBERS)));

        assertThat(counts).containsOnly(entry(ORG_A, 2), entry(ORG_B, 1));
    }

    // design 8: the explicit tenant filter limits the result to the requested organizations
    @Test
    void countActive_subsetOfOrganizations_onlyThose() {
        assertThat(fixture.asPlatformAdmin("test counts", () -> activeStudentCounts.countActive(List.of(ORG_B))))
                .containsOnly(entry(ORG_B, 1));
        assertThat(fixture.asPlatformAdmin("test counts", () -> activeStudentCounts.countActive(List.of())))
                .isEmpty();
    }

    // AC-29: outside the platform scope RLS still applies (a tenant counts only itself)
    @Test
    void countActive_inTenantScope_onlyOwnTenant() {
        assertThat(fixture.asTenant(ORG_A, OWNER_A, () -> activeStudentCounts.countActive(List.of(ORG_A, ORG_B))))
                .containsOnly(entry(ORG_A, 2));
    }

    private static java.util.Map.Entry<UUID, Integer> entry(UUID id, int count) {
        return java.util.Map.entry(id, count);
    }
}
