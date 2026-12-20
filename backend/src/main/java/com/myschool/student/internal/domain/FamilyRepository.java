package com.myschool.student.internal.domain;

import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

/** Families of the current tenant (Hibernate tenant filter + RLS). */
public interface FamilyRepository extends JpaRepository<Family, UUID> {}
