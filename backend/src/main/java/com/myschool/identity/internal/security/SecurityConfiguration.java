package com.myschool.identity.internal.security;

import com.github.benmanes.caffeine.cache.Ticker;
import com.myschool.identity.internal.domain.MembershipQueries;
import com.myschool.platform.OrganizationApi;
import com.myschool.shared.audit.AuditLog;
import jakarta.servlet.DispatcherType;
import java.util.List;
import org.springframework.boot.security.oauth2.server.resource.autoconfigure.OAuth2ResourceServerProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder;
import org.springframework.security.oauth2.server.resource.web.authentication.BearerTokenAuthenticationFilter;
import org.springframework.security.web.SecurityFilterChain;

/**
 * Stateless OAuth2 resource server for Keycloak access tokens (AC-7, ADR-0003, F-002 design 5.1).
 * CSRF off (bearer only), no CORS (the browser only talks to the Next.js BFF), fail closed: any
 * path not listed below is denied.
 */
@Configuration(proxyBeanMethods = false)
@EnableMethodSecurity
class SecurityConfiguration {

    @Bean
    SecurityFilterChain apiSecurityFilterChain(
            HttpSecurity http,
            JwtDecoder jwtDecoder,
            UserProvisioner userProvisioner,
            MembershipAuthorities membershipAuthorities,
            OrganizationApi organizationApi,
            AuditLog auditLog)
            throws Exception {
        var entryPoint = new ProblemSecurityHandlers.EntryPoint();
        var accessDenied = new ProblemSecurityHandlers.Denied(auditLog);
        http.csrf(csrf -> csrf.disable())
                .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .httpBasic(basic -> basic.disable())
                .formLogin(form -> form.disable())
                .logout(logout -> logout.disable())
                .requestCache(cache -> cache.disable())
                .anonymous(anonymous -> {})
                .authorizeHttpRequests(authorize -> authorize
                        .dispatcherTypeMatchers(DispatcherType.ERROR)
                        .permitAll()
                        .requestMatchers(
                                "/api/v1/system/**", "/actuator/health", "/actuator/health/**", "/actuator/info")
                        .permitAll()
                        // F-004 invitation links: preview and account setup are public (token = secret)
                        .requestMatchers(HttpMethod.GET, "/api/v1/invitations/*")
                        .permitAll()
                        .requestMatchers(HttpMethod.POST, "/api/v1/invitations/*/account")
                        .permitAll()
                        .requestMatchers("/api/v1/me", "/api/v1/me/**")
                        .authenticated()
                        .requestMatchers("/api/v1/platform/**")
                        .hasRole("PLATFORM_ADMIN")
                        .requestMatchers("/api/v1/**")
                        .authenticated()
                        .anyRequest()
                        .denyAll())
                .oauth2ResourceServer(resourceServer -> resourceServer
                        .jwt(jwt -> jwt.decoder(jwtDecoder)
                                .jwtAuthenticationConverter(new MySchoolJwtAuthenticationConverter()))
                        .authenticationEntryPoint(entryPoint)
                        .accessDeniedHandler(accessDenied))
                .exceptionHandling(exceptions ->
                        exceptions.authenticationEntryPoint(entryPoint).accessDeniedHandler(accessDenied))
                .addFilterAfter(
                        new TenantResolutionFilter(userProvisioner, membershipAuthorities, organizationApi),
                        BearerTokenAuthenticationFilter.class);
        return http.build();
    }

    /**
     * Keycloak JWKS (RS256) with explicit URI: no OIDC discovery at startup, so the backend starts
     * even when Keycloak is down; keys are fetched lazily and cached.
     */
    @Bean
    JwtDecoder jwtDecoder(OAuth2ResourceServerProperties properties) {
        OAuth2ResourceServerProperties.Jwt jwt = properties.getJwt();
        List<String> audiences = jwt.getAudiences();
        if (jwt.getIssuerUri() == null || jwt.getJwkSetUri() == null || audiences.size() != 1) {
            throw new IllegalStateException(
                    "spring.security.oauth2.resourceserver.jwt issuer-uri, jwk-set-uri and one audience are required");
        }
        NimbusJwtDecoder decoder =
                NimbusJwtDecoder.withJwkSetUri(jwt.getJwkSetUri()).build();
        decoder.setJwtValidator(JwtValidation.validator(jwt.getIssuerUri(), audiences.getFirst()));
        return decoder;
    }

    @Bean
    MembershipAuthorities membershipAuthorities(MembershipQueries membershipQueries) {
        return new MembershipAuthorities(membershipQueries, MembershipAuthorities.newCache(Ticker.systemTicker()));
    }
}
