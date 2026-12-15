package com.myschool.shared.tenant;

import static org.assertj.core.api.Assertions.assertThat;

import com.myschool.shared.tenant.internal.TenantContextHolder;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;

class TenantContextTaskDecoratorTest {

    private static final UUID USER = UUID.randomUUID();
    private static final UUID TENANT = UUID.randomUUID();

    private final TenantContextTaskDecorator decorator = new TenantContextTaskDecorator();

    @AfterEach
    void tearDown() {
        TenantContextHolder.clear();
    }

    // AC-5: the RLS bypass never leaks into async work started inside runAsPlatform
    @Test
    void decorate_platformScope_runsTaskWithUserOnlyScope() throws Exception {
        TenantContextHolder.bind(new TenantScope(USER, null, true));

        assertThat(runOnOtherThread()).isEqualTo(TenantScope.user(USER));
    }

    @Test
    void decorate_platformScopeWithoutUser_runsTaskWithoutScope() throws Exception {
        TenantContextHolder.bind(new TenantScope(null, null, true));

        assertThat(runOnOtherThread()).isNull();
    }

    @Test
    void decorate_tenantScope_propagatedAsIs() throws Exception {
        TenantContextHolder.bind(TenantScope.tenant(USER, TENANT));

        assertThat(runOnOtherThread()).isEqualTo(TenantScope.tenant(USER, TENANT));
    }

    @Test
    void decorate_afterTask_workerScopeCleared() throws Exception {
        TenantContextHolder.bind(TenantScope.tenant(USER, TENANT));
        Runnable task = decorator.decorate(() -> {});

        try (ExecutorService worker = Executors.newSingleThreadExecutor()) {
            TenantScope after = CompletableFuture.supplyAsync(
                            () -> {
                                task.run();
                                return TenantContextHolder.get();
                            },
                            worker)
                    .get();

            assertThat(after).isNull();
        }
    }

    private TenantScope runOnOtherThread() throws Exception {
        AtomicReference<TenantScope> seen = new AtomicReference<>();
        Runnable task = decorator.decorate(() -> seen.set(TenantContextHolder.get()));
        try (ExecutorService worker = Executors.newSingleThreadExecutor()) {
            worker.submit(task).get();
        }
        return seen.get();
    }
}
