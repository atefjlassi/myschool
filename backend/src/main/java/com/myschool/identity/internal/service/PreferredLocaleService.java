package com.myschool.identity.internal.service;

import com.myschool.identity.internal.domain.AppUser;
import com.myschool.identity.internal.domain.AppUserRepository;
import com.myschool.identity.internal.keycloak.KeycloakUserAdminClient;
import com.myschool.identity.internal.security.CurrentUser;
import com.myschool.shared.web.ApiProblemException;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

/**
 * {@code PUT /api/v1/me/preferred-locale} (Decision 2, Gate 2): stores {@code fr} or {@code ar}.
 *
 * <p>F-007 G3 fallback: Keycloak ignores {@code kc_locale} on the authorization request (CP0 finding),
 * so the preference is also written to the user's Keycloak {@code locale}. Keycloak pages and e-mails
 * then use it, and the ID-token {@code locale} claim differs from it only after a switch on the login
 * page. Best effort: the app preference is saved first (own transaction) and a Keycloak failure is
 * logged by the adapter, never returned (the contract has no 503 here).
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class PreferredLocaleService {

    private final AppUserRepository appUserRepository;
    private final KeycloakUserAdminClient keycloakUserAdminClient;

    public void setPreferredLocale(CurrentUser principal, String locale) {
        if (!AppUser.LOCALE_FR.equals(locale) && !AppUser.LOCALE_AR.equals(locale)) {
            throw new IllegalArgumentException("Unsupported locale");
        }
        appUserRepository.updatePreferredLocale(principal.userId(), locale);
        try {
            keycloakUserAdminClient.setLocale(principal.userId(), principal.subject(), locale);
        } catch (ApiProblemException e) {
            log.warn("Keycloak locale not synchronized for user {}", principal.userId());
        }
    }
}
