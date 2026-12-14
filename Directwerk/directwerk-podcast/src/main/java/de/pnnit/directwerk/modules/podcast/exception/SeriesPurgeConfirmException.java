package de.pnnit.directwerk.modules.podcast.exception;

import de.pnnit.directwerk.modules.core.exception.CodedStatusException;

/** Purge refused because {@code confirmSlug} did not match the series slug. */
public class SeriesPurgeConfirmException extends CodedStatusException {

    public SeriesPurgeConfirmException() {
        super(400, "SERIES_PURGE_CONFIRM_MISMATCH", "confirmSlug must match the series slug");
    }
}
