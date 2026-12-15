package com.myschool.shared.mail.internal;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * {@code myschool.mail.*}.
 *
 * @param provider {@code smtp} or {@code brevo}
 * @param from sender address ({@code MAIL_FROM}), e.g. {@code no-reply@myschool.local}
 * @param fromName sender display name ({@code MySchool})
 * @param brevo Brevo transactional API settings (provider {@code brevo} only)
 */
@ConfigurationProperties("myschool.mail")
public record MailProperties(String provider, String from, String fromName, Brevo brevo) {

    public static final String SMTP = "smtp";
    public static final String BREVO = "brevo";

    /** @param apiKey secret ({@code BREVO_API_KEY}); required when the provider is {@code brevo} */
    public record Brevo(String apiKey, String baseUrl) {}
}
