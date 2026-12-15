package com.myschool.shared.tenant;

import com.myschool.shared.tenant.internal.TenantContextHolder;
import org.springframework.core.task.TaskDecorator;
import org.springframework.stereotype.Component;

/**
 * Copies the caller's {@link TenantScope} into {@code @Async} / Modulith async listener threads and
 * restores the worker's previous scope afterwards. Boot applies a single {@code TaskDecorator} bean
 * to the auto-configured task executor.
 *
 * <p>The platform bypass is never propagated: a task started inside {@code runAsPlatform} (or {@code
 * runAsPlatformInTenant}) runs with the user only (no tenant, no RLS bypass). Async platform work must call {@code runAsPlatform}
 * itself (role check + {@code platform_access} log).
 */
@Component
public class TenantContextTaskDecorator implements TaskDecorator {

    @Override
    public Runnable decorate(Runnable runnable) {
        TenantScope captured = withoutPlatform(TenantContextHolder.get());
        return () -> {
            TenantScope previous = TenantContextHolder.get();
            TenantContextHolder.restore(captured);
            try {
                runnable.run();
            } finally {
                TenantContextHolder.restore(previous);
            }
        };
    }

    static TenantScope withoutPlatform(TenantScope scope) {
        if (scope == null || (!scope.platform() && !scope.platformEntry())) {
            return scope;
        }
        return scope.userId() == null ? null : TenantScope.user(scope.userId());
    }
}
