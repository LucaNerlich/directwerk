package de.pnnit.directwerk.api.dto;

import java.time.Instant;
import java.util.List;

/**
 * Landing-page snapshot for the studio dashboard.
 *
 * <p>Counts are exact database aggregates; the queues carry a small bounded sample of the
 * items that need attention. Keeping them in one response replaces the per-type list walks
 * the dashboard used to perform.
 */
public record StudioOverviewView(
        Counts articles,
        Counts episodes,
        Counts series,
        boolean hasPublishedContent,
        List<Summary> articleQueue,
        List<Summary> episodeQueue,
        List<Summary> seriesQueue
) {

    public record Counts(long total, long draft, long scheduled, long published) {
    }

    public record Summary(
            Long id,
            String title,
            String status,
            String accessPolicy,
            Instant publishedAt
    ) {
    }
}
