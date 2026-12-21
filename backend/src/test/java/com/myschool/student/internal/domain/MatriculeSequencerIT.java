package com.myschool.student.internal.domain;

import static com.myschool.testsupport.TenantFixture.ESTABLISHMENT_A1;
import static com.myschool.testsupport.TenantFixture.ORG_A;
import static com.myschool.testsupport.TenantFixture.ORG_B;
import static com.myschool.testsupport.TenantFixture.OWNER_A;
import static com.myschool.testsupport.TenantFixture.OWNER_B;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.myschool.shared.tenant.TenantContext;
import com.myschool.shared.web.ApiProblemException;
import com.myschool.testsupport.StudentTestData;
import com.myschool.testsupport.TenantFixture;
import com.myschool.testsupport.TenantIsolationTest;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.function.Supplier;
import java.util.stream.IntStream;
import lombok.RequiredArgsConstructor;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;

/**
 * F-102 AC-23, AC-25..AC-27 / design 5: matricule numbering against PostgreSQL under RLS (app role): default
 * format, manual values skipped, case-insensitive uniqueness, width minimum, prefix change, rollback, never
 * reissued, per-organization sequences and concurrency (no duplicate, no deadlock).
 */
@TenantIsolationTest
@RequiredArgsConstructor
class MatriculeSequencerIT {

    private final TenantFixture fixture;
    private final MatriculeSequencer sequencer;
    private final JdbcClient jdbcClient;
    private final TenantContext tenantContext;

    @BeforeEach
    void setUp() {
        fixture.reset();
        fixture.withEstablishments();
    }

    // AC-25: default no prefix, width 5 -> 00001, 00002; the settings row is created lazily
    @Test
    void reserveNext_defaults_zeroPaddedSequence() {
        assertThat(inA(() -> sequencer.settings())).isEqualTo(new MatriculeSequencer.Settings("", 5, 1));

        assertThat(inA(sequencer::reserveNext)).isEqualTo("00001");
        assertThat(inA(sequencer::reserveNext)).isEqualTo("00002");
        assertThat(inA(() -> sequencer.settings().nextNumber())).isEqualTo(3);
    }

    // AC-25: numbers already taken by manual matricules are skipped
    @Test
    void reserveNext_manualValuesTaken_skipped() {
        assertThat(inA(() -> sequencer.reserveManual("00001", null))).isTrue();
        assertThat(inA(() -> sequencer.reserveManual("00002", null))).isTrue();

        assertThat(inA(sequencer::reserveNext)).isEqualTo("00003");
        assertThat(inA(() -> sequencer.preview(sequencer.settings()))).isEqualTo("00004");
    }

    // AC-26: a typed matricule is unique case-insensitively; the same student may get its own back
    @Test
    void reserveManual_caseInsensitiveAndOwnValue() {
        UUID student = UUID.randomUUID();
        assertThat(inA(() -> sequencer.reserveManual("ol-0001", student))).isTrue();

        assertThat(inA(() -> sequencer.reserveManual("OL-0001", UUID.randomUUID())))
                .isFalse();
        assertThat(inA(() -> sequencer.reserveManual("OL-0001", null))).isFalse();
        assertThat(inA(() -> sequencer.reserveManual("Ol-0001", student))).isTrue();
        assertThatThrownBy(() -> inA(() -> sequencer.reserveManual("bad value", null)))
                .isInstanceOf(IllegalArgumentException.class);
    }

    // AC-23 / rule 7: a deleted student's matricule is never reissued (automatic or manual)
    @Test
    void reserve_afterStudentDeleted_neverReissued() {
        StudentTestData data = new StudentTestData(fixture);
        UUID family = data.family(ORG_A);
        UUID student = data.student(ORG_A, family, ESTABLISHMENT_A1, "00001");
        fixture.asOwner(() -> fixture.owner()
                .sql("DELETE FROM student WHERE id = ?")
                .param(student)
                .update());

        assertThat(inA(sequencer::reserveNext)).isEqualTo("00002");
        assertThat(inA(() -> sequencer.reserveManual("00001", UUID.randomUUID())))
                .isFalse();
        // the app role cannot delete a reservation
        assertThatThrownBy(() ->
                        inA(() -> jdbcClient.sql("DELETE FROM used_matricule").update()))
                .hasStackTraceContaining("permission denied");
    }

    // AC-27: prefix and width apply to the next value; width is a minimum; the number continues
    @Test
    void reserveNext_prefixAndWidthChanged_numberContinues() {
        assertThat(inA(sequencer::reserveNext)).isEqualTo("00001");
        setSettings(ORG_A, "OL-", 4, null);

        assertThat(inA(sequencer::reserveNext)).isEqualTo("OL-0002");
        setSettings(ORG_A, "", 4, 12345L);
        assertThat(inA(sequencer::reserveNext)).isEqualTo("12345");
    }

