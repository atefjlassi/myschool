package com.myschool.shared.mail.internal;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.header;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.jsonPath;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.method;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withServerError;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withStatus;

import com.myschool.shared.mail.EmailDeliveryException;
import com.myschool.shared.mail.EmailMessage;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;

/**
 * F-004 AC-2 / design 7 [VERIFY Brevo payload]: {@code POST https://api.brevo.com/v3/smtp/email}, header
 * {@code api-key}, body {@code sender{name,email}, to[{email}], subject, htmlContent, textContent,
 * tags}, {@code 201 {messageId}} (Brevo API v3 "Send a transactional email").
 */
@ExtendWith(OutputCaptureExtension.class)
class BrevoEmailSenderTest {

    private static final MailProperties PROPERTIES = new MailProperties(
            "brevo",
            "no-reply@myschool.tn",
            "MySchool",
            new MailProperties.Brevo("test-api-key", "https://api.brevo.com"));
    private static final EmailMessage MESSAGE =
            new EmailMessage("owner@example.tn", "Invitation", "<p>Bonjour</p>", "Bonjour", "invitation");

    private MockRestServiceServer server;
    private BrevoEmailSender sender;

    @BeforeEach
    void setUp() {
        RestClient.Builder builder = RestClient.builder();
        server = MockRestServiceServer.bindTo(builder).build();
        sender = new BrevoEmailSender(
                BrevoEmailSender.configure(builder, PROPERTIES.brevo()).build(), PROPERTIES);
    }

    // AC-2
    @Test
    void send_accepted201_postsDocumentedPayload(CapturedOutput output) {
        server.expect(requestTo("https://api.brevo.com/v3/smtp/email"))
                .andExpect(method(HttpMethod.POST))
                .andExpect(header("api-key", "test-api-key"))
                .andExpect(jsonPath("$.sender.name").value("MySchool"))
                .andExpect(jsonPath("$.sender.email").value("no-reply@myschool.tn"))
                .andExpect(jsonPath("$.to[0].email").value("owner@example.tn"))
                .andExpect(jsonPath("$.to.length()").value(1))
                .andExpect(jsonPath("$.subject").value("Invitation"))
                .andExpect(jsonPath("$.htmlContent").value("<p>Bonjour</p>"))
                .andExpect(jsonPath("$.textContent").value("Bonjour"))
                .andExpect(jsonPath("$.tags[0]").value("invitation"))
                .andRespond(withStatus(HttpStatus.CREATED)
                        .contentType(MediaType.APPLICATION_JSON)
                        .body("{\"messageId\":\"<202612151200.123@smtp-relay.mailin.fr>\"}"));

        sender.send(MESSAGE);

        server.verify();
        assertThat(output.getAll()).contains("mail_sent tag=invitation").doesNotContain("owner@example.tn");
    }

    // AC-2: 4xx -> EmailDeliveryException, no address in logs
    @Test
    void send_rejected400_throwsDeliveryException(CapturedOutput output) {
        server.expect(requestTo("https://api.brevo.com/v3/smtp/email"))
                .andRespond(withStatus(HttpStatus.BAD_REQUEST)
                        .contentType(MediaType.APPLICATION_JSON)
                        .body("{\"code\":\"invalid_parameter\",\"message\":\"email is not valid\"}"));

        assertThatThrownBy(() -> sender.send(MESSAGE)).isInstanceOf(EmailDeliveryException.class);
        assertThat(output.getAll()).contains("status=400").doesNotContain("owner@example.tn");
    }

    // AC-2: 5xx -> EmailDeliveryException (no retry)
    @Test
    void send_serverError_throwsDeliveryException() {
        server.expect(requestTo("https://api.brevo.com/v3/smtp/email")).andRespond(withServerError());

        assertThatThrownBy(() -> sender.send(MESSAGE)).isInstanceOf(EmailDeliveryException.class);
        server.verify();
    }

    // design 12: provider brevo without API key fails startup
    @Test
    void brevo_missingApiKey_failsFast() {
        MailProperties withoutKey =
                new MailProperties("brevo", "no-reply@myschool.tn", "MySchool", new MailProperties.Brevo("", null));

        assertThatThrownBy(() -> MailConfiguration.brevo(withoutKey, RestClient.builder()))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("BREVO_API_KEY");
    }

    // the recipient is personal data: never in toString
    @Test
    void emailMessage_toString_hidesRecipientAndBody() {
        assertThat(MESSAGE.toString()).doesNotContain("owner@example.tn").doesNotContain("Bonjour");
    }
}
