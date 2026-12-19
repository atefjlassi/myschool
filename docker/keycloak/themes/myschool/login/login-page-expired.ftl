<#-- F-007 3.7 Page expired (AC-29). Base link ids kept (#loginRestartLink, #loginContinueLink). -->
<#import "template.ftl" as layout>
<#import "ms-components.ftl" as ms>
<@layout.registrationLayout msPage="expired" msTitle=msg('ms.expired.docTitle'); section>
<#if section = "form">
    <@ms.badge kind="warn" name="clock"/>
    <@ms.title text=msg('ms.expired.title') focusTitle=true/>
    <p class="ms-body-text">${msg('ms.expired.body')}</p>
    <div class="ms-stack">
        <@ms.linkButton href=url.loginRestartFlowUrl label=msg('ms.expired.restart') id="loginRestartLink"/>
        <@ms.linkButton href=url.loginAction label=msg('ms.expired.continue') outline=true id="loginContinueLink"/>
    </div>
</#if>
</@layout.registrationLayout>
