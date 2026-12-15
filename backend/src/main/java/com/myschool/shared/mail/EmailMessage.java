package com.myschool.shared.mail;

/**
 * A rendered transactional email. {@code to} is personal data: {@link #toString()} omits it (and the
 * bodies, which may contain a secret link).
 *
 * @param tag provider tag / log label, e.g. {@code invitation}
 */
public record EmailMessage(String to, String subject, String htmlBody, String textBody, String tag) {

    public EmailMessage {
        if (to == null || to.isBlank() || subject == null || htmlBody == null || textBody == null || tag == null) {
            throw new IllegalArgumentException("Incomplete email message");
        }
    }

    @Override
    public String toString() {
        return "EmailMessage[tag=" + tag + "]";
    }
}
