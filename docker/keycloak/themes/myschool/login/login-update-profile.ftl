<#-- F-007 3.4 Your information (AC-19..21). Explicit fields only (no loop over profile attributes), so no
     username or extra attribute can appear. The e-mail is shown read-only and is NOT submitted (no name),
     like base's disabled view-only input. Errors use the generic user-profile keys (CP0 item 4): "required"
     copy is chosen by field name. The opening updateProfileMessage warning is not shown (design: no alert). -->
<#import "template.ftl" as layout>
<#import "ms-components.ftl" as ms>
<#function fieldError name>
    <#if !messagesPerField.existsError(name)><#return ''></#if>
    <#local text = messagesPerField.get(name)>
    <#if text == msg('error-user-attribute-required')><#return msg('ms.profile.err.' + name)></#if>
    <#-- B1: numbers in Keycloak's texts (error-invalid-length {2}) come in the page locale's digits: Latin only. -->
    <#return ms.latinDigits(text)>
</#function>
<@layout.registrationLayout msPage="profile" msTitle=msg('ms.profile.docTitle'); section>
<#if section = "form">
    <#assign attrs = (profile.attributesByName)!{}>
    <#assign emailValue = (attrs.email.value)!''>
    <#assign firstError = fieldError('firstName')>
    <#assign lastError = fieldError('lastName')>
    <#assign emailError = fieldError('email')>
    <#assign items = []>
    <#if emailError?has_content><#assign items = items + [{"id": "email", "text": emailError}]></#if>
    <#if firstError?has_content><#assign items = items + [{"id": "firstName", "text": firstError}]></#if>
    <#if lastError?has_content><#assign items = items + [{"id": "lastName", "text": lastError}]></#if>

    <@ms.title text=msg('ms.profile.title')/>
    <p class="ms-sub">${msg('ms.profile.intro')}</p>

    <#if items?has_content>
        <@ms.errorSummary items=items/>
    <#elseif message?has_content && message.type == 'error'>
        <@ms.alert type="err"><p>${kcSanitize(ms.latinDigits(message.summary))?no_esc}</p></@ms.alert>
    </#if>

    <form id="kc-update-profile-form" class="ms-form" action="${url.loginAction}" method="post">
        <@ms.field id="email" name="" label=msg('ms.profile.email') ltr=true readonly=true value=emailValue
            help=msg('ms.profile.emailHelp') error=emailError/>
        <@ms.field id="firstName" label=msg('ms.profile.firstName') autoDir=true autocomplete="given-name"
            value=((attrs.firstName.value)!'') error=firstError autofocus=!(items?has_content)/>
        <@ms.field id="lastName" label=msg('ms.profile.lastName') autoDir=true autocomplete="family-name"
            value=((attrs.lastName.value)!'') error=lastError/>
        <#if attrs.locale?? && realm.internationalizationEnabled && locale.currentLanguageTag?has_content>
            <input type="hidden" id="locale" name="locale" value="${locale.currentLanguageTag}">
        </#if>
        <@ms.submit label=msg('ms.profile.submit')/>
        <#if isAppInitiatedAction??>
            <button class="ms-btn ms-btn-outline" type="submit" name="cancel-aia" value="true" formnovalidate>${msg('doCancel')}</button>
        </#if>
    </form>
</#if>
</@layout.registrationLayout>
