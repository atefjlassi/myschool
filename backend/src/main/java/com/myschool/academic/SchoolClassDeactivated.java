package com.myschool.academic;

import java.util.UUID;

/**
 * A class of the current tenant was deactivated, alone or with its level (F-111 AC-18, ADR-0029 §6). Published inside
 * the changing transaction, after the class row was updated (hence locked): a plain {@code @EventListener} takes part
 * in it, and its failure cancels the change.
 */
public record SchoolClassDeactivated(UUID schoolClassId) {}
