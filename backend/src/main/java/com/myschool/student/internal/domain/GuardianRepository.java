package com.myschool.student.internal.domain;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

/** Guardians of the current tenant (Hibernate tenant filter + RLS). */
public interface GuardianRepository extends JpaRepository<Guardian, UUID> {

    /** Primary first, then oldest first. */
    List<Guardian> findByFamilyIdOrderByPrimaryDescCreatedAtAscIdAsc(UUID familyId);

    List<Guardian> findByFamilyIdIn(Collection<UUID> familyIds);

    Optional<Guardian> findByIdAndFamilyId(UUID id, UUID familyId);

    /** The guardian with this E.164 phone (unique per organization). */
    Optional<Guardian> findByPhone(String phone);

    /** The oldest guardian with this second phone: it may be shared (F-109). */
    Optional<Guardian> findFirstBySecondPhoneOrderByCreatedAtAscIdAsc(String secondPhone);

    List<Guardian> findByPhoneIn(Collection<String> phones);

    long countByFamilyId(UUID familyId);
}
