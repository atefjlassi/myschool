package com.myschool.shared.tenant;

import static com.myschool.testsupport.TenantFixture.ORG_A;
import static com.myschool.testsupport.TenantFixture.ORG_B;
import static com.myschool.testsupport.TenantFixture.OWNER_A;
import static com.myschool.testsupport.TenantFixture.OWNER_B;
import static org.assertj.core.api.Assertions.assertThat;

import com.myschool.testsupport.TenantFixture;
import com.myschool.testsupport.TenantIsolationTest;
import com.myschool.testsupport.TenantTestSupport;
import java.util.ArrayList;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

/** AC-3: REQUIRED joins keep the outer settings; REQUIRES_NEW gets its own (separate connection). */
@TenantIsolationTest
@RequiredArgsConstructor
class TenantTransactionPropagationIT {

    private final TenantFixture fixture;
    private final JdbcClient jdbcClient;
    private final PlatformTransactionManager transactionManager;

    @BeforeEach
    void setUp() {
        fixture.reset();
    }

    // AC-3
    @Test
    void requiresNew_otherScope_hasOwnSettingsAndOuterKeepsItsOwn() {
        List<String> seen = new ArrayList<>();
        TransactionTemplate requiresNew = new TransactionTemplate(transactionManager);
        requiresNew.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);

        fixture.asTenant(ORG_A, OWNER_A, () -> {
            seen.add(tenantSetting());
            TenantTestSupport.bind(TenantScope.tenant(OWNER_B.id(), ORG_B));
            seen.add(requiresNew.execute(status -> tenantSetting()));
            TenantTestSupport.bind(TenantScope.tenant(OWNER_A.id(), ORG_A));
            seen.add(tenantSetting());
            return null;
        });

        assertThat(seen).containsExactly(ORG_A.toString(), ORG_B.toString(), ORG_A.toString());
    }

    // AC-3: a joined (REQUIRED) inner transaction does not re-run set_config
    @Test
    void required_innerTransaction_keepsOuterSettings() {
        String inner = fixture.asTenant(ORG_A, OWNER_A, () -> {
            TenantTestSupport.bind(TenantScope.tenant(OWNER_B.id(), ORG_B));
            return new TransactionTemplate(transactionManager).execute(status -> tenantSetting());
        });

        assertThat(inner).isEqualTo(ORG_A.toString());
    }

    private String tenantSetting() {
        return jdbcClient
                .sql("SELECT current_setting('app.tenant_id', true)")
                .query(String.class)
                .single();
    }
}
