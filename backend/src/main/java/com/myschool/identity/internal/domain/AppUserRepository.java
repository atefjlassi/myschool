package com.myschool.identity.internal.domain;

import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.transaction.annotation.Transactional;

public interface AppUserRepository extends JpaRepository<AppUser, UUID> {

    Optional<AppUser> findByKeycloakSub(String keycloakSub);

    @Transactional
    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("update AppUser u set u.preferredLocale = :locale, u.updatedAt = current_timestamp,"
            + " u.version = u.version + 1 where u.id = :id")
    int updatePreferredLocale(@Param("id") UUID id, @Param("locale") String locale);
}
