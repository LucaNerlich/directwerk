package de.pnnit.directwerk.modules.subscription.exception;

import de.pnnit.directwerk.modules.core.exception.CodedStatusException;

/** Structured access-code failure with an HTTP status and API error code. */
public class AccessCodeException extends CodedStatusException {

    public AccessCodeException(int status, String code, String message) {
        super(status, code, message);
    }

    public static AccessCodeException badRequest(String code, String message) {
        return new AccessCodeException(400, code, message);
    }

    public static AccessCodeException forbidden(String code, String message) {
        return new AccessCodeException(403, code, message);
    }

    public static AccessCodeException notFound(String code, String message) {
        return new AccessCodeException(404, code, message);
    }

    public static AccessCodeException conflict(String code, String message) {
        return new AccessCodeException(409, code, message);
    }
}
