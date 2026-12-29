package de.pnnit.directwerk.modules.podcast.service;

import de.pnnit.directwerk.modules.core.FeatureModuleKeys;
import de.pnnit.directwerk.modules.core.RequiresModule;
import de.pnnit.directwerk.modules.digital.api.EpisodeLinkValidator;
import de.pnnit.directwerk.modules.podcast.repository.EpisodeRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Validates upload {@code episodeId} links against tenant-scoped episodes so
 * callers cannot attach assets to missing or foreign-tenant episodes.
 */
@Service
@RequiredArgsConstructor
@RequiresModule(FeatureModuleKeys.PODCAST)
@Transactional(readOnly = true)
public class EpisodeLinkValidatorImpl implements EpisodeLinkValidator {

    private final EpisodeRepository episodeRepository;

    /** Whether the recorded owner still points at the asset (re-link is safe when it does not). */
    @Override
    public boolean episodeReferencesAudioAsset(Long tenantId, Long episodeId, Long audioAssetId) {
        if (tenantId == null || episodeId == null || audioAssetId == null) {
            return false;
        }
        return episodeRepository.existsByTenantIdAndIdAndAudioAssetId(tenantId, episodeId, audioAssetId);
    }

    @Override
    public boolean episodeExists(Long tenantId, Long episodeId) {
        if (tenantId == null || episodeId == null) {
            return false;
        }
        return episodeRepository.findByIdAndTenantId(episodeId, tenantId).isPresent();
    }
}
