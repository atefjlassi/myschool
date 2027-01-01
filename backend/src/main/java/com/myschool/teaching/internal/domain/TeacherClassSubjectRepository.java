package com.myschool.teaching.internal.domain;

import java.util.Collection;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

/** Subjects of teachers of the current tenant (Hibernate tenant filter + RLS). */
public interface TeacherClassSubjectRepository extends JpaRepository<TeacherClassSubject, UUID> {

    List<TeacherClassSubject> findByTeacherClassIdInAndToDateIsNull(Collection<UUID> teacherClassIds);

    List<TeacherClassSubject> findByLevelSubjectIdAndToDateIsNull(UUID levelSubjectId);
}
