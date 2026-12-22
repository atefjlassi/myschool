package com.myschool.academic.internal.service;

import com.myschool.academic.internal.domain.CatalogCycle;
import com.myschool.academic.internal.domain.CatalogLevel;
import com.myschool.academic.internal.domain.CatalogLevelSection;
import com.myschool.academic.internal.domain.CatalogRepository;
import com.myschool.academic.internal.domain.CatalogSchoolTerm;
import com.myschool.academic.internal.domain.CatalogSchoolYear;
import com.myschool.academic.internal.domain.CatalogSection;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

/**
 * The national reference catalog (F-101 design 2, AC-11, AC-12). Global, read-only data written only by
 * migrations, so it is loaded once per application start.
 */
@Service
@RequiredArgsConstructor
public class CatalogService {

    private final CatalogRepository catalogRepository;

    private volatile Snapshot snapshot;

    /** A section offered at a level, with its order at that level. */
    public record LevelSection(CatalogSection section, short sortOrder) {}

    /** A current level with its offered sections, in order. */
    public record LevelView(CatalogLevel level, List<LevelSection> sections) {}

    /** A cycle with its current levels, in order. */
    public record CycleView(CatalogCycle cycle, List<LevelView> levels) {}

    /** A published school calendar with its terms, in order. */
    public record SchoolYearView(CatalogSchoolYear year, List<CatalogSchoolTerm> terms) {}

    /** The whole current catalog. */
    public record Snapshot(
            short version, List<CycleView> cycles, Map<UUID, LevelView> levelsById, List<SchoolYearView> schoolYears) {}

    public Snapshot catalog() {
        Snapshot current = snapshot;
        if (current == null) {
            current = load();
            snapshot = current;
        }
        return current;
    }

    private Snapshot load() {
        Map<UUID, CatalogSection> sections = catalogRepository.sections().stream()
                .collect(Collectors.toMap(CatalogSection::getId, Function.identity()));
        Map<UUID, List<LevelSection>> sectionsByLevel = new LinkedHashMap<>();
        for (CatalogLevelSection pair : catalogRepository.levelSections()) {
            sectionsByLevel
                    .computeIfAbsent(pair.getLevelId(), id -> new ArrayList<>())
                    .add(new LevelSection(sections.get(pair.getSectionId()), pair.getSortOrder()));
        }
        Map<UUID, LevelView> levelsById = new LinkedHashMap<>();
        Map<UUID, List<LevelView>> levelsByCycle = new LinkedHashMap<>();
        for (CatalogLevel level : catalogRepository.currentLevels()) {
            LevelView view = new LevelView(level, List.copyOf(sectionsByLevel.getOrDefault(level.getId(), List.of())));
            levelsById.put(level.getId(), view);
            levelsByCycle
                    .computeIfAbsent(level.getCycleId(), id -> new ArrayList<>())
                    .add(view);
        }
        List<CycleView> cycles = catalogRepository.cycles().stream()
                .map(cycle -> new CycleView(cycle, List.copyOf(levelsByCycle.getOrDefault(cycle.getId(), List.of()))))
                .toList();
        Map<String, List<CatalogSchoolTerm>> termsByYear = catalogRepository.schoolTerms().stream()
                .collect(Collectors.groupingBy(CatalogSchoolTerm::getSchoolYearLabel));
        List<SchoolYearView> schoolYears = catalogRepository.schoolYears().stream()
                .map(year ->
                        new SchoolYearView(year, List.copyOf(termsByYear.getOrDefault(year.getLabel(), List.of()))))
                .toList();
        return new Snapshot(catalogRepository.currentVersion(), cycles, Map.copyOf(levelsById), schoolYears);
    }
}
