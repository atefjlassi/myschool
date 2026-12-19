<#-- F-007 3.5 Choose your password (AC-22..24). CP0 items 4 and 9:
     - empty -> missingPasswordMessage on field "password" (shown on #password-new)
     - mismatch -> notMatchPasswordMessage on field "password-confirm"
     - policy errors are GLOBAL messages (message.summary) -> placed on #password-new, matching rule turns red
     - the page opens with resetPasswordMessage (warning): not shown (design: no alert in the default state)
     Rules list numbers come from passwordPolicies (realm policy). Keycloak returns one error at a time. -->
<#import "template.ftl" as layout>
<#import "ms-components.ftl" as ms>
<@layout.registrationLayout msPage="password" msTitle=msg('ms.password.docTitle'); section>
<#if section = "form">
    <#assign minLength = (passwordPolicies.length)!0>
    <#assign maxLength = (passwordPolicies.maxLength)!0>
    <#assign history = (passwordPolicies.passwordHistory)!0>
    <#assign notEmail = ((passwordPolicies.notEmail)!false) || ((passwordPolicies.notUsername)!false)>

    <#-- B1: Keycloak formats the policy numbers with the page locale (Arabic-Indic digits in ar). Its texts are
         matched digit-insensitively, and policy errors are rebuilt from our keys with the realm numbers (?c), so the
         page shows Latin digits and the failing rule turns red in both languages. -->
    <#assign confirmError = messagesPerField.existsError('password-confirm')?then(ms.latinDigits(messagesPerField.get('password-confirm')), '')>
    <#if messagesPerField.existsError('password')>
        <#assign seenError = ms.latinDigits(messagesPerField.get('password'))>
    <#elseif !confirmError?has_content && message?has_content && message.type == 'error'>
        <#assign seenError = ms.latinDigits(message.summary)>
    <#else>
        <#assign seenError = ''>
    </#if>
    <#assign newError = seenError>
    <#assign bad = ''>
    <#if seenError?has_content>
        <#if minLength gt 0 && seenError == msg('invalidPasswordMinLengthMessage', minLength?c)>
            <#assign bad = 'length'>
            <#assign newError = msg('invalidPasswordMinLengthMessage', minLength?c)>
        <#elseif maxLength gt 0 && seenError == msg('invalidPasswordMaxLengthMessage', maxLength?c)>
            <#assign bad = 'length'>
            <#assign newError = msg('invalidPasswordMaxLengthMessage', maxLength?c)>
        <#elseif seenError == msg('invalidPasswordNotEmailMessage') || seenError == msg('invalidPasswordNotUsernameMessage')>
            <#assign bad = 'notEmail'>
            <#assign newError = msg('invalidPasswordNotEmailMessage')>
        <#elseif history gt 0 && seenError == msg('invalidPasswordHistoryMessage', history?c)>
            <#assign bad = 'history'>
            <#assign newError = msg('invalidPasswordHistoryMessage', history?c)>
        </#if>
    </#if>
    <#assign items = []>
    <#if newError?has_content><#assign items = items + [{"id": "password-new", "text": newError}]></#if>
    <#if confirmError?has_content><#assign items = items + [{"id": "password-confirm", "text": confirmError}]></#if>

    <@ms.title text=msg('ms.password.title')/>
    <p class="ms-sub">${msg('ms.password.intro')}</p>
    <@ms.errorSummary items=items/>

    <form id="kc-passwd-update-form" class="ms-form" action="${url.loginAction}" method="post">
        <#-- For password managers: the account this password belongs to (visually hidden, never focused). -->
        <input type="text" id="username" name="username" value="${(username)!((auth.attemptedUsername)!'')}" autocomplete="username"
               class="ms-sr-only" tabindex="-1" aria-hidden="true" readonly>
        <@ms.field id="password-new" label=msg('ms.password.new') type="password" ltr=true autocomplete="new-password"
            describedby="ms-pw-rules" error=newError autofocus=!(items?has_content)>
            <div class="ms-rules" id="ms-pw-rules"<#if minLength gt 0> data-min-length="${minLength?c}"</#if>>
                <p>${msg('ms.password.rules')}</p>
                <ul>
                    <#if minLength gt 0>
                        <li data-rule="length"<#if bad == 'length'> class="ms-bad"</#if>>
                            <@ms.icon name="dot" cls="ms-rule-todo"/><@ms.icon name="check" cls="ms-rule-ok"/><@ms.icon name="x" cls="ms-rule-bad"/>
                            <span>${msg('ms.password.rule.length', minLength?c)}</span>
                            <span class="ms-sr-only ms-rule-done" hidden> ${msg('ms.password.rule.done')}</span>
                        </li>
                    </#if>
                    <#if notEmail>
                        <li data-rule="notEmail"<#if bad == 'notEmail'> class="ms-bad"</#if>>
                            <@ms.icon name="dot" cls="ms-rule-todo"/><@ms.icon name="check" cls="ms-rule-ok"/><@ms.icon name="x" cls="ms-rule-bad"/>
                            <span>${msg('ms.password.rule.notEmail')}</span>
                        </li>
                    </#if>
                    <#if history gt 0>
                        <li data-rule="history"<#if bad == 'history'> class="ms-bad"</#if>>
                            <@ms.icon name="dot" cls="ms-rule-todo"/><@ms.icon name="check" cls="ms-rule-ok"/><@ms.icon name="x" cls="ms-rule-bad"/>
                            <span>${msg('ms.password.rule.history', history?c)}</span>
                        </li>
                    </#if>
                </ul>
            </div>
        </@ms.field>
        <@ms.field id="password-confirm" label=msg('ms.password.confirm') type="password" ltr=true autocomplete="new-password"
            error=confirmError/>
        <p class="ms-help">${msg('ms.password.tip')}</p>
        <label class="ms-check" for="logout-sessions">
            <input type="checkbox" id="logout-sessions" name="logout-sessions" value="on" checked>
            <span>${msg('ms.password.logoutOthers')}</span>
        </label>
        <@ms.submit label=msg('ms.password.submit') name="login"/>
        <#if isAppInitiatedAction??>
            <button class="ms-btn ms-btn-outline" type="submit" name="cancel-aia" value="true" formnovalidate>${msg('doCancel')}</button>
        </#if>
    </form>
</#if>
</@layout.registrationLayout>
