<#-- F-007 3.3 activation intro, 3.6 info variants, 3.9 logged out (spec 1.5 "Info", CP0 items 3 and 4).
     Actions are links, never forms (KeycloakInvitationIT/KeycloakBrowser follow hrefs; the first <form> is the page form). -->
<#import "template.ftl" as layout>
<#import "ms-components.ftl" as ms>
<#if requiredActions?? && actionUri?has_content>
    <#assign variant = "actions">
<#elseif ms.messageIs(['accountUpdatedMessage']) && (((client.clientId)!'') == 'myschool-invitations' || ((pageRedirectUri)!'')?contains('/invitations/'))>
    <#assign variant = "setup">
<#elseif ms.messageIs(['accountPasswordUpdatedMessage', 'accountUpdatedMessage'])>
    <#-- A reset link completed in a browser without a login session (verified live: accountUpdatedMessage). -->
    <#assign variant = "reset">
<#elseif ms.messageIs(['successLogout'])>
    <#assign variant = "loggedOut">
<#else>
    <#assign variant = "generic">
</#if>
<#assign docTitles = {"actions": "ms.actions.docTitle", "setup": "ms.done.setup.docTitle", "reset": "ms.done.reset.docTitle", "loggedOut": "ms.loggedOut.docTitle", "generic": "ms.docTitle.default"}>
<@layout.registrationLayout msPage="info" msTitle=msg(docTitles[variant]); section>
<#if section = "form">
    <#if variant == "actions">
        <@ms.badge kind="info" name="user"/>
        <@ms.title text=msg('ms.actions.title') focusTitle=true/>
        <p class="ms-sub">${msg('ms.actions.intro')}</p>
        <ol class="ms-steps">
            <#list requiredActions as action>
                <li><span class="ms-step-n" aria-hidden="true">${action?counter}</span><span>${ms.msgOr('ms.actions.step.' + action, 'requiredAction.' + action)}</span></li>
            </#list>
        </ol>
        <p class="ms-note"><@ms.icon name="lock"/><span>${msg('ms.actions.personal')}</span></p>
        <@ms.linkButton href=actionUri label=msg('ms.actions.start')/>
    <#elseif variant == "setup">
        <@ms.badge kind="ok" name="check"/>
        <@ms.title text=msg('ms.done.setup.title') focusTitle=true/>
        <p class="ms-body-text">${msg('ms.done.setup.body')}</p>
        <#if pageRedirectUri?has_content>
            <#assign next = pageRedirectUri>
        <#elseif actionUri?has_content>
            <#assign next = actionUri>
        <#else>
            <#assign next = ms.appUrl()>
        </#if>
        <div class="ms-stack"><@ms.linkButton href=next label=msg('ms.done.setup.cta')/></div>
    <#elseif variant == "reset">
        <@ms.badge kind="ok" name="check"/>
        <@ms.title text=msg('ms.done.reset.title') focusTitle=true/>
        <p class="ms-body-text">${msg('ms.done.reset.body')}</p>
        <div class="ms-stack"><@ms.linkButton href=(pageRedirectUri?has_content)?then(pageRedirectUri, ms.appUrl()) label=msg('ms.done.reset.cta')/></div>
    <#elseif variant == "loggedOut">
        <@ms.badge kind="ok" name="check"/>
        <@ms.title text=msg('ms.loggedOut.title') focusTitle=true/>
        <p class="ms-body-text">${msg('ms.loggedOut.body')}</p>
        <div class="ms-stack"><@ms.linkButton href=ms.appUrl() label=msg('ms.loggedOut.cta')/></div>
    <#else>
        <#-- Anything else Keycloak reports through info.ftl: its own header/summary, and the base links. -->
        <@ms.badge kind="info" name="info"/>
        <#if messageHeader??>
            <@ms.title text=msg(messageHeader) focusTitle=true/>
            <p class="ms-body-text">${kcSanitize((message.summary)!'')?no_esc}</p>
        <#else>
            <@ms.title text=((message.summary)!'') focusTitle=true/>
        </#if>
        <#if !skipLink??>
            <div class="ms-stack">
                <#if pageRedirectUri?has_content>
                    <@ms.linkButton href=pageRedirectUri label=msg('ms.backToApp')/>
                <#elseif actionUri?has_content>
                    <@ms.linkButton href=actionUri label=msg('ms.continue')/>
                <#else>
                    <@ms.linkButton href=ms.appUrl() label=msg('ms.backToApp')/>
                </#if>
            </div>
        </#if>
    </#if>
</#if>
</@layout.registrationLayout>
