package com.myschool.testsupport;

import com.myschool.shared.mail.EmailDeliveryException;
import com.myschool.shared.mail.EmailMessage;
import com.myschool.shared.mail.EmailSender;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;

/** Test double of the email port (registered {@code @Primary} by {@link TenantTestConfiguration}). */
public class RecordingEmailSender implements EmailSender {

    private final List<EmailMessage> messages = new CopyOnWriteArrayList<>();
    private volatile boolean failing;

    @Override
    public void send(EmailMessage message) {
        if (failing) {
            throw new EmailDeliveryException("simulated provider failure");
        }
        messages.add(message);
    }

    public List<EmailMessage> messages() {
        return List.copyOf(messages);
    }

    public EmailMessage last() {
        return messages.getLast();
    }

    /** Every following send fails until {@link #reset()}. */
    public void failAll() {
        failing = true;
    }

    public void reset() {
        messages.clear();
        failing = false;
    }
}
