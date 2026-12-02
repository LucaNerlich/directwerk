package de.pnnit.directwerk.modules.digital.api;

import de.pnnit.directwerk.modules.digital.entity.MediaAsset;
import java.net.URL;
import java.util.Optional;

public interface EpisodeMediaApi {

    MediaAsset requireReadyAudio(Long assetId);

    void attachEpisode(Long assetId, Long episodeId);

    MediaAsset promoteToPublic(Long assetId);

    MediaAsset demoteToPrivate(Long assetId);

    Optional<URL> publicCdnUrl(MediaAsset asset);

    /**
     * Same URL resolution for an asset the caller already loaded through an entity graph
     * ({@code publicCdnUrl} re-selects it by id, one SELECT per row on list surfaces).
     */
    Optional<URL> publicCdnUrlLoaded(MediaAsset asset);
}
