package com.myschool;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;
import org.springframework.modulith.core.ApplicationModule;
import org.springframework.modulith.core.ApplicationModules;

class ModularityTest {

    private static final ApplicationModules MODULES = ApplicationModules.of(MySchoolApplication.class);

    // AC-2: Spring Modulith verify() passes (no boundary violations, no cycles)
    @Test
    void verify_currentCodebase_hasNoModuleViolations() {
        MODULES.verify();
    }

    // AC-5: module packages from backend/CLAUDE.md exist; shared is OPEN
    @Test
    void modules_detected_matchBackendConventions() {
        assertThat(MODULES.stream().map(ApplicationModule::getIdentifier).map(Object::toString))
                .containsExactlyInAnyOrder(
                        "platform",
                        "identity",
                        "academic",
                        "student",
                        "finance",
                        "attendance",
                        "grading",
                        "teaching",
                        "communication",
                        "shared");
        assertThat(MODULES.getModuleByName("shared"))
                .hasValueSatisfying(shared -> assertThat(shared.isOpen()).isTrue());
    }

    // AC-5: system/info lives in shared
    @Test
    void systemInfoController_location_isSharedModule() {
        assertThat(MODULES.getModuleByType("com.myschool.shared.internal.web.SystemInfoController"))
                .hasValueSatisfying(
                        module -> assertThat(module.getIdentifier().toString()).isEqualTo("shared"));
    }
}
