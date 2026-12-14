package com.myschool.identity.internal.keycloak;

import java.net.http.HttpClient;
import java.time.Duration;
import java.util.List;
import org.springframework.boot.security.oauth2.server.resource.autoconfigure.OAuth2ResourceServerProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpStatusCode;
import org.springframework.http.client.ClientHttpRequestFactory;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.http.converter.FormHttpMessageConverter;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.oauth2.client.AuthorizedClientServiceOAuth2AuthorizedClientManager;
import org.springframework.security.oauth2.client.ClientCredentialsOAuth2AuthorizedClientProvider;
import org.springframework.security.oauth2.client.InMemoryOAuth2AuthorizedClientService;
import org.springframework.security.oauth2.client.endpoint.RestClientClientCredentialsTokenResponseClient;
import org.springframework.security.oauth2.client.http.OAuth2ErrorResponseErrorHandler;
import org.springframework.security.oauth2.client.registration.ClientRegistration;
import org.springframework.security.oauth2.client.registration.ClientRegistrationRepository;
import org.springframework.security.oauth2.client.web.client.OAuth2ClientHttpRequestInterceptor;
import org.springframework.security.oauth2.core.http.converter.OAuth2AccessTokenResponseHttpMessageConverter;
import org.springframework.web.client.RestClient;

/**
 * Keycloak admin adapter wiring: client registration {@code keycloak-admin} (client credentials,
 * {@code myschool-backend}), connect timeout 2 s, read timeout 5 s, no retry.
 */
@Configuration(proxyBeanMethods = false)
class KeycloakAdminConfiguration {

    static final String REGISTRATION_ID = "keycloak-admin";
    static final Duration CONNECT_TIMEOUT = Duration.ofSeconds(2);
    static final Duration READ_TIMEOUT = Duration.ofSeconds(5);

    @Bean
    KeycloakUserAdminClient keycloakUserAdminClient(
            ClientRegistrationRepository clientRegistrations,
            OAuth2ResourceServerProperties resourceServer,
            RestClient.Builder restClientBuilder) {
        ClientHttpRequestFactory requestFactory = requestFactory();

        RestClientClientCredentialsTokenResponseClient tokenClient =
                new RestClientClientCredentialsTokenResponseClient();
        OAuth2ErrorResponseErrorHandler oauth2Errors = new OAuth2ErrorResponseErrorHandler();
        tokenClient.setRestClient(RestClient.builder()
                .requestFactory(requestFactory)
                .messageConverters(
                        List.of(new FormHttpMessageConverter(), new OAuth2AccessTokenResponseHttpMessageConverter()))
                .defaultStatusHandler(
                        HttpStatusCode::isError,
                        (request, response) ->
                                oauth2Errors.handleError(request.getURI(), request.getMethod(), response))
                .build());
        ClientCredentialsOAuth2AuthorizedClientProvider provider =
                new ClientCredentialsOAuth2AuthorizedClientProvider();
        provider.setAccessTokenResponseClient(tokenClient);

        AuthorizedClientServiceOAuth2AuthorizedClientManager manager =
                new AuthorizedClientServiceOAuth2AuthorizedClientManager(
                        clientRegistrations, new InMemoryOAuth2AuthorizedClientService(clientRegistrations));
        manager.setAuthorizedClientProvider(provider);

        ClientRegistration registration = clientRegistrations.findByRegistrationId(REGISTRATION_ID);
        if (registration == null) {
            throw new IllegalStateException("Missing spring.security.oauth2.client.registration." + REGISTRATION_ID);
        }
        // Client credentials: one token for the backend, never keyed by the calling end user.
        var servicePrincipal = UsernamePasswordAuthenticationToken.unauthenticated(registration.getClientId(), null);
        OAuth2ClientHttpRequestInterceptor interceptor = new OAuth2ClientHttpRequestInterceptor(manager);
        interceptor.setClientRegistrationIdResolver(request -> REGISTRATION_ID);
        interceptor.setPrincipalResolver(request -> servicePrincipal);

        RestClient restClient = restClientBuilder
                .clone()
                .baseUrl(adminBaseUrl(resourceServer.getJwt().getIssuerUri()))
                .requestFactory(requestFactory)
                .requestInterceptors(interceptors -> interceptors.add(interceptor))
                .build();
        return new KeycloakUserAdminClient(restClient);
    }

    /** {@code http://host/realms/myschool} to {@code http://host/admin/realms/myschool}. */
    static String adminBaseUrl(String issuerUri) {
        int index = issuerUri == null ? -1 : issuerUri.lastIndexOf("/realms/");
        if (index < 0) {
            throw new IllegalStateException("Keycloak issuer must look like <base>/realms/<realm>");
        }
        return issuerUri.substring(0, index) + "/admin" + issuerUri.substring(index);
    }

    private static ClientHttpRequestFactory requestFactory() {
        HttpClient httpClient = HttpClient.newBuilder()
                .connectTimeout(CONNECT_TIMEOUT)
                .version(HttpClient.Version.HTTP_1_1)
                .build();
        JdkClientHttpRequestFactory factory = new JdkClientHttpRequestFactory(httpClient);
        factory.setReadTimeout(READ_TIMEOUT);
        return factory;
    }
}
