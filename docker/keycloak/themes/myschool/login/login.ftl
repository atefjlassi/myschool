<#-- F-007 3.1 Login (AC-7..14). Failed sign-ins (wrong password, unknown e-mail, locked, empty field) all
     render ONE identical alert and mark both fields alike: Keycloak reports them on different fields
     (CP0 items 1 and 10), so no field-level difference may show. -->
<#import "template.ftl" as layout>
<#import "ms-components.ftl" as ms>
<@layout.registrationLayout msPage="login" msTitle=msg('ms.login.docTitle'); section>
<#if section = "form">
    <#assign failed = message?has_content && message.type == 'error' && ms.messageIs(['invalidUserMessage', 'accountTemporarilyDisabledMessage', 'accountPermanentlyDisabledMessage', 'invalidPasswordMessage', 'invalidUsernameMessage', 'invalidUsernameOrEmailMessage'])>
    <#assign disabled = !failed && ms.messageIs(['accountDisabledMessage'])>
    <#assign timeout = !failed && ms.messageIs(['loginTimeout', 'expiredCodeMessage'])>
    <#assign sent = message?has_content && message.type == 'success' && ms.messageIs(['emailSentMessage'])>
    <#assign hasAlert = message?has_content>
    <#assign typedUsername = (login.username)!''>

    <@ms.title text=msg('ms.login.title')/>
    <p class="ms-sub">${msg('ms.login.subtitle')}</p>

    <#if failed>
        <@ms.alert type="err"><p>${msg('ms.login.err.invalid')}</p><p class="ms-hint">${msg('ms.login.err.lockHint')}</p></@ms.alert>
    <#elseif disabled>
        <@ms.alert type="err"><p>${msg('ms.login.err.disabled')}</p></@ms.alert>
    <#elseif timeout>
        <@ms.alert type="info"><p>${msg('ms.login.err.timeout')}</p></@ms.alert>
    <#elseif sent>
        <@ms.alert type="ok" alertTitle=msg('ms.login.sent.title')><p>${msg('ms.login.sent.body')}</p></@ms.alert>
    <#elseif hasAlert>
        <#assign alertType = {"error":"err","success":"ok","warning":"warn","info":"info"}[message.type]!"info">
        <@ms.alert type=alertType><p>${kcSanitize(message.summary)?no_esc}</p></@ms.alert>
    </#if>

    <#if realm.password>
    <form id="kc-form-login" class="ms-form" action="${url.loginAction}" method="post">
        <#if !usernameHidden??>
            <@ms.field id="username" label=msg('ms.login.email') ltr=true inputmode="email" autocomplete="username"
                value=typedUsername invalid=failed autofocus=(!hasAlert && !typedUsername?has_content)/>
        <#else>
            <p id="kc-username" class="ms-username">
                <span id="kc-attempted-username" dir="ltr">${(auth.attemptedUsername)!''}</span>
                <a id="reset-login" class="ms-link" href="${url.loginRestartFlowUrl}">${msg('restartLoginTooltip')}</a>
            </p>
        </#if>
        <@ms.field id="password" label=msg('ms.login.password') type="password" ltr=true autocomplete="current-password"
            invalid=failed autofocus=(!hasAlert && (typedUsername?has_content || usernameHidden??))/>
        <#if realm.resetPasswordAllowed>
            <div class="ms-row-end"><a class="ms-link" href="${url.loginResetCredentialsUrl}">${msg('ms.login.forgot')}</a></div>
        </#if>
        <input type="hidden" id="id-hidden-input" name="credentialId"<#if (auth.selectedCredential)?has_content> value="${auth.selectedCredential}"</#if>>
        <@ms.submit label=msg('ms.login.submit') id="kc-login" name="login" busyLabel=msg('ms.login.submitting')/>
    </form>
    </#if>
    <p class="ms-muted ms-center ms-small ms-invite">${msg('ms.login.inviteOnly')}</p>
</#if>
</@layout.registrationLayout>
