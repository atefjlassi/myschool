package com.myschool.academic;

import java.util.UUID;

/**
 * A subject was taken out of a level although it had been used (F-201 AC-11, ADR-0031 §6). Published inside the changing
 * transaction, with the level locked: a plain {@code @EventListener} takes part in it, and its failure cancels the change.
 */
public record LevelSubjectWithdrawn(UUID levelSubjectId) {}
