package com.myschool.teaching.internal.service;

import java.time.Clock;
import java.time.LocalDate;
import java.time.ZoneId;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

/** The day of the action, in Tunis: first or last day of a class or of a subject of a teacher. */
@Component
@RequiredArgsConstructor
class SchoolDay {

    private static final ZoneId SCHOOL_ZONE = ZoneId.of("Africa/Tunis");

    private final Clock clock;

    LocalDate today() {
        return LocalDate.now(clock.withZone(SCHOOL_ZONE));
    }
}
