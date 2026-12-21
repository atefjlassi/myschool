package com.myschool.student.internal.domain;

import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

/** The current tenant's matricule settings (one row at most). */
public interface StudentNumberingRepository extends JpaRepository<StudentNumbering, UUID> {

    /** The tenant's row (the Hibernate tenant filter restricts it to the current tenant). */
    Optional<StudentNumbering> findFirstByOrderByIdAsc();
}
