package com.myschool.student;

import java.time.LocalDate;
import java.util.UUID;
import org.jspecify.annotations.Nullable;

/**
 * A part of an enrollment at one level (F-105): what a student owes for a month depends on the level and on the days
 * they were there.
 *
 * @param to last day included, null = running
 */
public record LevelPeriod(
        UUID offeredLevelId, LocalDate from, @Nullable LocalDate to) {}
