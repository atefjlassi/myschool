package com.myschool.platform.internal.service;

import static com.myschool.platform.internal.service.PlatformAuditActions.SETUP_COMPLETED;
import static com.myschool.platform.internal.service.PlatformAuditActions.TARGET_ORGANIZATION;

import com.myschool.platform.SetupStep;
import com.myschool.platform.SetupStepRequirement;
import com.myschool.platform.internal.domain.Establishment;
import com.myschool.platform.internal.domain.EstablishmentRepository;
import com.myschool.platform.internal.domain.SetupProgressEntry;
import com.myschool.platform.internal.domain.SetupProgressRepository;
import com.myschool.shared.audit.AuditEntry;
import com.myschool.shared.audit.AuditLog;
import com.myschool.shared.persistence.DataIntegrity;
import com.myschool.shared.persistence.Transactions;
import com.myschool.shared.security.EstablishmentAccess;
import com.myschool.shared.security.EstablishmentScope;
import com.myschool.shared.tenant.TenantContext;
import com.myschool.shared.web.ApiProblemException;
import com.myschool.shared.web.FieldValidationException;
import com.myschool.shared.web.ProblemCodes;
import java.time.Clock;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.jspecify.annotations.Nullable;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;

/**
 * Setup wizard progress (F-101 design 5, AC-1). {@code nextStep} follows the order {@code
 * ORGANIZATION, ESTABLISHMENTS}, then per establishment (oldest first) {@code ACADEMIC_YEAR, LEVELS,
 * CLASSES, SERVICES}, then {@code DONE}; organization steps and {@code DONE} only count for an {@code
 * OWNER}. Completion is idempotent and checks the step's requirements ({@link SetupStepRequirement}
 * SPI); {@code DONE} is audited {@code setup.completed}.
 */
@Service
@RequiredArgsConstructor
public class SetupProgressService {

    static final String OWNER = "OWNER";
    static final String[] STAFF_ROLES = {"OWNER", "DIRECTOR"};
    static final String UNIQUE_STEP = "uq_setup_progress_step";
    static final String ESTABLISHMENT_ID = "establishmentId";

    private final SetupProgressRepository progressRepository;
    private final EstablishmentRepository establishmentRepository;
    private final ObjectProvider<SetupStepRequirement> requirements;
    private final EstablishmentAccess establishmentAccess;
    private final TenantContext tenantContext;
    private final AuditLog auditLog;
    private final Transactions transactions;
    private final Clock clock;

    /** Status of one step; {@code completedAt} null while not completed. */
    public record StepStatus(SetupStep step, @Nullable Instant completedAt) {}

    /** The establishment steps of one establishment. */
    public record EstablishmentProgress(
            UUID establishmentId, String nameFr, @Nullable String nameAr, List<StepStatus> steps) {}

    /** The next step to do; {@code establishmentId} for establishment steps. */
    public record NextStep(SetupStep step, @Nullable UUID establishmentId) {}

    /** Progress as seen by the caller. */
    public record ProgressView(
            boolean completed,
            @Nullable Instant completedAt,
            @Nullable NextStep nextStep,
            List<StepStatus> organizationSteps,
            List<EstablishmentProgress> establishments) {}

    public ProgressView get() {
        boolean owner = establishmentAccess.hasAnyRole(OWNER);
        EstablishmentScope scope = establishmentAccess.scope(STAFF_ROLES);
        return transactions.readOnly(() -> view(owner, scope));
    }

    /** Marks {@code step} completed (design 5); returns the progress after it. */
    public ProgressView complete(SetupStep step, @Nullable UUID establishmentId) {
        boolean owner = establishmentAccess.hasAnyRole(OWNER);
        checkRoleAndShape(step, establishmentId, owner);
        EstablishmentScope scope = establishmentAccess.scope(STAFF_ROLES);
        if (step == SetupStep.DONE) {
            AuditEntry template = AuditEntry.builder(SETUP_COMPLETED)
                    .tenantId(tenantContext.requireTenant())
                    .target(TARGET_ORGANIZATION, tenantContext.requireTenant())
                    .build();
            // the concurrent-completion race is resolved inside the guard: it is not a failure to audit
            return auditLog.guard(
                    template,
                    () -> idempotent(() -> transactions.inTransaction(
                            () -> completeInTransaction(step, null, owner, scope, template))));
        }
        return idempotent(() ->
                transactions.inTransaction(() -> completeInTransaction(step, establishmentId, owner, scope, null)));
    }

    /** A unique violation on the step means it was completed concurrently: answer the progress (idempotent). */
    private ProgressView idempotent(java.util.function.Supplier<ProgressView> completion) {
        try {
            return completion.get();
        } catch (DataIntegrityViolationException e) {
            if (DataIntegrity.isUniqueViolation(e, UNIQUE_STEP)) {
                return get();
            }
            throw e;
        }
    }

    // ---------------------------------------------------------------------------------- helpers

