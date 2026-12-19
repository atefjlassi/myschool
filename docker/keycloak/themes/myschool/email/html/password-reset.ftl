<#-- F-007 password reset e-mail (design 3.10, AC-32). Variables: link, linkExpiration (minutes), user. -->
<#import "template.ftl" as layout>
<@layout.emailLayout fallbackLink=link>
<@layout.title text=msg('ms.email.reset.title')/>
<@layout.paragraph>${layout.msHello()}</@layout.paragraph>
<@layout.paragraph>${msg('ms.email.reset.body')}</@layout.paragraph>
<@layout.button href=link label=msg('ms.email.reset.cta')/>
<@layout.paragraph muted=true>${msg('ms.email.reset.validity', layout.msExpiry(linkExpiration))}</@layout.paragraph>
<@layout.paragraph muted=true>${msg('ms.email.reset.ignore')}</@layout.paragraph>
</@layout.emailLayout>
