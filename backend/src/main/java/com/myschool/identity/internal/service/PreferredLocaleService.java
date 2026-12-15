package com.myschool.identity.internal.service;

import com.myschool.identity.internal.domain.AppUser;
import com.myschool.identity.internal.domain.AppUserRepository;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** {@code PUT /api/v1/me/preferred-locale} (Decision 2, Gate 2): stores {@code fr} or {@code ar}. */
@Service
@RequiredArgsConstructor
public class PreferredLocaleService {

    private final AppUserRepository appUserRepository;

    @Transactional
    public void setPreferredLocale(UUID userId, String locale) {
        if (!AppUser.LOCALE_FR.equals(locale) && !AppUser.LOCALE_AR.equals(locale)) {
            throw new IllegalArgumentException("Unsupported locale");
        }
        appUserRepository.updatePreferredLocale(userId, locale);
    }
}
