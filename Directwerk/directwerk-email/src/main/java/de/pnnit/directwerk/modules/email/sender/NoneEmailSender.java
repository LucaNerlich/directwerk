package de.pnnit.directwerk.modules.email.sender;

import lombok.extern.slf4j.Slf4j;

/**
 * Fail-closed transport when no provider is selected or the selected provider is not implemented.
 */
@Slf4j
public class NoneEmailSender implements EmailSender {

    @Override
    public String providerId() {
        return "none";
    }

    @Override
    public boolean isReady() {
        return false;
    }

    @Override
    public void send(OutboundEmail email) {
        log.debug("Email provider is none; skipping template={}", email == null ? null : email.template());
    }
}
