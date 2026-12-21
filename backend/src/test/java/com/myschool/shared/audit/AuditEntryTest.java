package com.myschool.shared.audit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.myschool.shared.web.ApiProblemException;
import java.lang.reflect.RecordComponent;
import java.util.Arrays;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.dao.OptimisticLockingFailureException;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.AccessDeniedException;

/** F-004 AC-17 / AC-19: audit entry validation, no free text, failure mapping of {@code guard}. */
class AuditEntryTest {

    // AC-17
    @Test
    void builder_validEntry_defaultsToOk() {
        UUID id = UUID.randomUUID();
        AuditEntry entry = AuditEntry.builder("organization.created")
                .tenantId(id)
                .target("ORGANIZATION", id)
                .build();

        assertThat(entry.outcome()).isEqualTo(AuditOutcome.OK);
        assertThat(entry.withOutcome(AuditOutcome.ERROR, "organization.slugTaken")
                        .errorCode())
                .isEqualTo("organization.slugTaken");
    }

    // AC-17: codes only (an email or free text cannot be an action, target type or error code)
    @Test
    void builder_invalidFields_rejected() {
        assertThatThrownBy(() -> AuditEntry.builder("Organization created").build())
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> AuditEntry.builder("organization.created")
                        .target("owner@example.tn", null)
                        .build())
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> AuditEntry.builder("organization.created")
                        .errorCode("owner@example.tn")
                        .build())
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> AuditEntry.builder("organization.created")
                        .reason("x".repeat(201))
                        .build())
                .isInstanceOf(IllegalArgumentException.class);
    }

    // AC-17 (AuditNoPii): the only String components are action, targetType, reason, errorCode, and the F-102
    // contextType (a code, validated like targetType)
    @Test
    void auditEntry_stringComponents_onlyCodesAndReason() {
        assertThat(Arrays.stream(AuditEntry.class.getRecordComponents())
                        .filter(component -> component.getType() == String.class)
                        .map(RecordComponent::getName))
                .containsExactlyInAnyOrder("action", "targetType", "contextType", "reason", "errorCode");
    }

    // AC-19: failure mapping of guard
    @Test
    void failure_exceptionTypes_mappedToOutcomeAndCode() {
        AuditEntry template = AuditEntry.builder("organization.updated").build();

        assertThat(AuditLog.failure(template, new AccessDeniedException("x")))
                .extracting(AuditEntry::outcome, AuditEntry::errorCode)
                .containsExactly(AuditOutcome.DENIED, "auth.forbidden");
        assertThat(AuditLog.failure(
                        template, new ApiProblemException(HttpStatus.FORBIDDEN, "invitation.emailMismatch", "x")))
                .extracting(AuditEntry::outcome, AuditEntry::errorCode)
                .containsExactly(AuditOutcome.DENIED, "invitation.emailMismatch");
        assertThat(AuditLog.failure(
                        template, new ApiProblemException(HttpStatus.CONFLICT, "organization.invalidTransition", "x")))
                .extracting(AuditEntry::outcome, AuditEntry::errorCode)
                .containsExactly(AuditOutcome.ERROR, "organization.invalidTransition");
        // F-006 design 5.4: a business refusal in ProblemCodes.DENIED_CODES is "denied", not "error"
        assertThat(AuditLog.failure(
                        template,
                        new ApiProblemException(HttpStatus.CONFLICT, "invitation.accountInOtherOrganization", "x")))
                .extracting(AuditEntry::outcome, AuditEntry::errorCode)
                .containsExactly(AuditOutcome.DENIED, "invitation.accountInOtherOrganization");
        assertThat(AuditLog.failure(template, new OptimisticLockingFailureException("x")))
                .extracting(AuditEntry::outcome, AuditEntry::errorCode)
                .containsExactly(AuditOutcome.ERROR, "resource.conflict");
        assertThat(AuditLog.failure(template, new IllegalStateException("owner@example.tn")))
                .extracting(AuditEntry::outcome, AuditEntry::errorCode)
                .containsExactly(AuditOutcome.ERROR, "server.error");
    }

    // F-102 design 3.5 (ADR-0010 amendment): context = the aggregate of the target, ids and codes only,
    // type and id together; kept by withOutcome/withTargetId
    @Test
    void context_typeAndId_validatedAndKept() {
        UUID family = UUID.randomUUID();
        AuditEntry entry = AuditEntry.builder("guardian.deleted")
                .target("GUARDIAN", UUID.randomUUID())
                .context("FAMILY", family)
                .build();

        assertThat(entry.contextType()).isEqualTo("FAMILY");
        assertThat(entry.withOutcome(AuditOutcome.DENIED, "auth.forbidden").contextId())
                .isEqualTo(family);
        assertThat(entry.withTargetId(null).contextId()).isEqualTo(family);
        assertThat(AuditEntry.builder("family.viewed")
                        .build()
                        .withContext("FAMILY", family)
                        .contextType())
                .isEqualTo("FAMILY");
        assertThatThrownBy(() -> AuditEntry.builder("guardian.deleted")
                        .context("FAMILY", null)
                        .build())
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> AuditEntry.builder("guardian.deleted")
                        .context(null, family)
                        .build())
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> AuditEntry.builder("guardian.deleted")
                        .context("Famille Ben Salah", family)
                        .build())
                .isInstanceOf(IllegalArgumentException.class);
    }
}
