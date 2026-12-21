package com.myschool.student.internal.service;

import com.myschool.platform.ActiveStudentCounts;
import com.myschool.student.StudentStatus;
import java.util.Collection;
import java.util.HashMap;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * F-102 design 8 / AC-36: implementation of platform's {@link ActiveStudentCounts} SPI (F-004 AC-10).
 * Called by platform inside {@code runAsPlatform} (RLS bypassed on purpose), so the query filters {@code
 * tenant_id} explicitly. Archived students are not counted.
 */
@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
class ActiveStudentCountsProvider implements ActiveStudentCounts {

    private final JdbcClient jdbcClient;

    @Override
    public Map<UUID, Integer> countActive(Collection<UUID> organizationIds) {
        if (organizationIds.isEmpty()) {
            return Map.of();
        }
        Map<UUID, Integer> counts = new HashMap<>();
        jdbcClient
                .sql("SELECT tenant_id, count(*) AS active FROM student"
                        + " WHERE status = :status AND tenant_id IN (:organizationIds) GROUP BY tenant_id")
                .param("status", StudentStatus.ACTIVE.name())
                .param("organizationIds", Set.copyOf(organizationIds))
                .query(rs -> {
                    counts.put(rs.getObject("tenant_id", UUID.class), rs.getInt("active"));
                });
        return counts;
    }
}
