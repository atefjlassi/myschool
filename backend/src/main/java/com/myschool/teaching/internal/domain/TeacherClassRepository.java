package com.myschool.teaching.internal.domain;

import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

/** Links of the current tenant (Hibernate tenant filter + RLS). A link of a past year stays open. */
public interface TeacherClassRepository extends JpaRepository<TeacherClass, UUID> {

    List<TeacherClass> findByUserIdAndToDateIsNull(UUID userId);

    List<TeacherClass> findBySchoolClassIdAndToDateIsNull(UUID schoolClassId);
}
