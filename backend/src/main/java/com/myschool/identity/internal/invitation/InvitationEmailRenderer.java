package com.myschool.identity.internal.invitation;

import com.myschool.shared.mail.EmailMessage;
import com.myschool.shared.security.Role;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.Locale;
import java.util.Map;
import org.jspecify.annotations.Nullable;
import org.springframework.stereotype.Component;
import org.thymeleaf.context.Context;
import org.thymeleaf.spring6.SpringTemplateEngine;
import org.thymeleaf.templatemode.TemplateMode;
import org.thymeleaf.templateresolver.ClassLoaderTemplateResolver;

/**
 * Invitation email in FR or AR (F-004 AC-2, design 7): Thymeleaf templates in {@code
 * templates/mail/invitation_{fr|ar}.{html|txt}} (AR is {@code dir="rtl"}). Content: organization legal
 * name in the email's language (AR falls back to FR), role label, link, expiry date ({@code
 * Africa/Tunis}, Latin digits), "ignore if unexpected". No other data. Own template engine: not the
 * MVC view engine (SpEL, no OGNL).
 */
@Component
class InvitationEmailRenderer {

    static final String TAG = "invitation";
    static final ZoneId TUNIS = ZoneId.of("Africa/Tunis");
    static final DateTimeFormatter DATE = DateTimeFormatter.ofPattern("dd/MM/yyyy", Locale.ROOT);

    private static final Map<String, String> SUBJECT = Map.of(
            "fr", "Invitation à rejoindre %s sur MySchool",
            "ar", "دعوة للانضمام إلى %s على MySchool");
    private static final Map<String, Map<Role, String>> ROLE_LABEL = Map.of(
            "fr",
            Map.of(
                    Role.OWNER, "propriétaire",
                    Role.DIRECTOR, "directeur",
                    Role.SECRETARY, "secrétaire",
                    Role.ACCOUNTANT, "comptable",
                    Role.TEACHER, "enseignant"),
            // [VERIFY] with a native speaker (words of the glossary)
            "ar",
            Map.of(
                    Role.OWNER, "المالك",
                    Role.DIRECTOR, "المدير",
                    Role.SECRETARY, "الكاتب",
                    Role.ACCOUNTANT, "المحاسب",
                    Role.TEACHER, "المدرّس"));

    private final SpringTemplateEngine engine = new SpringTemplateEngine();

    InvitationEmailRenderer() {
        engine.addTemplateResolver(resolver(TemplateMode.HTML, ".html", 1));
        engine.addTemplateResolver(resolver(TemplateMode.TEXT, ".txt", 2));
    }

    EmailMessage render(
            String to,
            String language,
            Role role,
            String legalNameFr,
            @Nullable String legalNameAr,
            String link,
            Instant expiresAt) {
        String lang = "ar".equals(language) ? "ar" : "fr";
        String organizationName =
                "ar".equals(lang) && legalNameAr != null && !legalNameAr.isBlank() ? legalNameAr : legalNameFr;
        String subject = SUBJECT.get(lang).formatted(organizationName);
        Context context = new Context(Locale.forLanguageTag(lang));
        context.setVariable("subject", subject);
        context.setVariable("organizationName", organizationName);
        context.setVariable("roleLabel", ROLE_LABEL.get(lang).getOrDefault(role, role.name()));
        context.setVariable("link", link);
        context.setVariable("expiresOn", DATE.format(expiresAt.atZone(TUNIS)));
        String html = engine.process("invitation_" + lang + ".html", context);
        String text = engine.process("invitation_" + lang + ".txt", context);
        return new EmailMessage(to, subject, html, text, TAG);
    }

    private static ClassLoaderTemplateResolver resolver(TemplateMode mode, String suffix, int order) {
        ClassLoaderTemplateResolver resolver = new ClassLoaderTemplateResolver();
        resolver.setPrefix("templates/mail/");
        resolver.setTemplateMode(mode);
        resolver.setCharacterEncoding(StandardCharsets.UTF_8.name());
        resolver.setResolvablePatterns(java.util.Set.of("*" + suffix));
        resolver.setCheckExistence(true);
        resolver.setCacheable(true);
        resolver.setOrder(order);
        return resolver;
    }
}
