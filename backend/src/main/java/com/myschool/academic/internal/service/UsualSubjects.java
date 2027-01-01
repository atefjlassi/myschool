package com.myschool.academic.internal.service;

import com.myschool.academic.internal.domain.CatalogCycle;
import com.myschool.academic.internal.domain.CatalogLevel;
import com.myschool.academic.internal.domain.CatalogLevelSubject;
import com.myschool.academic.internal.domain.CatalogRepository;
import com.myschool.academic.internal.domain.CatalogSubject;
import com.myschool.academic.internal.domain.OfferedLevel;
import java.math.BigDecimal;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Component;

/**
 * The usual subjects of the catalog, by level and section (F-201 AC-2, AC-9), and the cycle of each level. Global data
 * written only by migrations, so it is loaded once per application start, like {@link CatalogService}.
 */
@Component
@RequiredArgsConstructor
class UsualSubjects {

    /** Cycle without subjects (AC-1); same code as {@code platform.Cycle}. */
    static final String PRESCHOOL = "PRESCHOOL";

    private final CatalogRepository catalogRepository;

    private volatile Snapshot snapshot;

    /** A usual subject; without a coefficient it was not checked, and the school types it. */
    record Line(CatalogSubject subject, @Nullable BigDecimal coefficient) {}

    private record Place(UUID levelId, @Nullable UUID sectionId) {}

    private record Snapshot(Map<Place, List<Line>> lines, Map<UUID, String> cycleByLevel) {}

    /** In the order of the report card; empty when the catalog has nothing for this level. */
    List<Line> of(OfferedLevel level) {
        return snapshot()
                .lines()
                .getOrDefault(new Place(level.getCatalogLevelId(), level.getCatalogSectionId()), List.of());
    }

    String cycleOf(OfferedLevel level) {
        return snapshot().cycleByLevel().get(level.getCatalogLevelId());
    }

    boolean hasSubjects(OfferedLevel level) {
        return !PRESCHOOL.equals(cycleOf(level));
    }

    private Snapshot snapshot() {
        Snapshot current = snapshot;
        if (current == null) {
            current = load();
            snapshot = current;
        }
        return current;
    }

    private Snapshot load() {
        Map<UUID, CatalogSubject> subjects = catalogRepository.currentSubjects().stream()
                .collect(Collectors.toMap(CatalogSubject::getId, Function.identity()));
        Map<Place, List<Line>> lines = catalogRepository.levelSubjects().stream()
                .filter(line -> subjects.containsKey(line.getSubjectId()))
                .collect(Collectors.groupingBy(
                        line -> new Place(line.getLevelId(), line.getSectionId()),
                        Collectors.mapping(line -> line(line, subjects), Collectors.toUnmodifiableList())));
        Map<UUID, String> codes = catalogRepository.cycles().stream()
                .collect(Collectors.toMap(CatalogCycle::getId, CatalogCycle::getCode));
        Map<UUID, String> cycleByLevel = new HashMap<>();
        for (CatalogLevel level : catalogRepository.allLevels()) {
            cycleByLevel.put(level.getId(), codes.get(level.getCycleId()));
        }
        return new Snapshot(Map.copyOf(lines), Map.copyOf(cycleByLevel));
    }

    private static Line line(CatalogLevelSubject line, Map<UUID, CatalogSubject> subjects) {
        return new Line(subjects.get(line.getSubjectId()), line.getCoefficient());
    }
}
