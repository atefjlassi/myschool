package com.myschool.finance.internal.domain;

import java.util.Collection;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

/** Tenant-filtered by Hibernate ({@code @TenantId}) and RLS. */
public interface StudentDiscountRepository extends JpaRepository<StudentDiscount, UUID> {

    List<StudentDiscount> findByStudentFeeFileIdInOrderByFromMonthAscIdAsc(Collection<UUID> studentFeeFileIds);

    @Modifying(flushAutomatically = true)
    @Query("delete from StudentDiscount d where d.studentFeeFileId in :fileIds")
    int deleteOf(@Param("fileIds") Collection<UUID> studentFeeFileIds);
}
