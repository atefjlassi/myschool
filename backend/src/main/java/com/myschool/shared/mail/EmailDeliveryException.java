package com.myschool.shared.mail;

/** The provider did not accept the email. Never carries the recipient address. */
public class EmailDeliveryException extends RuntimeException {

    public EmailDeliveryException(String technicalMessage, Throwable cause) {
        super(technicalMessage, cause);
    }

    public EmailDeliveryException(String technicalMessage) {
        super(technicalMessage);
    }
}
