package com.myschool.identity.internal.service;

import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.BDDMockito.willThrow;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;

import com.myschool.identity.internal.domain.AppUserRepository;
import com.myschool.identity.internal.keycloak.KeycloakUserAdminClient;
import com.myschool.identity.internal.security.CurrentUser;
import com.myschool.shared.web.ApiProblemException;
import com.myschool.shared.web.ProblemCodes;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InOrder;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;

/** Decision 2 + F-007 G3 fallback: app preference saved, then the Keycloak locale (best effort). */
@ExtendWith(MockitoExtension.class)
class PreferredLocaleServiceTest {

    private static final CurrentUser USER = new CurrentUser(UUID.randomUUID(), "kc-sub", null, Set.of(), false);

    @Mock
    private AppUserRepository appUserRepository;

    @Mock
    private KeycloakUserAdminClient keycloakUserAdminClient;

    @InjectMocks
    private PreferredLocaleService service;

    // F-007 G3: the app preference first, then the same value as the Keycloak locale
    @Test
    void setPreferredLocale_ar_savesPreferenceThenKeycloakLocale() {
        service.setPreferredLocale(USER, "ar");

        InOrder order = inOrder(appUserRepository, keycloakUserAdminClient);
        order.verify(appUserRepository).updatePreferredLocale(USER.userId(), "ar");
        order.verify(keycloakUserAdminClient).setLocale(USER.userId(), "kc-sub", "ar");
    }

    // F-007 G3: Keycloak unavailable -> the preference is still saved and no error reaches the caller
    @Test
    void setPreferredLocale_keycloakUnavailable_preferenceSavedNoError() {
        willThrow(new ApiProblemException(
                        HttpStatus.SERVICE_UNAVAILABLE, ProblemCodes.IDENTITY_PROVIDER_UNAVAILABLE, "down"))
                .given(keycloakUserAdminClient)
                .setLocale(USER.userId(), "kc-sub", "fr");

        assertThatCode(() -> service.setPreferredLocale(USER, "fr")).doesNotThrowAnyException();

        verify(appUserRepository).updatePreferredLocale(USER.userId(), "fr");
    }

    @Test
    void setPreferredLocale_unsupportedLocale_rejectedWithoutWrites() {
        assertThatThrownBy(() -> service.setPreferredLocale(USER, "en")).isInstanceOf(IllegalArgumentException.class);

        verifyNoInteractions(appUserRepository, keycloakUserAdminClient);
    }
}
