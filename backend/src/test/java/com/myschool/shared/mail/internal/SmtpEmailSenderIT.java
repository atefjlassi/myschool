package com.myschool.shared.mail.internal;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.myschool.shared.mail.EmailDeliveryException;
import com.myschool.shared.mail.EmailMessage;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.springframework.mail.javamail.JavaMailSenderImpl;
import org.springframework.web.client.RestClient;
import org.testcontainers.containers.GenericContainer;
import org.testcontainers.containers.wait.strategy.Wait;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** F-004 AC-2 / AC-16: the SMTP adapter against a real Mailpit; read back through Mailpit's API. */
class SmtpEmailSenderIT {

    static final String MAILPIT_IMAGE = "axllent/mailpit:v1.34";
    private static final JsonMapper JSON = JsonMapper.builder().build();
    private static final MailProperties PROPERTIES =
            new MailProperties("smtp", "no-reply@myschool.local", "MySchool", null);

    private static GenericContainer<?> mailpit;

    @BeforeAll
    static void start() {
        mailpit = new GenericContainer<>(MAILPIT_IMAGE)
                .withExposedPorts(1025, 8025)
                .waitingFor(Wait.forHttp("/livez").forPort(8025));
        mailpit.start();
    }

    @AfterAll
    static void stop() {
        if (mailpit != null) {
            mailpit.stop();
        }
    }

    // AC-2 / AC-16: delivered with the fixed sender, subject, HTML + text parts (Arabic intact)
    @Test
    void send_mailpit_messageVisibleWithSenderAndBothParts() {
        JavaMailSenderImpl javaMail = new JavaMailSenderImpl();
        javaMail.setHost(mailpit.getHost());
        javaMail.setPort(mailpit.getMappedPort(1025));
        SmtpEmailSender sender = new SmtpEmailSender(javaMail, PROPERTIES);

        sender.send(new EmailMessage(
                "owner@example.tn",
                "دعوة للانضمام إلى مدرسة الأمل على MySchool",
                "<p dir=\"rtl\">مرحبًا</p>",
                "مرحبًا",
                "invitation"));

        RestClient api = RestClient.create("http://" + mailpit.getHost() + ":" + mailpit.getMappedPort(8025));
        JsonNode list =
                JSON.readTree(api.get().uri("/api/v1/messages").retrieve().body(String.class));
        assertThat(list.get("total").asInt()).isEqualTo(1);
        JsonNode summary = list.get("messages").get(0);
        assertThat(summary.get("From").get("Address").asString()).isEqualTo("no-reply@myschool.local");
        assertThat(summary.get("From").get("Name").asString()).isEqualTo("MySchool");
        assertThat(summary.get("To").get(0).get("Address").asString()).isEqualTo("owner@example.tn");
        assertThat(summary.get("Subject").asString()).isEqualTo("دعوة للانضمام إلى مدرسة الأمل على MySchool");
        JsonNode message = JSON.readTree(api.get()
                .uri("/api/v1/message/{id}", summary.get("ID").asString())
                .retrieve()
                .body(String.class));
        assertThat(message.get("HTML").asString()).contains("dir=\"rtl\"", "مرحبًا");
        assertThat(message.get("Text").asString()).contains("مرحبًا");
    }

    // AC-2: unreachable SMTP server -> EmailDeliveryException
    @Test
    void send_unreachableServer_throwsDeliveryException() {
        JavaMailSenderImpl javaMail = new JavaMailSenderImpl();
        javaMail.setHost("127.0.0.1");
        javaMail.setPort(1);
        SmtpEmailSender sender = new SmtpEmailSender(javaMail, PROPERTIES);

        assertThatThrownBy(() -> sender.send(new EmailMessage("a@example.tn", "s", "<p>h</p>", "t", "invitation")))
                .isInstanceOf(EmailDeliveryException.class);
    }
}
