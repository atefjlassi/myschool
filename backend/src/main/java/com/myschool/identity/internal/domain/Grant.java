package com.myschool.identity.internal.domain;

import java.util.UUID;
import org.jspecify.annotations.Nullable;

/** An active membership as an authorization grant; {@code establishmentId} is kept for F-101. */
public record Grant(Role role, @Nullable UUID establishmentId) {}
