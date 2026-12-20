package com.myschool.student.internal.web;

import com.myschool.shared.web.ApiProblemException;
import org.springframework.http.HttpStatus;

/**
 * F-102 checkpoint A: the contract, schema and domain exist; the endpoints are implemented in checkpoint B.
 * Until then each operation passes its role gate ({@code @PreAuthorize} = {@code x-roles}) and answers
 * {@code 501}. Delete this class with the last stub.
 */
final class NotImplementedYet {

    static final String CODE = "server.notImplemented";

    private NotImplementedYet() {}

    static ApiProblemException problem() {
        return new ApiProblemException(HttpStatus.NOT_IMPLEMENTED, CODE, "F-102 endpoint not implemented yet");
    }
}
