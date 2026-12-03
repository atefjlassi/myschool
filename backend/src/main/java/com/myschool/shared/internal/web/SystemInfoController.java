package com.myschool.shared.internal.web;

import com.myschool.api.SystemApi;
import com.myschool.api.model.SystemInfo;
import java.time.ZoneOffset;
import lombok.RequiredArgsConstructor;
import org.springframework.boot.info.BuildProperties;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.RestController;

/**
 * {@code GET /api/v1/system/info} — public technical endpoint (x-roles: PUBLIC).
 *
 * <p>No {@code @PreAuthorize}: Spring Security is introduced in F-003; the operation is declared
 * {@code security: []} in the contract.
 */
@RestController
@RequiredArgsConstructor
class SystemInfoController implements SystemApi {

    private final BuildProperties buildProperties;

    @Override
    public ResponseEntity<SystemInfo> getSystemInfo() {
        SystemInfo body = new SystemInfo(
                buildProperties.getName(),
                buildProperties.getVersion(),
                buildProperties.getTime().atOffset(ZoneOffset.UTC));
        return ResponseEntity.ok(body);
    }
}
