package com.myschool.shared.tenant.internal;

import com.myschool.shared.tenant.TenantScope;
import org.jspecify.annotations.Nullable;

/**
 * Thread-bound {@link TenantScope}. Binding is restricted (ArchUnit {@code TenantContextBindingArchTest}):
 * only the identity {@code TenantResolutionFilter}, {@code TenantContextTaskDecorator} and
 * {@code TenantContext#runAsPlatform} may call {@link #bind}, {@link #restore} or {@link #clear}.
 * Reading is free.
 */
public final class TenantContextHolder {

    private static final ThreadLocal<TenantScope> SCOPE = new ThreadLocal<>();

    private TenantContextHolder() {}

    public static @Nullable TenantScope get() {
        return SCOPE.get();
    }

    public static void bind(TenantScope scope) {
        SCOPE.set(scope);
    }

    /** Restores a previously captured scope ({@code null} = none). */
    public static void restore(@Nullable TenantScope previous) {
        if (previous == null) {
            SCOPE.remove();
        } else {
            SCOPE.set(previous);
        }
    }

    public static void clear() {
        SCOPE.remove();
    }
}
