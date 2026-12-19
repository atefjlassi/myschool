<#ftl output_format="plainText">
<#-- F-007 password reset e-mail, text part: same content and order as the HTML part. -->
<#import "../html/template.ftl" as layout>
${msg('ms.email.reset.title')}

${layout.msHello()}

${msg('ms.email.reset.body')}

${msg('ms.email.reset.cta')}
${link}

${msg('ms.email.reset.validity', layout.msExpiry(linkExpiration))}
${msg('ms.email.reset.ignore')}

--
${msg('ms.email.footer')}
