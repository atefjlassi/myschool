package com.myschool.identity.internal.security;

import java.util.Collection;
import org.springframework.security.authentication.AbstractAuthenticationToken;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.oauth2.jwt.Jwt;

/** Authentication of a request after {@code TenantResolutionFilter}: principal {@link CurrentUser}. */
public class CurrentUserAuthentication extends AbstractAuthenticationToken {

    private final CurrentUser currentUser;
    private final transient Jwt token;

    public CurrentUserAuthentication(
            CurrentUser currentUser, Jwt token, Collection<? extends GrantedAuthority> authorities) {
        super(authorities);
        this.currentUser = currentUser;
        this.token = token;
        setAuthenticated(true);
    }

    @Override
    public CurrentUser getPrincipal() {
        return currentUser;
    }

    @Override
    public Jwt getCredentials() {
        return token;
    }

    /** Our user id (never the email or name: authentication names can end up in logs). */
    @Override
    public String getName() {
        return currentUser.userId().toString();
    }

    @Override
    public boolean equals(Object other) {
        return other instanceof CurrentUserAuthentication that
                && super.equals(that)
                && currentUser.equals(that.currentUser);
    }

    @Override
    public int hashCode() {
        return 31 * super.hashCode() + currentUser.hashCode();
    }
}
