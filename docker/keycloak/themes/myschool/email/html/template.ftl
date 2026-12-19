<#-- F-007 MySchool e-mail layout (design README 3.10, spec 2). Used by EVERY Keycloak e-mail: our two designed
     e-mails pass fallbackLink; base e-mails (verification, events...) keep their body inside our layout.
     Mail-client safe: tables, inline CSS only, no image, no web font, no external URL except the action link.
     Direction and language come from the bundle (ms.lang / ms.dir, ADR-0015); inline CSS cannot rely on logical
     values in mail clients, so the alignment is set explicitly from ms.dir. -->

<#-- Helpers shared with the text e-mails (text/*.ftl import this file). -->
<#function msDir><#return msg('ms.dir')></#function>
<#function msAlign><#return (msg('ms.dir') == 'rtl')?then('right', 'left')></#function>

<#-- "Bonjour Amel," or "Bonjour," when the first name is unknown. -->
<#function msHello>
    <#local first = ((user.firstName)!'')?trim>
    <#if first?has_content><#return msg('ms.email.hello', first)></#if>
    <#return msg('ms.email.helloNoName')>
</#function>

<#-- Link validity from Keycloak's linkExpiration (minutes): "30 minutes", "24 heures" (not "1 jour"). Plural
     category per the bundle: one / two / few (3-10) / many, so Arabic gets its forms; French maps them all. -->
<#function msExpiry minutes>
    <#local unit = 'minutes'>
    <#local n = minutes>
    <#if minutes gte 60 && minutes % 60 == 0>
        <#local unit = 'hours'>
        <#local n = minutes / 60>
    </#if>
    <#if n == 1><#local form = 'one'>
    <#elseif n == 2><#local form = 'two'>
    <#elseif n % 100 gte 3 && n % 100 lte 10><#local form = 'few'>
    <#else><#local form = 'many'>
    </#if>
    <#return msg('ms.expiry.' + unit + '.' + form, n?c)>
</#function>

<#macro emailLayout fallbackLink="">
<#assign msFont = (msg('ms.dir') == 'rtl')?then("'Noto Sans Arabic', Tahoma, Arial, sans-serif", "Outfit, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif")>
<#assign msTextAlign = msAlign()>
<!DOCTYPE html>
<html lang="${msg('ms.lang')}" dir="${msDir()}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light">
<meta name="supported-color-schemes" content="light">
<title>${msg('ms.brand')}</title>
</head>
<body style="margin:0;padding:0;background-color:#f9fafb;">
<table role="presentation" dir="${msDir()}" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;background-color:#f9fafb;" bgcolor="#f9fafb">
<tr>
<td align="center" style="padding:24px 12px;">
    <table role="presentation" dir="${msDir()}" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;background-color:#ffffff;border:1px solid #e5e7eb;border-radius:16px;border-collapse:separate;font-family:${msFont};text-align:${msTextAlign};color:#374151;" bgcolor="#ffffff">
        <tr>
            <td style="padding:20px 28px;border-bottom:1px solid #e5e7eb;text-align:${msTextAlign};">
                <table role="presentation" dir="ltr" cellpadding="0" cellspacing="0" border="0" style="display:inline-table;">
                    <tr>
                        <td width="32" height="32" align="center" valign="middle" bgcolor="#465fff" style="width:32px;height:32px;background-color:#465fff;border-radius:9px;color:#ffffff;font-family:Arial, sans-serif;font-size:18px;font-weight:700;line-height:32px;text-align:center;">M</td>
                        <td width="10" style="width:10px;font-size:0;line-height:0;">&nbsp;</td>
                        <td valign="middle" style="font-family:Outfit, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;font-size:17px;font-weight:600;line-height:32px;color:#111827;">${msg('ms.brand')}</td>
                    </tr>
                </table>
            </td>
        </tr>
        <tr>
            <td style="padding:28px;font-family:${msFont};font-size:14px;line-height:22px;color:#374151;text-align:${msTextAlign};">
                <#nested>
            </td>
        </tr>
        <#if fallbackLink?has_content>
        <tr>
            <td style="padding:16px 28px;border-top:1px solid #e5e7eb;font-family:${msFont};font-size:12px;line-height:18px;color:#6b7280;text-align:${msTextAlign};">
                ${msg('ms.email.fallback')}<br>
                <a href="${fallbackLink}" dir="ltr" style="color:#3641f5;word-break:break-all;">${fallbackLink}</a>
            </td>
        </tr>
        </#if>
    </table>
    <table role="presentation" dir="${msDir()}" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;">
        <tr>
            <td style="padding:12px 0 0;font-family:${msFont};font-size:12px;line-height:18px;color:#6b7280;text-align:center;">${msg('ms.email.footer')}</td>
        </tr>
    </table>
</td>
</tr>
</table>
</body>
</html>
</#macro>

<#-- Shared blocks of our designed e-mails. -->
<#macro title text>
<h1 style="margin:0 0 16px;font-size:20px;line-height:30px;font-weight:600;color:#111827;">${text}</h1>
</#macro>

<#macro paragraph muted=false>
<p style="margin:0 0 14px;font-size:<#if muted>13px<#else>14px</#if>;line-height:22px;color:<#if muted>#6b7280<#else>#374151</#if>;"><#nested></p>
</#macro>

<#-- "Bulletproof" button: a table cell with the brand colour and a plain link inside. -->
<#macro button href label>
<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:6px 0 20px;">
    <tr>
        <td bgcolor="#465fff" style="background-color:#465fff;border-radius:10px;">
            <a href="${href}" style="display:inline-block;padding:12px 22px;font-size:15px;font-weight:600;line-height:20px;color:#ffffff;text-decoration:none;border-radius:10px;">${label}</a>
        </td>
    </tr>
</table>
</#macro>
