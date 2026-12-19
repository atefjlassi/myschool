<#-- F-007 CP0 spike layout (test only): same macro signature as base, every base page renders its own
     sections inside it, preceded by a dump of what the page model offers (KeycloakBehaviourIT reads it). -->
<#macro registrationLayout bodyClass="" displayInfo=false displayMessage=true displayRequiredFields=false>
<!DOCTYPE html>
<html lang="${lang!''}">
<head><meta charset="utf-8"><title>spike</title></head>
<body>
<div id="spike-page">${pageId!''}</div>
<div id="spike-model"><#attempt><#list .data_model?keys?sort as k>${k}<#sep>,</#list><#recover>unavailable</#attempt></div>
<div id="spike-locale"><#attempt>${locale.currentLanguageTag}|rtl=${(locale.rtl??)?c}<#recover>none</#attempt></div>
<#attempt><#if message?has_content><div id="spike-message" data-type="${message.type}">${message.summary}</div></#if><#recover></#attempt>
<#attempt><#if messagesPerField??><#list ["global", "username", "password", "password-new", "password-confirm", "email", "firstName", "lastName"] as f><#if messagesPerField.existsError(f)><div id="spike-field-${f}">${messagesPerField.get(f)}</div></#if></#list></#if><#recover></#attempt>
<#attempt><#if auth?? && auth.attemptedUsername??><div id="spike-attempted">${auth.attemptedUsername}</div></#if><#recover></#attempt>
<#attempt><#if traceId??><div id="spike-trace">${traceId}</div></#if><#recover></#attempt>
<#attempt><#if requiredActions??><div id="spike-required-actions"><#list requiredActions as a>${a}<#sep>,</#list></div></#if><#recover></#attempt>
<#attempt><#if actionUri??><div id="spike-action-uri">${actionUri}</div></#if><#recover></#attempt>
<#attempt><#if pageRedirectUri??><div id="spike-page-redirect">${pageRedirectUri}</div></#if><#recover></#attempt>
<#attempt><#if client??><div id="spike-client">${client.clientId!''}|${client.baseUrl!''}</div></#if><#recover></#attempt>
<#attempt><#if messageHeader??><div id="spike-message-header">${messageHeader}</div></#if><#recover></#attempt>
<#attempt><#if passwordPolicies??><div id="spike-policies">length=${(passwordPolicies.length?c)!'-'};maxLength=${(passwordPolicies.maxLength?c)!'-'};passwordHistory=${(passwordPolicies.passwordHistory?c)!'-'};notUsername=${passwordPolicies.notUsername?c};notEmail=${passwordPolicies.notEmail?c}</div></#if><#recover><div id="spike-policies">present-unprintable</div></#attempt>
<#attempt><#list locale.supported as l><a class="spike-locale" hreflang="${l.languageTag}" href="${l.url}">${l.label}</a></#list><#recover></#attempt>
<h1 id="spike-title"><#nested "header"></h1>
<#nested "form">
<#nested "info">
</body>
</html>
</#macro>
