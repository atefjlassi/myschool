package com.myschool.student.internal.domain;

import com.myschool.student.StudentStatus;
import jakarta.persistence.LockModeType;
import java.time.LocalDate;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

/**
 * Students of the current tenant (Hibernate tenant filter + RLS). No establishment scope here: the endpoints
 * load records only through {@code student.internal.service.StudentAccess} (ADR-0014 §1b), never by bare id
 * ({@code StudentRepositoryAccessArchTest}).
 */
public interface StudentRepository extends JpaRepository<Student, UUID> {

    List<Student> findByFamilyIdOrderByCreatedAtAscIdAsc(UUID familyId);

    List<Student> findByFamilyIdIn(Collection<UUID> familyIds);

    long countByFamilyId(UUID familyId);

    /** Locked in id order (F-103); the caller checks establishment and status of each. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select s from Student s where s.id in :ids order by s.id")
    List<Student> lockAllByIdIn(@Param("ids") Collection<UUID> ids);

    long countByStatus(StudentStatus status);

    /** Possible duplicates of imported students (F-109 AC-8), any status. */
    List<Student> findByNameKeyArIn(Collection<String> nameKeysAr);

    /** Students created by an import, locked for its undo (F-109). */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select s from Student s where s.importId = :importId order by s.id")
    List<Student> lockByImportId(@Param("importId") UUID importId);

    /** For an organization-wide scope only (the caller is {@code StudentAccess}). */
    @Query("select s from Student s where s.id = :id")
    Optional<Student> findInTenant(@Param("id") UUID id);

    /** The student when its establishment is in {@code scope} (non-empty). */
    @Query("select s from Student s where s.id = :id and s.establishmentId in :scope")
    Optional<Student> findInScope(@Param("id") UUID id, @Param("scope") Collection<UUID> scope);

    /** Duplicate probe (AC-10), French key. */
    List<Student> findByBirthDateAndNameKeyFrOrderByCreatedAtAscIdAsc(LocalDate birthDate, String nameKeyFr);

    /** Duplicate probe (AC-10), Arabic key. */
    List<Student> findByBirthDateAndNameKeyArOrderByCreatedAtAscIdAsc(LocalDate birthDate, String nameKeyAr);
}
