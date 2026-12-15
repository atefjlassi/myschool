package com.myschool.identity.internal.security;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.BDDMockito.given;
import static org.mockito.Mockito.mock;

import com.myschool.platform.OrganizationApi;
import com.myschool.shared.tenant.internal.TenantContextHolder;
import java.util.List;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.mock.web.MockFilterChain;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;

@ExtendWith(OutputCaptureExtension.class)
class TenantResolutionFilterTest {

    private static final String EMAIL = "amel@example.tn";
    private static final String NAME = "Amel Ben Salah";

    private final UserProvisioner userProvisioner = mock(UserProvisioner.class);
    private final TenantResolutionFilter filter =
            new TenantResolutionFilter(userProvisioner, mock(MembershipAuthorities.class), mock(OrganizationApi.class));

    @AfterEach
    void tearDown() {
        SecurityContextHolder.clearContext();
        TenantContextHolder.clear();
    }

    // no PII in logs: provisioning failure messages carry row values
    @Test
    void doFilter_provisioningFailsWithPersonalData_500WithoutPersonalDataInLogs(CapturedOutput output)
            throws Exception {
        Jwt jwt = Jwt.withTokenValue("t")
                .header("alg", "RS256")
                .subject("kc-1")
                .claim("email", EMAIL)
                .build();
        SecurityContextHolder.getContext().setAuthentication(new JwtAuthenticationToken(jwt, List.of()));
        given(userProvisioner.ensureUser(any()))
                .willThrow(
                        new DataIntegrityViolationException("Failing row contains (x, " + EMAIL + ", " + NAME + ")"));
        MockHttpServletRequest request = new MockHttpServletRequest("GET", "/api/v1/me");
        MockHttpServletResponse response = new MockHttpServletResponse();

        filter.doFilter(request, response, new MockFilterChain());

        assertThat(response.getStatus()).isEqualTo(500);
        assertThat(response.getContentAsString()).contains("server.error").doesNotContain(EMAIL);
        assertThat(output.getAll())
                .contains("Tenant resolution failed")
                .contains("DataIntegrityViolationException")
                .doesNotContain(EMAIL)
                .doesNotContain(NAME);
        assertThat(TenantContextHolder.get()).isNull();
    }
}
