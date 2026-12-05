package de.pnnit.directwerk.modules.podcast.access;

import de.pnnit.directwerk.modules.podcast.entity.Episode;
import de.pnnit.directwerk.modules.podcast.entity.EpisodeStatus;
import de.pnnit.directwerk.modules.podcast.entity.SeriesStatus;

/** One predicate for "this episode is publicly published", shared by public queries and gates. */
public final class PublicEpisodeVisibility {

    private PublicEpisodeVisibility() {
    }

    public static boolean isPubliclyPublished(Episode episode) {
        return episode.getStatus() == EpisodeStatus.PUBLISHED
                && episode.getSeries() != null
                && episode.getSeries().getStatus() == SeriesStatus.PUBLISHED;
    }
}
