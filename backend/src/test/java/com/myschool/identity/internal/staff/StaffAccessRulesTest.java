package com.myschool.identity.internal.staff;

import static org.assertj.core.api.Assertions.assertThat;

import com.myschool.shared.security.AccessGrant;
import com.myschool.shared.security.Role;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.MethodSource;

/** F-107 "Who can do what", AC-8, AC-20, AC-24, and F-111 AC-2, AC-3: the whole table, caller x role x place. */
class StaffAccessRulesTest {

    private static final UUID S1 = UUID.randomUUID();
    private static final UUID S2 = UUID.randomUUID();
    private static final UUID S3 = UUID.randomUUID();
    private static final Map<String, UUID> PLACES = new java.util.LinkedHashMap<>();

    static {
        PLACES.put("all", null);
        PLACES.put("s1", S1);
        PLACES.put("s2", S2);
        PLACES.put("s3", S3);
    }

    /** What a caller may do, as {@code ROLE@place}. */
    record Case(String caller, Set<AccessGrant> grants, List<String> gives, List<String> sees) {

        @Override
        public String toString() {
            return caller;
        }
    }

    static Stream<Case> table() {
        // F-111: a teacher always has a school, also for an owner
        List<String> teachers = List.of("TEACHER@s1", "TEACHER@s2", "TEACHER@s3");
        List<String> office = concat(
                teachers,
                List.of(
                        "SECRETARY@all",
                        "SECRETARY@s1",
                        "SECRETARY@s2",
                        "SECRETARY@s3",
                        "ACCOUNTANT@all",
                        "ACCOUNTANT@s1",
                        "ACCOUNTANT@s2",
                        "ACCOUNTANT@s3"));
        List<String> directors = List.of("DIRECTOR@all", "DIRECTOR@s1", "DIRECTOR@s2", "DIRECTOR@s3");
        List<String> ownerGives = concat(directors, office);
        // the place of an owner is always "all"; the rule does not look at it
        List<String> ownerSees = concat(List.of("OWNER@all", "OWNER@s1", "OWNER@s2", "OWNER@s3"), ownerGives);
        return Stream.of(
                new Case("owner", Set.of(grant(Role.OWNER, null)), ownerGives, ownerSees),
                new Case("director of all", Set.of(grant(Role.DIRECTOR, null)), office, office),
                new Case(
                        "director of s1",
                        Set.of(grant(Role.DIRECTOR, S1)),
                        List.of("SECRETARY@s1", "ACCOUNTANT@s1", "TEACHER@s1"),
                        List.of("SECRETARY@all", "SECRETARY@s1", "ACCOUNTANT@all", "ACCOUNTANT@s1", "TEACHER@s1")),
                new Case(
                        "director of s1 and s2",
                        Set.of(grant(Role.DIRECTOR, S1), grant(Role.DIRECTOR, S2)),
                        List.of(
                                "SECRETARY@s1",
                                "SECRETARY@s2",
                                "ACCOUNTANT@s1",
                                "ACCOUNTANT@s2",
                                "TEACHER@s1",
                                "TEACHER@s2"),
                        List.of(
                                "SECRETARY@all",
                                "SECRETARY@s1",
                                "SECRETARY@s2",
                                "ACCOUNTANT@all",
                                "ACCOUNTANT@s1",
                                "ACCOUNTANT@s2",
                                "TEACHER@s1",
                                "TEACHER@s2")),
                new Case(
                        "director of s1, secretary of s2",
                        Set.of(grant(Role.DIRECTOR, S1), grant(Role.SECRETARY, S2)),
                        List.of("SECRETARY@s1", "ACCOUNTANT@s1", "TEACHER@s1"),
                        List.of("SECRETARY@all", "SECRETARY@s1", "ACCOUNTANT@all", "ACCOUNTANT@s1", "TEACHER@s1")),
                nobody("secretary", Role.SECRETARY),
                nobody("accountant", Role.ACCOUNTANT),
                nobody("teacher", Role.TEACHER),
                nobody("parent", Role.PARENT),
                nobody("student", Role.STUDENT),
                new Case("no access", Set.of(), List.of(), List.of()));
    }

    @ParameterizedTest(name = "{0}")
    @MethodSource("table")
    void mayGive_everyRoleAndPlace_asInTheSpec(Case row) {
        assertThat(allowed((role, place) -> StaffAccessRules.mayGive(row.grants(), role, place)))
                .containsExactlyInAnyOrderElementsOf(row.gives());
    }

    @ParameterizedTest(name = "{0}")
    @MethodSource("table")
    void maySee_everyRoleAndPlace_asInTheSpec(Case row) {
        assertThat(allowed((role, place) -> StaffAccessRules.maySee(row.grants(), role, place)))
                .containsExactlyInAnyOrderElementsOf(row.sees());
    }

    // the name typed at activation, or nothing: never the e-mail or the Keycloak id as a name
    @Test
    void typedName_generatedValues_null() {
        assertThat(StaffQueries.typedName("Leila Trabelsi", "leila@example.tn", "kc-1"))
                .isEqualTo("Leila Trabelsi");
        assertThat(StaffQueries.typedName("Leila@example.tn", "leila@example.tn", "kc-1"))
                .isNull();
        assertThat(StaffQueries.typedName("old@example.tn", "leila@example.tn", "kc-1"))
                .isNull();
        assertThat(StaffQueries.typedName("kc-1", null, "kc-1")).isNull();
    }

    private interface Rule {
        boolean test(Role role, UUID place);
    }

    private static List<String> allowed(Rule rule) {
        List<String> allowed = new ArrayList<>();
        for (Role role : Role.values()) {
            PLACES.forEach((name, place) -> {
                if (rule.test(role, place)) {
                    allowed.add(role + "@" + name);
                }
            });
        }
        return allowed;
    }

    private static Case nobody(String caller, Role role) {
        return new Case(caller, Set.of(grant(role, null), grant(role, S1)), List.of(), List.of());
    }

    private static AccessGrant grant(Role role, UUID place) {
        return new AccessGrant(role, place);
    }

    private static List<String> concat(List<String> first, List<String> second) {
        return Stream.concat(first.stream(), second.stream()).toList();
    }
}
