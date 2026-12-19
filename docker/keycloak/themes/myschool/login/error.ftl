<#-- F-007 3.8 Error page (AC-30). The variant comes from the message text (spec 1.5, R2); the summary itself is
     NEVER shown, so no raw key or exception text can leak. No "Référence" line: the model has no trace id (CP0 item 7).
     Restart actions go back through the app: a fresh sign-in needs a new authorization request. -->
<#import "template.ftl" as layout>
<#import "ms-components.ftl" as ms>
<#if ms.messageIs(['expiredActionTokenNoSessionMessage', 'expiredActionTokenSessionExistsMessage', 'expiredActionMessage', 'expiredCodeMessage', 'invalidCodeMessage', 'staleCodeMessage'])>
    <#assign variant = "link">
<#elseif ms.messageIs(['cookieNotFoundMessage'])>
    <#assign variant = "cookie">
<#elseif ms.messageIs(['differentUserAuthenticated'])>
    <#assign variant = "other">
<#else>
    <#assign variant = "generic">
</#if>
<@layout.registrationLayout msPage="error" msTitle=msg('ms.error.' + variant + '.docTitle'); section>
<#if section = "form">
    <@ms.badge kind="err" name="alert"/>
    <@ms.title text=msg('ms.error.' + variant + '.title') focusTitle=true/>
    <p class="ms-body-text">${msg('ms.error.' + variant + '.body')}</p>
    <div class="ms-stack">
        <#if variant == "link">
            <#-- Without a client Keycloak would run the reset for its "account" client and end in the account
                 console; with our web client it ends on "Mot de passe modifié" (verified live). -->
            <#assign resetUrl = url.loginResetCredentialsUrl>
            <#if !resetUrl?contains('client_id=') && (properties.msAppClientId)?has_content>
                <#assign resetUrl = resetUrl + resetUrl?contains('?')?then('&', '?') + 'client_id=' + properties.msAppClientId>
            </#if>
            <@ms.linkButton href=resetUrl label=msg('ms.error.link.cta')/>
            <div class="ms-center"><@ms.backLink href=ms.appUrl() label=msg('ms.backToLogin')/></div>
        <#elseif variant == "cookie">
            <@ms.linkButton href=ms.appUrl() label=msg('ms.error.cookie.cta')/>
        <#elseif variant == "other">
            <#-- Keycloak's logout endpoint: confirm page, then "Vous êtes déconnecté". The username is never shown. -->
            <@ms.linkButton href=url.loginUrl?keep_before('/login-actions/') + '/protocol/openid-connect/logout' label=msg('ms.error.other.cta')/>
            <#if !skipLink??><@ms.linkButton href=ms.appUrl() label=msg('ms.backToApp') outline=true/></#if>
        <#else>
            <#if !skipLink??><@ms.linkButton href=ms.appUrl() label=msg('ms.backToApp')/></#if>
        </#if>
    </div>
</#if>
</@layout.registrationLayout>
