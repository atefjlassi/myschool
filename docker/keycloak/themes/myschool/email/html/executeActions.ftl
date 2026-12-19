<#-- F-007 account activation e-mail (execute-actions, design 3.10, AC-32). The body names the required actions:
     both steps when UPDATE_PROFILE is asked, else the password step only (existing user invited again). -->
<#import "template.ftl" as layout>
<#assign bodyKey = ((requiredActions![])?seq_contains('UPDATE_PROFILE'))?then('ms.email.setup.body.both', 'ms.email.setup.body.passwordOnly')>
<@layout.emailLayout fallbackLink=link>
<@layout.title text=msg('ms.email.setup.title')/>
<@layout.paragraph>${layout.msHello()}</@layout.paragraph>
<@layout.paragraph>${msg(bodyKey)}</@layout.paragraph>
<@layout.button href=link label=msg('ms.email.setup.cta')/>
<@layout.paragraph muted=true>${msg('ms.email.setup.validity', layout.msExpiry(linkExpiration))}</@layout.paragraph>
</@layout.emailLayout>
