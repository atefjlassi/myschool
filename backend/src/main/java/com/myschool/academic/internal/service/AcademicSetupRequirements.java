package com.myschool.academic.internal.service;

import com.myschool.academic.internal.domain.AcademicYear;
import com.myschool.academic.internal.domain.AcademicYearRepository;
import com.myschool.academic.internal.domain.OfferedLevelRepository;
import com.myschool.academic.internal.domain.SchoolClassRepository;
import com.myschool.platform.SetupStep;
import com.myschool.platform.SetupStepRequirement;
import java.time.Clock;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.Optional;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * academic's implementations of platform's {@link SetupStepRequirement} SPI (F-101 design 5), on the
 * establishment's current year (Africa/Tunis date): {@code ACADEMIC_YEAR} a year with the configured
 * number of terms; {@code LEVELS} an active offered level; {@code CLASSES} an active class.
 */
@Configuration(proxyBeanMethods = false)
@RequiredArgsConstructor
class AcademicSetupRequirements {

    static final ZoneId SCHOOL_ZONE = ZoneId.of("Africa/Tunis");

    private final AcademicYearRepository academicYearRepository;
    private final OfferedLevelRepository offeredLevelRepository;
    private final SchoolClassRepository schoolClassRepository;
    private final AcademicProperties properties;
    private final Clock clock;

    @Bean
    SetupStepRequirement academicYearRequirement() {
        return requirement(
                SetupStep.ACADEMIC_YEAR,
                establishmentId -> currentYear(establishmentId)
                        .filter(year -> year.getTerms().size() == properties.termsPerYear())
                        .isPresent());
    }

    @Bean
    SetupStepRequirement levelsRequirement() {
        return requirement(
                SetupStep.LEVELS,
                establishmentId -> currentYear(establishmentId)
                        .filter(year -> offeredLevelRepository.existsByAcademicYearIdAndActiveTrue(year.getId()))
                        .isPresent());
    }

    @Bean
    SetupStepRequirement classesRequirement() {
        return requirement(
                SetupStep.CLASSES,
                establishmentId -> currentYear(establishmentId)
                        .filter(year -> schoolClassRepository.existsByAcademicYearIdAndActiveTrue(year.getId()))
                        .isPresent());
    }

    Optional<AcademicYear> currentYear(UUID establishmentId) {
        return AcademicStructureService.currentYearEntity(
                academicYearRepository.findByEstablishmentIdOrderByStartDateDesc(establishmentId),
                LocalDate.now(clock.withZone(SCHOOL_ZONE)));
    }

    private static SetupStepRequirement requirement(SetupStep step, java.util.function.Predicate<UUID> check) {
        return new SetupStepRequirement() {
            @Override
            public SetupStep step() {
                return step;
            }

            @Override
            public boolean isSatisfied(UUID establishmentId) {
                return check.test(establishmentId);
            }
        };
    }
}
