package com.myschool.shared.internal.web;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.BDDMockito.given;

import java.time.Instant;
import lombok.RequiredArgsConstructor;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.support.StaticListableBeanFactory;
import org.springframework.boot.info.BuildProperties;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.mock.env.MockEnvironment;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.assertj.MockMvcTester;

// Web slice only: the security filter chain is covered by ApplicationIT / JwtValidationIT.
@WebMvcTest(SystemInfoController.class)
@AutoConfigureMockMvc(addFilters = false)
@RequiredArgsConstructor
class SystemInfoControllerTest {

    private final MockMvcTester mvc;

    @MockitoBean
    private BuildProperties buildProperties;

    // AC-4: controller implements the generated SystemApi and returns { name, version, buildTime }
    @Test
    void getSystemInfo_buildPropertiesAvailable_returnsNameVersionBuildTime() {
        given(buildProperties.getName()).willReturn("myschool-backend");
        given(buildProperties.getVersion()).willReturn("0.1.0-SNAPSHOT");
        given(buildProperties.getTime()).willReturn(Instant.parse("2026-12-03T12:00:00Z"));

        assertThat(mvc.get().uri("/api/v1/system/info").accept(MediaType.APPLICATION_JSON))
                .hasStatus(HttpStatus.OK)
                .hasContentTypeCompatibleWith(MediaType.APPLICATION_JSON)
                .bodyJson()
                .satisfies(json -> {
                    assertThat(json).extractingPath("$.name").isEqualTo("myschool-backend");
                    assertThat(json).extractingPath("$.version").isEqualTo("0.1.0-SNAPSHOT");
                    assertThat(json).extractingPath("$.buildTime").asString().startsWith("2026-12-03T12:00");
                });
    }

    // IDE start without the Maven build-info goal: no BuildProperties bean, startup must not fail
    @Test
    void getSystemInfo_noBuildProperties_returnsDevFallback() {
        var noBuildInfo = new StaticListableBeanFactory().getBeanProvider(BuildProperties.class);
        var environment = new MockEnvironment().withProperty("spring.application.name", "myschool-backend");
        var controller = new SystemInfoController(noBuildInfo, environment);

        var body = controller.getSystemInfo().getBody();

        assertThat(body).isNotNull();
        assertThat(body.getName()).isEqualTo("myschool-backend");
        assertThat(body.getVersion()).isEqualTo(SystemInfoController.DEV_VERSION);
        assertThat(body.getBuildTime()).isNotNull();
    }

    @Test
    void controller_type_implementsGeneratedInterface() {
        assertThat(com.myschool.api.SystemApi.class).isAssignableFrom(SystemInfoController.class);
    }
}
