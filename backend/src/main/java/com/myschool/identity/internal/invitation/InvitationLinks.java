package com.myschool.identity.internal.invitation;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/** Frontend URLs carrying the raw token: {@code ${myschool.app-url}/{language}/invitations/{token}[/accept]}. */
@Component
class InvitationLinks {

    private final String appUrl;

    InvitationLinks(@Value("${myschool.app-url}") String appUrl) {
        if (appUrl == null || appUrl.isBlank()) {
            throw new IllegalStateException("myschool.app-url (APP_URL) is required");
        }
        this.appUrl = appUrl.endsWith("/") ? appUrl.substring(0, appUrl.length() - 1) : appUrl;
    }

    String invitation(String language, String token) {
        return appUrl + "/" + language + "/invitations/" + token;
    }

    String accept(String language, String token) {
        return invitation(language, token) + "/accept";
    }
}
