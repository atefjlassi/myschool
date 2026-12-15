package com.myschool.shared.internal.web;

import com.myschool.api.SystemApi;
import com.myschool.api.model.SystemInfo;
import java.time.Instant;
import java.time.ZoneOffset;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.boot.info.BuildProperties;
import org.springframework.core.env.Environment;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.RestController;

/**
 * {@code GET /api/v1/system/info} — public technical endpoint (x-roles: PUBLIC).
 *
 * <p>Public: {@code security: []} in the contract, {@code permitAll} in the security filter chain and
 * an explicit {@code @PreAuthorize("permitAll()")} (every endpoint declares its access rule).
 *
 * <p>{@link BuildProperties} only exists when the Maven {@code build-info} goal ran; when the app
 * is started from an IDE without it, development fallbacks are returned instead of failing startup.
 */
@RestController
@RequiredArgsConstructor
class SystemInfoController implements SystemApi {

    static final String DEV_VERSION = "dev";

    private final ObjectProvider<BuildProperties> buildProperties;
    private final Environment environment;

    @Override
    @PreAuthorize("permitAll()")
    public ResponseEntity<SystemInfo> getSystemInfo() {
        BuildProperties build = buildProperties.getIfAvailable();
        SystemInfo body = build != null
                ? new SystemInfo(
                        build.getName(), build.getVersion(), build.getTime().atOffset(ZoneOffset.UTC))
                : new SystemInfo(
                        environment.getProperty("spring.application.name", "myschool-backend"),
                        DEV_VERSION,
                        Instant.now().atOffset(ZoneOffset.UTC));
        return ResponseEntity.ok(body);
    }
}
