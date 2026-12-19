package com.myschool.identity.internal.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.BDDMockito.willThrow;
import static org.mockito.Mockito.inOrder;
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

/** Decision 2 + F-007 G3 fallback: Keycloak locale first, then the app preference; fail closed. */
@ExtendWith(MockitoExtension.class)
class PreferredLocaleServiceTest {

    private static final CurrentUser USER = new CurrentUser(UUID.randomUUID(), "kc-sub", null, Set.of(), false);

    @Mock
    private AppUserRepository appUserRepository;

    @Mock
    private KeycloakUserAdminClient keycloakUserAdminClient;

    @InjectMocks
    private PreferredLocaleService service;

    // F-007 G3: the Keycloak locale first, then the same value as the app preference
    @Test
    void setPreferredLocale_ar_writesKeycloakLocaleThenPreference() {
        service.setPreferredLocale(USER, "ar");

        InOrder order = inOrder(keycloakUserAdminClient, appUserRepository);
        order.verify(keycloakUserAdminClient).setLocale(USER.userId(), "kc-sub", "ar");
        order.verify(appUserRepository).updatePreferredLocale(USER.userId(), "ar");
    }

    // F-007 review (fail closed): Keycloak unavailable -> 503 problem, the app preference is not saved
    @Test
    void setPreferredLocale_keycloakUnavailable_throws503WithoutSavingPreference() {
        willThrow(new ApiProblemException(
                        HttpStatus.SERVICE_UNAVAILABLE, ProblemCodes.IDENTITY_PROVIDER_UNAVAILABLE, "down"))
                .given(keycloakUserAdminClient)
                .setLocale(USER.userId(), "kc-sub", "fr");

        assertThatThrownBy(() -> service.setPreferredLocale(USER, "fr"))
                .isInstanceOfSatisfying(ApiProblemException.class, e -> {
                    assertThat(e.getStatus()).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE);
                    assertThat(e.getCode()).isEqualTo(ProblemCodes.IDENTITY_PROVIDER_UNAVAILABLE);
                });

        verifyNoInteractions(appUserRepository);
    }

    @Test
    void setPreferredLocale_unsupportedLocale_rejectedWithoutWrites() {
        assertThatThrownBy(() -> service.setPreferredLocale(USER, "en")).isInstanceOf(IllegalArgumentException.class);

        verifyNoInteractions(appUserRepository, keycloakUserAdminClient);
    }
}
