<#-- F-007 3.2 Forgot password (AC-15..17). Prefilled with auth.attemptedUsername (CP0 item 6b).
     Submitting any e-mail returns to the login page with emailSentMessage (CP0 item 17). -->
<#import "template.ftl" as layout>
<#import "ms-components.ftl" as ms>
<@layout.registrationLayout msPage="forgot" msTitle=msg('ms.forgot.docTitle'); section>
<#if section = "form">
    <#assign fieldError = messagesPerField.existsError('username')?then(messagesPerField.get('username'), '')>

    <@ms.title text=msg('ms.forgot.title')/>
    <p class="ms-sub">${msg('ms.forgot.intro')}</p>

    <#if fieldError?has_content>
        <@ms.errorSummary items=[{"id": "username", "text": fieldError}]/>
    <#elseif message?has_content && message.type != 'warning'>
        <#assign alertType = {"error":"err","success":"ok","warning":"warn","info":"info"}[message.type]!"info">
        <@ms.alert type=alertType><p>${kcSanitize(message.summary)?no_esc}</p></@ms.alert>
    </#if>

    <form id="kc-reset-password-form" class="ms-form" action="${url.loginAction}" method="post">
        <@ms.field id="username" label=msg('ms.login.email') ltr=true inputmode="email" autocomplete="username"
            value=((auth.attemptedUsername)!'') error=fieldError autofocus=!(message?has_content)/>
        <@ms.submit label=msg('ms.forgot.submit')/>
    </form>
    <div class="ms-center ms-after-form">
        <@ms.backLink href=url.loginUrl label=msg('ms.backToLogin')/>
    </div>
</#if>
</@layout.registrationLayout>
