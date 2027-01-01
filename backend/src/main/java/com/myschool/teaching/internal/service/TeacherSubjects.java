package com.myschool.teaching.internal.service;

import com.myschool.academic.AcademicStructureApi;
import com.myschool.academic.LevelSubjectRef;
import com.myschool.teaching.internal.domain.TeacherClass;
import com.myschool.teaching.internal.domain.TeacherClassSubject;
import com.myschool.teaching.internal.domain.TeacherClassSubjectRepository;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/** What teachers give in their classes today, in the order of the report card (F-201 AC-13, AC-19, AC-20). */
@Component
@RequiredArgsConstructor
@Transactional(propagation = Propagation.MANDATORY)
class TeacherSubjects {

    private final TeacherClassSubjectRepository repository;
    private final AcademicStructureApi academic;

    /** By id of the link; a link without a subject is left out ("not said yet"). */
    Map<UUID, List<LevelSubjectRef>> of(Collection<TeacherClass> links) {
        if (links.isEmpty()) {
            return Map.of();
        }
        List<TeacherClassSubject> rows = repository.findByTeacherClassIdInAndToDateIsNull(
                links.stream().map(TeacherClass::getId).toList());
        if (rows.isEmpty()) {
            return Map.of();
        }
        Map<UUID, Set<UUID>> given = rows.stream()
                .collect(Collectors.groupingBy(
                        TeacherClassSubject::getTeacherClassId,
                        Collectors.mapping(TeacherClassSubject::getLevelSubjectId, Collectors.toSet())));
        List<LevelSubjectRef> ordered = academic.levelSubjects(
                rows.stream().map(TeacherClassSubject::getOfferedLevelId).collect(Collectors.toSet()));
        Map<UUID, List<LevelSubjectRef>> found = new HashMap<>();
        given.forEach((link, ids) -> found.put(
                link,
                ordered.stream().filter(subject -> ids.contains(subject.id())).toList()));
        return found;
    }
}
