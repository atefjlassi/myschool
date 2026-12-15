package com.myschool.testsupport;

import com.myschool.TestcontainersConfiguration;
import java.lang.annotation.Documented;
import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;

/**
 * Tenant-isolation test harness (AC-6): full context on Testcontainers PostgreSQL (app role, RLS
 * active), MockMvc, real signed JWTs ({@link TestJwtIssuer}), and a {@link TenantFixture} with two
 * tenants. Typical use:
 *
 * <pre>{@code
 * @TenantIsolationTest
 * @RequiredArgsConstructor
 * class InvoiceTenantIsolationIT {
 *     private final TenantFixture fixture;
 *     private final MockMvcTester mvc;
 *
 *     @BeforeEach void setUp() { fixture.reset(); }
 *
 *     @Test void list_asTenantB_doesNotSeeTenantA() {
 *         fixture.asTenant(ORG_A, OWNER_A, () -> repository.save(...));
 *         assertThat(fixture.asTenant(ORG_B, OWNER_B, repository::findAll)).isEmpty();
 *         assertThat(mvc.get().uri("/api/v1/invoices").header(AUTHORIZATION, fixture.bearer(OWNER_B, ORG_B)))...
 *     }
 * }
 * }</pre>
 */
@Target(ElementType.TYPE)
@Retention(RetentionPolicy.RUNTIME)
@Documented
@SpringBootTest
@AutoConfigureMockMvc
@Import({TestcontainersConfiguration.class, TenantTestConfiguration.class})
public @interface TenantIsolationTest {}
