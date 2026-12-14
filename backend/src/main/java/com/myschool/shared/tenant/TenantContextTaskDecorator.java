package com.myschool.shared.tenant;

import com.myschool.shared.tenant.internal.TenantContextHolder;
import org.springframework.core.task.TaskDecorator;
import org.springframework.stereotype.Component;

/**
 * Copies the caller's {@link TenantScope} into {@code @Async} / Modulith async listener threads and
 * restores the worker's previous scope afterwards. Boot applies a single {@code TaskDecorator} bean
 * to the auto-configured task executor.
 */
@Component
public class TenantContextTaskDecorator implements TaskDecorator {

    @Override
    public Runnable decorate(Runnable runnable) {
        TenantScope captured = TenantContextHolder.get();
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
}
