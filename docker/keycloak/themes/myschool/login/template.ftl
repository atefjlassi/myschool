<#-- F-007 MySchool layout, direction B split screen (design README 2-3, spec 1.4, ADR-0015).
     Same macro name and parameters as base's registrationLayout, so every base page renders inside it (AC-6).
     Our designed pages pass msPage (their own <h1>, messages and markup) and msTitle (document title).
     No inline script/style, no external URL (AC-5). Base's inline scripts are intentionally dropped: the
     authChecker.js session polling (other-tab sign-in detection), the importmap and the data-once-link helper. -->
<#import "ms-components.ftl" as ms>
<#macro registrationLayout bodyClass="" displayInfo=false displayMessage=true displayRequiredFields=false msPage="" msTitle="">
<!DOCTYPE html>
<html lang="${msg('ms.lang')}" dir="${msg('ms.dir')}">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="robots" content="noindex, nofollow">
    <meta name="color-scheme" content="light">
    <title>${msTitle?has_content?then(msTitle, msg('ms.docTitle.default'))}</title>
    <link rel="icon" href="data:,">
    <link rel="stylesheet" href="${url.resourcesPath}/css/myschool.css">
    <script defer src="${url.resourcesPath}/js/myschool.js"></script>
    <#if scripts??>
        <#list scripts as script>
            <script src="${script}"></script>
        </#list>
    </#if>
</head>
<body class="ms-body<#if bodyClass?has_content> ${bodyClass}</#if>" data-page-id="login-${pageId!''}">
<#-- Skip link (WCAG 2.4.1): first focusable element, visually hidden until focused. Tab order: skip link,
     then the language switch, then the form (AC-39). -->
<a class="ms-skip" href="#ms-main">${msg('ms.skip')}</a>
<div class="ms-shell">
    <div class="ms-col">
        <div class="ms-band">
            <span class="ms-wm"><span class="ms-mono" aria-hidden="true">M</span><span class="ms-wm-text" lang="en" dir="ltr">${msg('ms.brand')}</span></span>
            <span class="ms-hello"><span lang="fr" dir="ltr">${msg('ms.band.welcomeFr')}</span><span aria-hidden="true">·</span><span lang="ar" dir="rtl">${msg('ms.band.welcomeAr')}</span></span>
        </div>
        <header class="ms-topbar">
            <#if realm.internationalizationEnabled && locale.supported?size gt 1>
                <nav aria-label="${msg('ms.language')}">
                    <ul class="ms-lang">
                        <#-- Flag and short text (IMP-005): fr before ar. The name of the language is the label. --><#list locale.supported?sort_by('languageTag')?reverse as l>
                            <li><a href="${l.url}" lang="${l.languageTag}" hreflang="${l.languageTag}" dir="<#if l.languageTag == 'ar'>rtl<#else>ltr</#if>"<#if l.languageTag == locale.currentLanguageTag> aria-current="true"</#if> aria-label="${ms.msgOr('ms.lang.' + l.languageTag, 'locale_' + l.languageTag)}" title="${ms.msgOr('ms.lang.' + l.languageTag, 'locale_' + l.languageTag)}"><img src="${url.resourcesPath}/img/flag-${l.languageTag}.svg" alt="" width="24" height="16"><span aria-hidden="true">${ms.msgOr('ms.lang.short.' + l.languageTag, 'locale_' + l.languageTag)}</span></a></li>
                        </#list>
                    </ul>
                </nav>
            </#if>
        </header>
        <main id="ms-main" class="ms-main" tabindex="-1">
            <div class="ms-formwrap">
                <#if msPage?has_content>
                    <#nested "form">
                <#else>
                    <#-- A base page we did not design (AC-6): base sections inside our layout. -->
                    <h1 id="ms-title" class="ms-h1"><span id="kc-page-title"><#nested "header"></span></h1>
                    <#if auth?has_content && auth.showUsername() && !auth.showResetCredentials()>
                        <#nested "show-username">
                        <p id="kc-username" class="ms-username">
                            <span id="kc-attempted-username" dir="ltr">${auth.attemptedUsername}</span>
                            <a id="reset-login" class="ms-link" href="${url.loginRestartFlowUrl}">${msg('restartLoginTooltip')}</a>
                        </p>
                    </#if>
                    <#if displayRequiredFields>
                        <p class="ms-help">* ${msg('requiredFields')}</p>
                    </#if>
                    <#if displayMessage && message?has_content && (message.type != 'warning' || !isAppInitiatedAction??)>
                        <#assign msAlertType = {"error":"err","success":"ok","warning":"warn","info":"info"}[message.type]!"info">
                        <@ms.alert type=msAlertType><p>${kcSanitize(message.summary)?no_esc}</p></@ms.alert>
                    </#if>
                    <div class="ms-generic">
                        <#nested "form">
                    </div>
                    <#if auth?has_content && auth.showTryAnotherWayLink()>
                        <form id="kc-select-try-another-way-form" action="${url.loginAction}" method="post">
                            <input type="hidden" name="tryAnotherWay" value="on">
                            <button type="submit" id="try-another-way" class="ms-linkbtn">${msg('doTryAnotherWay')}</button>
                        </form>
                    </#if>
                    <#nested "socialProviders">
                    <#if displayInfo>
                        <div id="kc-info" class="ms-info">
                            <#nested "info">
                        </div>
                    </#if>
                </#if>
            </div>
        </main>
        <footer class="ms-foot">${msg('ms.footer')}</footer>
    </div>
    <aside class="ms-panel">
        <div class="ms-panel-inner">
            <span class="ms-mono ms-mono-lg" aria-hidden="true">M</span>
            <p class="ms-pname" lang="en" dir="ltr">${msg('ms.brand')}</p>
            <p class="ms-wfr" lang="fr" dir="ltr">${msg('ms.panel.welcomeFr')}</p>
            <p class="ms-war" lang="ar" dir="rtl">${msg('ms.panel.welcomeAr')}</p>
            <p class="ms-tag">${msg('ms.panel.tagline')}</p>
        </div>
    </aside>
</div>
</body>
</html>
</#macro>
