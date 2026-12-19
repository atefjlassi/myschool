package com.myschool.identity.internal.service;

import com.myschool.identity.internal.domain.AppUser;
import com.myschool.identity.internal.domain.AppUserRepository;
import com.myschool.identity.internal.keycloak.KeycloakUserAdminClient;
import com.myschool.identity.internal.security.CurrentUser;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

/**
 * {@code PUT /api/v1/me/preferred-locale} (Decision 2, Gate 2): stores {@code fr} or {@code ar}.
 *
 * <p>F-007 G3 fallback: Keycloak ignores {@code kc_locale} on the authorization request (CP0 finding),
 * so the preference is also the user's Keycloak {@code locale}. Keycloak pages and e-mails then use it,
 * and the ID-token {@code locale} claim differs from it only after a switch on the login page (the BFF
 * rule {@code switched = idToken.locale !== preferredLocale}).
 *
 * <p>Fail closed, Keycloak first: if Keycloak is unavailable the adapter throws {@code 503
 * identity.providerUnavailable} and the app preference is not saved, so the two stores never diverge.
 */
@Service
@RequiredArgsConstructor
public class PreferredLocaleService {

    private final AppUserRepository appUserRepository;
    private final KeycloakUserAdminClient keycloakUserAdminClient;

    public void setPreferredLocale(CurrentUser principal, String locale) {
        if (!AppUser.LOCALE_FR.equals(locale) && !AppUser.LOCALE_AR.equals(locale)) {
            throw new IllegalArgumentException("Unsupported locale");
        }
        keycloakUserAdminClient.setLocale(principal.userId(), principal.subject(), locale);
        appUserRepository.updatePreferredLocale(principal.userId(), locale);
    }
}
