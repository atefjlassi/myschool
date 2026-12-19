<#-- F-007 MySchool components (design README 3, 6). Imported by our designed pages only.
     No inline script or style. Field error ids follow Keycloak's input-error-<field> pattern (spec 1.4). -->


<#-- Message text when the key exists in a bundle, else the fallback key's text. -->
<#function msgOr key fallback>
    <#local t = msg(key)>
    <#if t == key><#return msg(fallback)></#if>
    <#return t>
</#function>

<#-- Latin digits everywhere (B1; app rule fr-TN/ar-TN with Latin digits). Keycloak formats numeric message
     arguments with the page locale, so in Arabic "{0}" becomes Arabic-Indic digits (U+0660-0669; U+06F0-06F9
     covered too). Used to compare Keycloak texts digit-insensitively and to normalise what we display. -->
<#function latinDigits text>
    <#local arabicIndic = ["\x0660", "\x0661", "\x0662", "\x0663", "\x0664", "\x0665", "\x0666", "\x0667", "\x0668", "\x0669"]>
    <#local extended = ["\x06F0", "\x06F1", "\x06F2", "\x06F3", "\x06F4", "\x06F5", "\x06F6", "\x06F7", "\x06F8", "\x06F9"]>
    <#local out = text>
    <#list 0..9 as d>
        <#local out = out?replace(arabicIndic[d], d?c)?replace(extended[d], d?c)>
    </#list>
    <#return out>
</#function>

<#-- True when the page message text equals one of the given Keycloak keys' text (spec 1.5, R2). -->
<#function messageIs keys>
    <#if !(message?has_content)><#return false></#if>
    <#list keys as k>
        <#if message.summary == msg(k)><#return true></#if>
    </#list>
    <#return false>
</#function>

<#-- App URL for "Retour à MySchool": one of OUR clients' base URL, else theme property msAppUrl. Keycloak's
     own clients (e.g. "account" when no client_id is given) would lead to the account console (out of scope). -->
<#function appUrl>
    <#if (client.baseUrl)?has_content && ((client.clientId)!'')?starts_with('myschool-')><#return client.baseUrl></#if>
    <#return properties.msAppUrl!'/'>
</#function>

<#macro icon name cls="">
<svg class="ms-icon<#if cls?has_content> ${cls}</#if>" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><#switch name>
<#case "eye"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/><#break>
<#case "eyeOff"><path d="M3 3l18 18"/><path d="M10.6 5.1A10.9 10.9 0 0 1 12 5c6.5 0 10 7 10 7a17.6 17.6 0 0 1-3.2 4.2M6.6 6.6C3.9 8.4 2 12 2 12s3.5 7 10 7a10 10 0 0 0 5.4-1.6"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/><#break>
<#case "alert"><circle cx="12" cy="12" r="9"/><path d="M12 7.5v5.5"/><path d="M12 16.5h.01"/><#break>
<#case "check"><circle cx="12" cy="12" r="9"/><path d="M8 12.5l2.7 2.7L16 9.8"/><#break>
<#case "info"><circle cx="12" cy="12" r="9"/><path d="M12 11v5.5"/><path d="M12 7.5h.01"/><#break>
<#case "lock"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/><#break>
<#case "clock"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/><#break>
<#case "back"><path d="M15 6l-6 6 6 6"/><#break>
<#case "logout"><path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3"/><path d="M10 17l-5-5 5-5"/><path d="M5 12h11"/><#break>
<#case "x"><circle cx="12" cy="12" r="9"/><path d="M9 9l6 6M15 9l-6 6"/><#break>
<#case "dot"><circle cx="12" cy="12" r="4"/><#break>
<#case "user"><circle cx="12" cy="8" r="4"/><path d="M4 20c1.5-4 4.5-6 8-6s6.5 2 8 6"/><#break>
</#switch></svg></#macro>

<#-- Page heading: one <h1> per page (#ms-title). focusTitle: info/error/expired pages focus it on load (JS). -->
<#macro title text focusTitle=false>
<h1 id="ms-title" class="ms-h1" tabindex="-1"<#if focusTitle> data-autofocus-title</#if>>${text}</h1>
</#macro>

<#-- Status icon of info/error/expired pages. kind: ok | err | info | warn -->
<#macro badge kind name cls="">
<div class="ms-badge ms-badge-${kind}"><@icon name=name cls=cls/></div>
</#macro>

