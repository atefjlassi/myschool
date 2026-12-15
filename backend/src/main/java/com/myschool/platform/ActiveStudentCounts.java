package com.myschool.platform;

import java.util.Collection;
import java.util.Map;
import java.util.UUID;

/**
 * SPI (F-004 AC-10): current active students per organization, implemented by the student module
 * (F-102). Called inside {@code runAsPlatform} (cross-tenant read). Missing organizations count 0.
 * Until an implementation exists, platform shows 0.
 */
public interface ActiveStudentCounts {

    Map<UUID, Integer> countActive(Collection<UUID> organizationIds);
}
