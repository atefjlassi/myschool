package com.myschool.shared.mail.internal;

import com.myschool.shared.mail.EmailDeliveryException;
import com.myschool.shared.mail.EmailMessage;
import com.myschool.shared.mail.EmailSender;
import jakarta.mail.MessagingException;
import jakarta.mail.internet.MimeMessage;
import java.io.UnsupportedEncodingException;
import java.nio.charset.StandardCharsets;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.mail.MailException;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.mail.javamail.MimeMessageHelper;

/** SMTP adapter ({@code myschool.mail.provider = smtp}): Mailpit locally ({@code spring.mail.*}). */
@Slf4j
@RequiredArgsConstructor
class SmtpEmailSender implements EmailSender {

    private final JavaMailSender mailSender;
    private final MailProperties properties;

    @Override
    public void send(EmailMessage message) {
        try {
            MimeMessage mime = mailSender.createMimeMessage();
            MimeMessageHelper helper = new MimeMessageHelper(mime, true, StandardCharsets.UTF_8.name());
            helper.setFrom(properties.from(), properties.fromName());
            helper.setTo(message.to());
            helper.setSubject(message.subject());
            helper.setText(message.textBody(), message.htmlBody());
            mime.setHeader("X-Tag", message.tag());
            mailSender.send(mime);
            log.info("mail_sent tag={} provider=smtp", message.tag());
        } catch (MailException | MessagingException | UnsupportedEncodingException e) {
            log.warn(
                    "mail_failed tag={} provider=smtp: {}",
                    message.tag(),
                    e.getClass().getSimpleName());
            throw new EmailDeliveryException("SMTP delivery failed", e);
        }
    }
}
