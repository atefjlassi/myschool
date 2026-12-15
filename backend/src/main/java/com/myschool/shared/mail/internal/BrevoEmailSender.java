package com.myschool.shared.mail.internal;

import com.myschool.shared.mail.EmailDeliveryException;
import com.myschool.shared.mail.EmailMessage;
import com.myschool.shared.mail.EmailSender;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.MediaType;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestClientResponseException;

/**
 * Brevo transactional API adapter ({@code myschool.mail.provider = brevo}): {@code POST
 * /v3/smtp/email} with header {@code api-key}, expects {@code 201 {messageId}}. Timeouts 2 s / 5 s, no
 * retry (the admin resends). Logs the tag and HTTP status only.
 */
@Slf4j
@RequiredArgsConstructor
class BrevoEmailSender implements EmailSender {

    static final String PATH = "/v3/smtp/email";
    static final String API_KEY_HEADER = "api-key";

    static final String DEFAULT_BASE_URL = "https://api.brevo.com";

    private final RestClient restClient;
    private final MailProperties properties;

    /** Base URL and {@code api-key} header on {@code builder} (the caller sets timeouts). */
    static RestClient.Builder configure(RestClient.Builder builder, MailProperties.Brevo brevo) {
        return builder.baseUrl(brevo.baseUrl() == null ? DEFAULT_BASE_URL : brevo.baseUrl())
                .defaultHeader(API_KEY_HEADER, brevo.apiKey());
    }

    @Override
    public void send(EmailMessage message) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("sender", Map.of("name", properties.fromName(), "email", properties.from()));
        body.put("to", List.of(Map.of("email", message.to())));
        body.put("subject", message.subject());
        body.put("htmlContent", message.htmlBody());
        body.put("textContent", message.textBody());
        body.put("tags", List.of(message.tag()));
        try {
            restClient
                    .post()
                    .uri(PATH)
                    .contentType(MediaType.APPLICATION_JSON)
                    .accept(MediaType.APPLICATION_JSON)
                    .body(body)
                    .retrieve()
                    .toBodilessEntity();
            log.info("mail_sent tag={} provider=brevo", message.tag());
        } catch (RestClientResponseException e) {
            log.warn(
                    "mail_failed tag={} provider=brevo status={}",
                    message.tag(),
                    e.getStatusCode().value());
            throw new EmailDeliveryException("Brevo rejected the email", e);
        } catch (RestClientException e) {
            log.warn(
                    "mail_failed tag={} provider=brevo: {}",
                    message.tag(),
                    e.getClass().getSimpleName());
            throw new EmailDeliveryException("Brevo unavailable", e);
        }
    }
}
