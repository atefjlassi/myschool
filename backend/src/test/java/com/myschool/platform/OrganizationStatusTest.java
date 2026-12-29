package com.myschool.platform;

import static com.myschool.platform.OrganizationStatus.ACTIVE;
import static com.myschool.platform.OrganizationStatus.ARCHIVED;
import static com.myschool.platform.OrganizationStatus.SUSPENDED;
import static com.myschool.platform.OrganizationStatus.TRIAL;
import static org.assertj.core.api.Assertions.assertThat;

import java.util.EnumSet;
import java.util.Set;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;

/** F-004 AC-7: the full 4x4 transition matrix, including same-status transitions. */
class OrganizationStatusTest {

    private static final Set<String> ALLOWED = Set.of(
            "TRIAL->ACTIVE",
            "TRIAL->SUSPENDED",
            "ACTIVE->SUSPENDED",
            "SUSPENDED->ACTIVE",
            "SUSPENDED->ARCHIVED",
            "ARCHIVED->SUSPENDED");

    // AC-7
    @ParameterizedTest
    @EnumSource(OrganizationStatus.class)
    void canTransitionTo_everyTarget_onlyTheFiveAllowedTransitions(OrganizationStatus from) {
        for (OrganizationStatus to : OrganizationStatus.values()) {
            assertThat(from.canTransitionTo(to)).as(from + "->" + to).isEqualTo(ALLOWED.contains(from + "->" + to));
        }
    }

    // AC-7: allowedTransitions exposes the same table (never the same status)
    @ParameterizedTest
    @EnumSource(OrganizationStatus.class)
    void allowedTransitions_eachStatus_matchesCanTransitionTo(OrganizationStatus from) {
        Set<OrganizationStatus> expected = EnumSet.noneOf(OrganizationStatus.class);
        for (OrganizationStatus to : OrganizationStatus.values()) {
            if (from.canTransitionTo(to)) {
                expected.add(to);
            }
        }
        assertThat(from.allowedTransitions()).isEqualTo(expected).doesNotContain(from);
    }

    // AC-7: an archived organization only comes back suspended
    @ParameterizedTest
    @EnumSource(OrganizationStatus.class)
    void isOpen_onlyTrialAndActive(OrganizationStatus status) {
        assertThat(status.isOpen()).isEqualTo(status == TRIAL || status == ACTIVE);
        assertThat(ARCHIVED.allowedTransitions()).containsExactly(SUSPENDED);
        assertThat(SUSPENDED.allowedTransitions()).containsExactlyInAnyOrder(ACTIVE, ARCHIVED);
    }
}
