package com.myschool.finance.internal.domain;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

/** Tenant-filtered by Hibernate ({@code @TenantId}) and RLS. */
public interface FeeReviewRepository extends JpaRepository<FeeReview, UUID> {

    Optional<FeeReview> findByIdAndEstablishmentId(UUID id, UUID establishmentId);

    List<FeeReview> findByStudentIdInAndStatus(Collection<UUID> studentIds, FeeReview.Status status);

    List<FeeReview> findByStudentIdAndAcademicYearIdAndStatusNot(
            UUID studentId, UUID academicYearId, FeeReview.Status status);

    List<FeeReview> findByStudentDiscountIdInAndStatusNot(Collection<UUID> discountIds, FeeReview.Status status);

    /**
     * Open items, oldest first. A discount of a student who has left waits for their return.
     *
     * @param everywhere true = {@code establishmentIds} is not read
     */
    @Query("select r from FeeReview r where r.status = com.myschool.finance.internal.domain.FeeReview.Status.OPEN"
            + " and (:everywhere = true or r.establishmentId in :establishmentIds)"
            + " and (r.type in :dueTypes or exists (select 1 from StudentFeeFile f where f.studentId = r.studentId"
            + " and f.academicYearId = r.academicYearId and f.endedOn is null))"
            + " order by r.createdAt, r.id")
    Page<FeeReview> findOpen(
            @Param("everywhere") boolean everywhere,
            @Param("establishmentIds") Collection<UUID> establishmentIds,
            @Param("dueTypes") Collection<FeeReview.Type> dueTypes,
            Pageable page);

    @Modifying(flushAutomatically = true)
    @Query("delete from FeeReview r where r.studentId in :studentIds and r.academicYearId = :yearId")
    int deleteOf(@Param("studentIds") Collection<UUID> studentIds, @Param("yearId") UUID academicYearId);
}