<#-- Alert box. type: err | ok | warn | info. Single-message alerts are #ms-alert (focused on load by JS). -->
<#macro alert type alertTitle="" id="ms-alert">
<#local iconName = {"err":"alert","ok":"check","warn":"alert","info":"info"}[type]>
<div id="${id}" class="ms-alert ms-alert-${type}" role="<#if type == 'err' || type == 'warn'>alert<#else>status</#if>" tabindex="-1">
    <@icon name=iconName/>
    <div class="ms-alert-body">
        <#if alertTitle?has_content><p class="ms-alert-title">${alertTitle}</p></#if>
        <#nested>
    </div>
</div>
</#macro>

<#-- Error summary (AC-38): items = [{"id": field id, "text": message}], links to each invalid field. -->
<#macro errorSummary items>
<#if items?has_content>
<div id="ms-error-summary" class="ms-alert ms-alert-err" role="alert" tabindex="-1">
    <@icon name="alert"/>
    <div class="ms-alert-body">
        <p class="ms-alert-title">${msg("ms.errorSummary")}</p>
        <ul>
            <#list items as item><li><a href="#${item.id}">${item.text}</a></li></#list>
        </ul>
    </div>
</div>
</#if>
</#macro>

<#-- Text or password field (label, input, help, nested extra such as the rules list, error).
     invalid marks the input without a field message (login: one alert, both fields marked alike, CP0 item 1). -->
<#macro field id label name=id type="text" value="" error="" help="" describedby="" autocomplete="" inputmode=""
              ltr=false autoDir=false required=true readonly=false autofocus=false invalid=false>
<#local ids = []>
<#if help?has_content><#local ids = ids + [id + "-help"]></#if>
<#if describedby?has_content><#local ids = ids + [describedby]></#if>
<#if error?has_content><#local ids = ids + ["input-error-" + id]></#if>
<#local isInvalid = invalid || error?has_content>
<div class="ms-field">
    <label class="ms-label" for="${id}">${label}</label>
    <#if type == "password"><div class="ms-pw"></#if>
    <input class="ms-input<#if ltr> ms-ltr</#if>" id="${id}"<#if name?has_content> name="${name}"</#if> type="${type}"<#rt>
        <#if ltr> dir="ltr"<#elseif autoDir> dir="auto"</#if><#t>
        <#if autocomplete?has_content> autocomplete="${autocomplete}"</#if><#t>
        <#if inputmode?has_content> inputmode="${inputmode}"</#if><#t>
        <#if ltr && type != "password"> autocapitalize="none" spellcheck="false"</#if><#t>
        <#if readonly> readonly aria-readonly="true"<#elseif required> required</#if><#t>
        <#if value?has_content> value="${value}"</#if><#t>
        <#if isInvalid> aria-invalid="true"</#if><#t>
        <#if ids?has_content> aria-describedby="${ids?join(' ')}"</#if><#t>
        <#if autofocus> autofocus</#if>><#lt>
    <#if type == "password">
        <button type="button" class="ms-eye" hidden data-ms-toggle aria-controls="${id}" aria-pressed="false"
                aria-label="${msg('ms.pw.show')}" data-label-show="${msg('ms.pw.show')}" data-label-hide="${msg('ms.pw.hide')}">
            <@icon name="eye" cls="ms-eye-show"/><@icon name="eyeOff" cls="ms-eye-hide"/>
        </button>
    </div>
    </#if>
    <#if help?has_content><p class="ms-help" id="${id}-help">${help}</p></#if>
    <#nested>
    <#if error?has_content><p class="ms-ferr" id="input-error-${id}"><@icon name="alert"/><span>${error}</span></p></#if>
</div>
</#macro>

<#-- Primary submit button; busyLabel: label while submitting (JS, AC-8). -->
<#macro submit label id="" name="" busyLabel="">
<button class="ms-btn" type="submit"<#if id?has_content> id="${id}"</#if><#if name?has_content> name="${name}"</#if><#if busyLabel?has_content> data-busy-label="${busyLabel}"</#if>><span class="ms-spin" aria-hidden="true"></span><span class="ms-btn-label">${label}</span></button>
</#macro>

<#-- Link styled as a button (info "proceed" actions are links, never forms: KeycloakInvitationIT follows hrefs). -->
<#macro linkButton href label outline=false id="">
<a class="ms-btn<#if outline> ms-btn-outline</#if>" href="${href}"<#if id?has_content> id="${id}"</#if>>${label}</a>
</#macro>

<#-- Text link with a back arrow that flips in RTL. -->
<#macro backLink href label id="">
<a class="ms-link" href="${href}"<#if id?has_content> id="${id}"</#if>><@icon name="back" cls="ms-flip"/><span>${label}</span></a>
</#macro>
