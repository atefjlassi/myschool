package com.myschool.shared.tenant.internal;

import com.myschool.shared.tenant.TenantScope;
import jakarta.persistence.EntityManager;
import jakarta.persistence.EntityManagerFactory;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.SQLException;
import java.util.UUID;
import org.hibernate.Session;
import org.springframework.orm.jpa.JpaTransactionManager;
import org.springframework.orm.jpa.vendor.HibernateJpaDialect;
import org.springframework.transaction.TransactionDefinition;

/**
 * {@link JpaTransactionManager} that sets the RLS settings at the start of every physical transaction
 * (ADR-0009, F-002 design section 4.3):
 *
 * <pre>
 * SELECT set_config('app.tenant_id', ?, true), set_config('app.user_id', ?, true), set_config('app.platform', ?, true)
 * </pre>
 *
 * <p>{@code is_local = true}: PostgreSQL drops the values at COMMIT/ROLLBACK, before the connection
 * returns to the pool, so a pooled connection never carries a tenant. {@code REQUIRED} joins keep the
 * outer settings; {@code REQUIRES_NEW} begins its own transaction (and settings).
 *
 * <p>The statement runs in the {@link HibernateJpaDialect#beginTransaction} step of {@code doBegin},
 * on the transaction's connection, so a failure is handled by {@code doBegin}'s own cleanup (rollback,
 * close) and the transaction never starts without its settings.
 */
public class TenantAwareJpaTransactionManager extends JpaTransactionManager {

    static final String SET_TENANT_SETTINGS = "SELECT set_config('app.tenant_id', ?, true),"
            + " set_config('app.user_id', ?, true), set_config('app.platform', ?, true)";

    public TenantAwareJpaTransactionManager(EntityManagerFactory entityManagerFactory) {
        super(entityManagerFactory);
        setJpaDialect(new TenantSettingsJpaDialect());
    }

    /** {@code super} re-applies the EntityManagerFactory's own dialect: install ours again afterwards. */
    @Override
    public void afterPropertiesSet() {
        super.afterPropertiesSet();
        setJpaDialect(new TenantSettingsJpaDialect());
    }

    static final class TenantSettingsJpaDialect extends HibernateJpaDialect {

        @Override
        public Object beginTransaction(EntityManager entityManager, TransactionDefinition definition)
                throws SQLException {
            Object transactionData = super.beginTransaction(entityManager, definition);
            TenantScope scope = TenantContextHolder.get();
            entityManager.unwrap(Session.class).doWork(connection -> applySettings(connection, scope));
            return transactionData;
        }
    }

    static void applySettings(Connection connection, TenantScope scope) throws SQLException {
        try (PreparedStatement statement = connection.prepareStatement(SET_TENANT_SETTINGS)) {
            statement.setString(1, scope == null ? "" : text(scope.tenantId()));
            statement.setString(2, scope == null ? "" : text(scope.userId()));
            statement.setString(3, scope != null && scope.platform() ? "on" : "");
            statement.execute();
        }
    }

    private static String text(UUID value) {
        return value == null ? "" : value.toString();
    }
}
