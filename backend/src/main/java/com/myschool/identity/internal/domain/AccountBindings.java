package com.myschool.identity.internal.domain;

import com.myschool.shared.security.Role;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * F-006 / ADR-0013 section 5: read path of the "one staff account per organization" pre-checks. Calls the
 * {@code SECURITY DEFINER} function {@code account_binding_allows}, which answers one bit (would this
 * membership be allowed?) and reveals no ids or counts. This is the documented exception to ADR-0009
 * section 4; callers are restricted to {@code identity.internal.invitation} (AccountBindingsArchTest).
 *
 * <p>The database trigger stays the authority: a pre-check that passes can still be refused at commit
 * ({@link AccountBindingViolation}).
 */
@Repository
@RequiredArgsConstructor
public class AccountBindings {

    private final JdbcClient jdbcClient;

    /** True when a {@code role} membership of {@code userId} in {@code tenantId} keeps the ADR-0013 rule. */
    @Transactional(propagation = Propagation.MANDATORY)
    public boolean allows(UUID userId, UUID tenantId, Role role) {
        Boolean allowed = jdbcClient
                .sql("SELECT account_binding_allows(:userId, :tenantId, :role)")
                .param("userId", userId)
                .param("tenantId", tenantId)
                .param("role", role.name())
                .query(Boolean.class)
                .single();
        return Boolean.TRUE.equals(allowed);
    }
}
