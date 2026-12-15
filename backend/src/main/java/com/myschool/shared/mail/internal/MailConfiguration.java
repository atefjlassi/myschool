package com.myschool.shared.mail.internal;

import com.myschool.shared.mail.EmailSender;
import java.net.http.HttpClient;
import java.time.Duration;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.web.client.RestClient;

/** Selects the {@link EmailSender} adapter from {@code myschool.mail.provider}; fails startup if misconfigured. */
@Configuration(proxyBeanMethods = false)
@EnableConfigurationProperties(MailProperties.class)
class MailConfiguration {

    static final Duration CONNECT_TIMEOUT = Duration.ofSeconds(2);
    static final Duration READ_TIMEOUT = Duration.ofSeconds(5);

    @Bean
    EmailSender emailSender(
            MailProperties properties,
            ObjectProvider<JavaMailSender> javaMailSender,
            RestClient.Builder restClientBuilder) {
        if (properties.from() == null || properties.from().isBlank()) {
            throw new IllegalStateException("myschool.mail.from (MAIL_FROM) is required");
        }
        String provider = properties.provider() == null ? "" : properties.provider();
        return switch (provider) {
            case MailProperties.SMTP -> {
                JavaMailSender sender = javaMailSender.getIfAvailable();
                if (sender == null) {
                    throw new IllegalStateException("myschool.mail.provider=smtp requires spring.mail.host");
                }
                yield new SmtpEmailSender(sender, properties);
            }
            case MailProperties.BREVO -> brevo(properties, restClientBuilder);
            default -> throw new IllegalStateException("myschool.mail.provider must be smtp or brevo");
        };
    }

    static BrevoEmailSender brevo(MailProperties properties, RestClient.Builder restClientBuilder) {
        MailProperties.Brevo brevo = properties.brevo();
        if (brevo == null || brevo.apiKey() == null || brevo.apiKey().isBlank()) {
            throw new IllegalStateException(
                    "myschool.mail.brevo.api-key (BREVO_API_KEY) is required for provider brevo");
        }
        JdkClientHttpRequestFactory requestFactory = new JdkClientHttpRequestFactory(
                HttpClient.newBuilder().connectTimeout(CONNECT_TIMEOUT).build());
        requestFactory.setReadTimeout(READ_TIMEOUT);
        RestClient restClient = BrevoEmailSender.configure(
                        restClientBuilder.clone().requestFactory(requestFactory), brevo)
                .build();
        return new BrevoEmailSender(restClient, properties);
    }
}
