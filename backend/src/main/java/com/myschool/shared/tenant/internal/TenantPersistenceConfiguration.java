package com.myschool.shared.tenant.internal;

import com.myschool.shared.tenant.TenantScope;
import jakarta.persistence.EntityManagerFactory;
import java.util.Optional;
import java.util.UUID;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.boot.transaction.autoconfigure.TransactionManagerCustomizers;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.data.domain.AuditorAware;
import org.springframework.data.jpa.repository.config.EnableJpaAuditing;
import org.springframework.transaction.PlatformTransactionManager;

/**
 * Replaces Boot's {@code transactionManager} ({@code @ConditionalOnMissingBean}) with the
 * tenant-aware one and enables JPA auditing with the current {@code app_user.id} as auditor.
 */
@Configuration(proxyBeanMethods = false)
@EnableJpaAuditing(auditorAwareRef = "tenantAuditorAware")
class TenantPersistenceConfiguration {

    @Bean
    PlatformTransactionManager transactionManager(
            EntityManagerFactory entityManagerFactory, ObjectProvider<TransactionManagerCustomizers> customizers) {
        TenantAwareJpaTransactionManager transactionManager =
                new TenantAwareJpaTransactionManager(entityManagerFactory);
        customizers.ifAvailable(c -> c.customize(transactionManager));
        return transactionManager;
    }

    @Bean
    AuditorAware<UUID> tenantAuditorAware() {
        return () -> {
            TenantScope scope = TenantContextHolder.get();
            return scope == null ? Optional.empty() : Optional.ofNullable(scope.userId());
        };
    }
}
