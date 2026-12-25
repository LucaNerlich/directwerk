package de.pnnit.directwerk.job;

/**
 * Background series purge payload.
 *
 * @param requestedByUserId the requester whose identity the job is authorized as
 */
public record SeriesPurgeJobPayload(
        Long seriesId,
        String confirmSlug,
        Long requestedByUserId
) {
}
