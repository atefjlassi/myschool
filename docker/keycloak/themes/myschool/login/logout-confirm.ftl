<#-- F-007 3.9 Logout confirmation, fallback without id_token_hint (AC-31). Posts to Keycloak with session_code. -->
<#import "template.ftl" as layout>
<#import "ms-components.ftl" as ms>
<@layout.registrationLayout msPage="logout" msTitle=msg('ms.logout.docTitle'); section>
<#if section = "form">
    <@ms.badge kind="info" name="logout" cls="ms-flip"/>
    <@ms.title text=msg('ms.logout.title') focusTitle=true/>
    <p class="ms-body-text">${msg('ms.logout.body')}</p>
    <form id="kc-logout-confirm" class="ms-stack" action="${url.logoutConfirmAction}" method="post">
        <input type="hidden" name="session_code" value="${logoutConfirm.code}">
        <@ms.submit label=msg('ms.logout.confirm') id="kc-logout" name="confirmLogout"/>
        <#-- Always shown (design 3.9): it goes to the app, so Keycloak's skipLink (no client) does not apply. -->
        <div class="ms-center"><@ms.backLink href=ms.appUrl() label=msg('ms.backToApp')/></div>
    </form>
</#if>
</@layout.registrationLayout>