    // design 5: a rolled-back creation rolls next_number and the reservation back
    @Test
    void reserveNext_rolledBack_nothingConsumed() {
        assertThatThrownBy(() -> inA(() -> {
                    sequencer.reserveNext();
                    throw new IllegalStateException("creation failed");
                }))
                .hasMessage("creation failed");

        assertThat(inA(sequencer::reserveNext)).isEqualTo("00001");
    }

    // design 5: bind records the student; binding another student to a held key fails
    @Test
    void bind_reservedKey_recordsStudent() {
        UUID student = UUID.randomUUID();
        String matricule = inA(() -> {
            String value = sequencer.reserveNext();
            sequencer.bind(value, student);
            return value;
        });

        assertThat(fixture.asOwner(() -> fixture.owner()
                        .sql("SELECT student_id FROM used_matricule WHERE tenant_id = ? AND matricule_key = ?")
                        .params(ORG_A, matricule)
                        .query(UUID.class)
                        .single()))
                .isEqualTo(student);
        assertThatThrownBy(() -> inA(() -> {
                    sequencer.bind(matricule, UUID.randomUUID());
                    return null;
                }))
                .isInstanceOf(IllegalStateException.class);
    }

    // ADR-0005: one sequence per organization; B's numbering does not move A's
    @Test
    void reserveNext_twoTenants_independentSequences() {
        assertThat(inA(sequencer::reserveNext)).isEqualTo("00001");
        assertThat(inA(sequencer::reserveNext)).isEqualTo("00002");

        assertThat(fixture.asTenant(ORG_B, OWNER_B, sequencer::reserveNext)).isEqualTo("00001");
        assertThat(fixture.asTenant(ORG_B, OWNER_B, () -> sequencer.reserveManual("00002", null)))
                .isTrue();
        assertThat(inA(sequencer::reserveNext)).isEqualTo("00003");
    }

    // AC-25 / design 5 concurrency: 20 parallel registrations -> 20 distinct consecutive matricules, no
    // deadlock (they wait on the numbering row)
    @Test
    void reserveNext_twentyConcurrentTransactions_distinctConsecutive() throws Exception {
        inA(() -> {
            sequencer.ensureSettingsRow();
            return null;
        });
        int count = 20;
        CountDownLatch start = new CountDownLatch(1);
        ExecutorService pool = Executors.newFixedThreadPool(count);
        try {
            List<Future<String>> results = new ArrayList<>();
            for (int i = 0; i < count; i++) {
                results.add(pool.submit(() -> {
                    start.await();
                    return inA(() -> {
                        String matricule = sequencer.reserveNext();
                        sequencer.bind(matricule, UUID.randomUUID());
                        return matricule;
                    });
                }));
            }
            start.countDown();
            List<String> matricules = new ArrayList<>();
            for (Future<String> result : results) {
                matricules.add(result.get(60, TimeUnit.SECONDS));
            }

            assertThat(matricules)
                    .doesNotHaveDuplicates()
                    .containsExactlyInAnyOrderElementsOf(IntStream.rangeClosed(1, count)
                            .mapToObj("%05d"::formatted)
                            .toList());
        } finally {
            pool.shutdownNow();
        }
    }

    /** A sequencer whose first {@code staleProbes} probes return 1, as if a manual entry won the race. */
    private MatriculeSequencer racing(int staleProbes) {
        int[] calls = {0};
        return new MatriculeSequencer(jdbcClient, tenantContext) {
            @Override
            long firstFree(UUID tenantId, Settings settings) {
                return calls[0]++ < staleProbes ? 1 : super.firstFree(tenantId, settings);
            }
        };
    }

    // review #4: the probed value taken concurrently (by a manual entry) -> probed again once
    @Test
    void reserveNext_takenBetweenProbeAndInsert_retriedOnce() {
        assertThat(inA(() -> sequencer.reserveManual("00001", null))).isTrue();

        assertThat(inA(racing(1)::reserveNext)).isEqualTo("00002");
        assertThat(inA(() -> sequencer.settings().nextNumber())).isEqualTo(3);
    }

    // review #4: still taken after the retry -> 409 resource.conflict (not a 500)
    @Test
    void reserveNext_takenTwice_409ResourceConflict() {
        assertThat(inA(() -> sequencer.reserveManual("00001", null))).isTrue();

        assertThatThrownBy(() -> inA(racing(2)::reserveNext))
                .isInstanceOfSatisfying(ApiProblemException.class, problem -> {
                    assertThat(problem.getStatus()).isEqualTo(HttpStatus.CONFLICT);
                    assertThat(problem.getCode()).isEqualTo("resource.conflict");
                });
    }

    private <T> T inA(Supplier<T> action) {
        return fixture.asTenant(ORG_A, OWNER_A, action);
    }

    private void setSettings(UUID tenantId, String prefix, int width, Long nextNumber) {
        fixture.asOwner(() -> fixture.owner()
                .sql(
                        "UPDATE student_numbering SET prefix = ?, width = ?, next_number = coalesce(?::bigint, next_number)"
                                + " WHERE tenant_id = ?")
                .params(prefix, width, nextNumber, tenantId)
                .update());
    }
}
