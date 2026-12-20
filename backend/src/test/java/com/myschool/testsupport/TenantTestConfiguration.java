package com.myschool.testsupport;

import com.myschool.identity.internal.invitation.PublicInvitationRateLimiter;
import com.myschool.identity.internal.security.JwtValidation;
import com.myschool.identity.internal.security.MembershipAuthorities;
import com.myschool.identity.internal.security.UserProvisioner;
import com.myschool.platform.internal.service.OrganizationStatusCache;
import com.myschool.shared.tenant.TenantContext;
import com.myschool.student.internal.service.FamilyLookupRateLimiter;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder;
import org.springframework.transaction.PlatformTransactionManager;
import org.testcontainers.postgresql.PostgreSQLContainer;

/** Beans of the tenant-isolation harness ({@link TenantIsolationTest}). */
@TestConfiguration(proxyBeanMethods = false)
@Import({TenantProbeController.class, FailureProbeController.class})
public class TenantTestConfiguration {

    @Bean
    TestJwtIssuer testJwtIssuer() {
        return new TestJwtIssuer();
    }

    /** Same validators as production (issuer, audience, timestamps), test signing key instead of JWKS. */
    @Bean
    @Primary
    JwtDecoder testJwtDecoder(TestJwtIssuer issuer) {
        NimbusJwtDecoder decoder =
                NimbusJwtDecoder.withPublicKey(issuer.publicKey()).build();
        decoder.setJwtValidator(JwtValidation.validator(TestJwtIssuer.ISSUER, TestJwtIssuer.AUDIENCE));
        return decoder;
    }

    @Bean
    TenantFixture tenantFixture(
            PostgreSQLContainer postgres,
            PlatformTransactionManager transactionManager,
            TestJwtIssuer issuer,
            TenantContext tenantContext,
            UserProvisioner userProvisioner,
            MembershipAuthorities membershipAuthorities,
            OrganizationStatusCache organizationStatusCache,
            RecordingEmailSender recordingEmailSender,
            PublicInvitationRateLimiter publicInvitationRateLimiter,
            FamilyLookupRateLimiter familyLookupRateLimiter) {
        return new TenantFixture(
                postgres,
                transactionManager,
                issuer,
                tenantContext,
                userProvisioner,
                membershipAuthorities,
                organizationStatusCache,
                recordingEmailSender,
                publicInvitationRateLimiter,
                familyLookupRateLimiter);
    }

    /** Replaces the SMTP/Brevo adapter: tests read the sent invitation emails here. */
    @Bean
    @Primary
    RecordingEmailSender recordingEmailSender() {
        return new RecordingEmailSender();
    }
}
