<#ftl output_format="plainText">
<#-- F-007 account activation e-mail, text part: same content and order as the HTML part. -->
<#import "../html/template.ftl" as layout>
<#assign bodyKey = ((requiredActions![])?seq_contains('UPDATE_PROFILE'))?then('ms.email.setup.body.both', 'ms.email.setup.body.passwordOnly')>
${msg('ms.email.setup.title')}

${layout.msHello()}

${msg(bodyKey)}

${msg('ms.email.setup.cta')}
${link}

${msg('ms.email.setup.validity', layout.msExpiry(linkExpiration))}

--
${msg('ms.email.footer')}
