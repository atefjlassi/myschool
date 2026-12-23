package com.myschool.finance.internal.domain;

import java.time.LocalDate;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

/** Tenant-filtered by Hibernate ({@code @TenantId}) and RLS. */
public interface SubscriptionRepository extends JpaRepository<Subscription, UUID> {

    Optional<Subscription> findByIdAndEstablishmentId(UUID id, UUID establishmentId);

    List<Subscription> findByStudentIdInAndAcademicYearId(Collection<UUID> studentIds, UUID academicYearId);

    List<Subscription> findBySchoolServiceIdAndAcademicYearId(UUID schoolServiceId, UUID academicYearId);

    /** Not over in {@code month}; the caller checks that the school year has not ended (AC-23). */
    @Query("select s from Subscription s where s.schoolServiceId = :serviceId"
            + " and (s.toMonth is null or s.toMonth >= :month)")
    List<Subscription> findRunning(@Param("serviceId") UUID schoolServiceId, @Param("month") LocalDate month);

    @Modifying(flushAutomatically = true)
    @Query("delete from Subscription s where s.studentId in :studentIds and s.academicYearId = :yearId")
    int deleteOf(@Param("studentIds") Collection<UUID> studentIds, @Param("yearId") UUID academicYearId);
}