    private void checkRoleAndShape(SetupStep step, @Nullable UUID establishmentId, boolean owner) {
        if (step.isOrganizationStep()) {
            if (!owner) {
                throw new AccessDeniedException("Organization setup steps are OWNER-only");
            }
            if (establishmentId != null) {
                throw new FieldValidationException(ESTABLISHMENT_ID, ProblemCodes.VALIDATION_INVALID);
            }
            return;
        }
        if (establishmentId == null) {
            if (!establishmentAccess.hasAnyRole(STAFF_ROLES)) {
                throw new AccessDeniedException("Setup requires OWNER or DIRECTOR");
            }
            throw new FieldValidationException(ESTABLISHMENT_ID, ProblemCodes.VALIDATION_REQUIRED);
        }
        if (!establishmentAccess.can(establishmentId, STAFF_ROLES)) {
            throw new AccessDeniedException("Establishment outside the caller's scope");
        }
    }

    private ProgressView completeInTransaction(
            SetupStep step,
            @Nullable UUID establishmentId,
            boolean owner,
            EstablishmentScope scope,
            @Nullable AuditEntry audit) {
        List<Establishment> establishments = establishmentRepository.findAllByOrderByCreatedAtAscIdAsc();
        if (establishmentId != null
                && establishments.stream().noneMatch(e -> e.getId().equals(establishmentId))) {
            throw ApiProblemException.notFound(ProblemCodes.ESTABLISHMENT_NOT_FOUND);
        }
        Map<Key, Instant> completed = completedSteps();
        if (completed.containsKey(new Key(step, establishmentId))) {
            return view(owner, scope);
        }
        checkRequirements(step, establishmentId, establishments, completed);
        progressRepository.saveAndFlush(SetupProgressEntry.builder()
                .step(step)
                .establishmentId(establishmentId)
                .completedAt(Instant.now(clock).truncatedTo(ChronoUnit.MICROS))
                .completedBy(tenantContext.currentUserId().orElse(null))
                .build());
        if (audit != null) {
            auditLog.record(audit);
        }
        return view(owner, scope);
    }

    private void checkRequirements(
            SetupStep step,
            @Nullable UUID establishmentId,
            List<Establishment> establishments,
            Map<Key, Instant> completed) {
        switch (step) {
            case ORGANIZATION -> {
                // the organization exists (F-004); nothing else is required
            }
            case ESTABLISHMENTS -> {
                if (establishments.isEmpty()) {
                    throw ApiProblemException.conflict(ProblemCodes.SETUP_STEP_INCOMPLETE);
                }
            }
            case ACADEMIC_YEAR, LEVELS, CLASSES, SERVICES -> {
                boolean satisfied = requirements
                        .orderedStream()
                        .filter(requirement -> requirement.step() == step)
                        .allMatch(requirement -> requirement.isSatisfied(establishmentId));
                if (!satisfied) {
                    throw ApiProblemException.conflict(ProblemCodes.SETUP_STEP_INCOMPLETE);
                }
            }
            case DONE -> {
                boolean complete = completed.containsKey(new Key(SetupStep.ORGANIZATION, null))
                        && completed.containsKey(new Key(SetupStep.ESTABLISHMENTS, null))
                        && establishments.stream()
                                .allMatch(e -> SetupStep.ESTABLISHMENT_STEPS.stream()
                                        .allMatch(s -> completed.containsKey(new Key(s, e.getId()))));
                if (!complete) {
                    throw ApiProblemException.conflict(ProblemCodes.SETUP_INCOMPLETE);
                }
            }
        }
    }

    private ProgressView view(boolean owner, EstablishmentScope scope) {
        Map<Key, Instant> completed = completedSteps();
        List<Establishment> visible = establishmentRepository.findAllByOrderByCreatedAtAscIdAsc().stream()
                .filter(e -> scope.includes(e.getId()))
                .toList();
        Instant doneAt = completed.get(new Key(SetupStep.DONE, null));

        List<StepStatus> organizationSteps = new ArrayList<>();
        NextStep next = null;
        if (owner) {
            for (SetupStep step : List.of(SetupStep.ORGANIZATION, SetupStep.ESTABLISHMENTS)) {
                Instant at = completed.get(new Key(step, null));
                organizationSteps.add(new StepStatus(step, at));
                if (at == null && next == null) {
                    next = new NextStep(step, null);
                }
            }
        }
        List<EstablishmentProgress> establishments = new ArrayList<>();
        for (Establishment establishment : visible) {
            List<StepStatus> steps = new ArrayList<>();
            for (SetupStep step : SetupStep.ESTABLISHMENT_STEPS) {
                Instant at = completed.get(new Key(step, establishment.getId()));
                steps.add(new StepStatus(step, at));
                if (at == null && next == null) {
                    next = new NextStep(step, establishment.getId());
                }
            }
            establishments.add(new EstablishmentProgress(
                    establishment.getId(), establishment.getNameFr(), establishment.getNameAr(), steps));
        }
        if (owner) {
            organizationSteps.add(new StepStatus(SetupStep.DONE, doneAt));
            if (next == null && doneAt == null) {
                next = new NextStep(SetupStep.DONE, null);
            }
        }
        if (doneAt != null) {
            next = null;
        }
        return new ProgressView(doneAt != null, doneAt, next, organizationSteps, establishments);
    }

    private Map<Key, Instant> completedSteps() {
        Map<Key, Instant> completed = new HashMap<>();
        for (SetupProgressEntry entry : progressRepository.findAllByOrderByCompletedAtAsc()) {
            completed.put(new Key(entry.getStep(), entry.getEstablishmentId()), entry.getCompletedAt());
        }
        return completed;
    }

    private record Key(SetupStep step, @Nullable UUID establishmentId) {}
}
