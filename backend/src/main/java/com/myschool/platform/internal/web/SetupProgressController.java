package com.myschool.platform.internal.web;

import com.myschool.api.SetupApi;
import com.myschool.api.model.SetupProgress;
import com.myschool.api.model.SetupStepCompletion;
import com.myschool.platform.internal.service.SetupProgressService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.RestController;

/**
 * {@code /api/v1/setup-progress/**} (F-101 design 5, AC-1). The per-step role rules (OWNER for
 * organization steps, establishment scope for the others) are checked by the service.
 */
@RestController
@RequiredArgsConstructor
class SetupProgressController implements SetupApi {

    private final SetupProgressService setupProgressService;

    @Override
    @PreAuthorize("hasAnyRole('OWNER', 'DIRECTOR')")
    public ResponseEntity<SetupProgress> getSetupProgress() {
        return ResponseEntity.ok(SetupWebMapper.toProgress(setupProgressService.get()));
    }

    @Override
    @PreAuthorize("hasAnyRole('OWNER', 'DIRECTOR')")
    public ResponseEntity<SetupProgress> completeSetupStep(SetupStepCompletion request) {
        return ResponseEntity.ok(SetupWebMapper.toProgress(
                setupProgressService.complete(SetupWebMapper.toStep(request.getStep()), request.getEstablishmentId())));
    }
}
