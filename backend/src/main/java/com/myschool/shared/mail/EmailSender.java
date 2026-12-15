package com.myschool.shared.mail;

/**
 * Port for transactional email (F-004 Decision 1, design 7). Adapters: {@code smtp} (Mailpit locally,
 * tests) and {@code brevo} (transactional API), selected by {@code myschool.mail.provider}. Sender
 * address and name come from {@code myschool.mail.from} / {@code from-name}, the same values Keycloak
 * uses (AC-16).
 */
public interface EmailSender {

    /**
     * Hands {@code message} to the provider (not proof of delivery to the inbox).
     *
     * @throws EmailDeliveryException when the provider rejected or could not be reached
     */
    void send(EmailMessage message);
}
