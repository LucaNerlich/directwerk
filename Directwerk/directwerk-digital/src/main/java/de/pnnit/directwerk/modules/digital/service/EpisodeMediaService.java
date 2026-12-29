package de.pnnit.directwerk.modules.digital.service;

import de.pnnit.directwerk.config.DirectwerkConfig;
import de.pnnit.directwerk.config.DirectwerkProperties;
import de.pnnit.directwerk.modules.core.util.TenantAssetKeys;
import de.pnnit.directwerk.modules.digital.storage.BunnyCdnPurgeClient;
import de.pnnit.directwerk.modules.digital.api.EpisodeLinkValidator;
import de.pnnit.directwerk.modules.digital.entity.AssetScope;
import de.pnnit.directwerk.modules.digital.entity.AssetStatus;
import de.pnnit.directwerk.modules.digital.entity.AssetType;
import de.pnnit.directwerk.modules.digital.entity.AssetVisibility;
import de.pnnit.directwerk.modules.digital.entity.MediaAsset;
import de.pnnit.directwerk.modules.digital.exception.MediaAssetNotFoundException;
import de.pnnit.directwerk.modules.digital.exception.StorageNotConfiguredException;
import de.pnnit.directwerk.modules.digital.storage.StorageConfigs;
import de.pnnit.directwerk.modules.digital.exception.UploadValidationException;
import de.pnnit.directwerk.modules.digital.job.MediaDeleteJobProducer;
import de.pnnit.directwerk.modules.digital.repository.MediaAssetRepository;
import de.pnnit.directwerk.modules.digital.storage.S3PublicUrlBuilder;
import de.pnnit.directwerk.multitenancy.TenantContext;
import java.net.URL;
import java.util.Optional;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicReference;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.transaction.support.TransactionTemplate;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.services.s3.model.CopyObjectRequest;
import software.amazon.awssdk.services.s3.model.DeleteObjectRequest;

@Service
@RequiredArgsConstructor
@Slf4j
public class EpisodeMediaService {

    private final MediaAssetRepository mediaAssetRepository;
    private final ObjectProvider<S3Client> s3ClientProvider;
    private final ObjectProvider<S3PublicUrlBuilder> publicUrlBuilderProvider;
    private final ObjectProvider<BunnyCdnPurgeClient> cdnPurgeClientProvider;
    private final PublicCdnUrlResolver publicCdnUrlResolver;
    private final DirectwerkConfig directwerkConfig;
    private final PlatformTransactionManager transactionManager;
    private final ObjectProvider<EpisodeLinkValidator> episodeLinkValidators;
    private final ObjectProvider<MediaDeleteJobProducer> mediaDeleteJobProducerProvider;

    @Transactional(readOnly = true)
    public MediaAsset requireReadyAudio(Long assetId) {
        MediaAsset asset = requireTenantAsset(assetId);
        validateReadyAudio(asset);
        return asset;
    }

    private void validateReadyAudio(MediaAsset asset) {
        if (asset.getStatus() != AssetStatus.READY) {
            throw new UploadValidationException("UPLOAD_VALIDATION_FAILED", "Audio asset must be READY");
        }
        if (asset.getAssetType() != AssetType.AUDIO) {
            throw new UploadValidationException("UPLOAD_VALIDATION_FAILED", "Asset must be AUDIO");
        }
    }

    @Transactional
    public void attachEpisode(Long assetId, Long episodeId) {
        if (episodeId == null) {
            throw new UploadValidationException("UPLOAD_VALIDATION_FAILED", "episodeId is required");
        }
        // Row lock: two concurrent attach calls must not both pass the one-episode guard.
        MediaAsset asset = requireTenantAssetForUpdate(assetId);
        EpisodeLinkValidator validator = episodeLinkValidators.getIfAvailable();
        if (validator == null || !validator.episodeExists(asset.getTenant().getId(), episodeId)) {
            throw new UploadValidationException("UPLOAD_VALIDATION_FAILED", "Unknown episode");
        }
        Long currentEpisodeId = asset.getEpisodeId();
        // A staged upload records episode_id before the attach; if that attach never happened the
        // old episode no longer points at the asset and re-linking is safe (#1012 review).
        if (currentEpisodeId != null
                && !currentEpisodeId.equals(episodeId)
                && validator.episodeReferencesAudioAsset(
                        asset.getTenant().getId(), currentEpisodeId, assetId)) {
            // One asset belongs to one episode: access checks resolve entitlement through this
            // back-reference, so sharing it would hand the other episode's policy to the asset.
            throw new UploadValidationException(
                    "UPLOAD_VALIDATION_FAILED",
                    "Audio asset is already attached to episode " + currentEpisodeId);
        }
        // The previous asset of this episode keeps a stale back-reference otherwise, which blocks
        // its deletion forever (#1029).
        mediaAssetRepository.clearOtherEpisodeLinks(asset.getTenant().getId(), episodeId, assetId);
        asset.setEpisodeId(episodeId);
        mediaAssetRepository.save(asset);
    }

    private void enqueueStalePublicDelete(Long assetId, String publicKey) {
        S3PublicUrlBuilder urlBuilder = publicUrlBuilderProvider.getIfAvailable();
        enqueueStaleDelete(
                assetId,
                publicKey,
                urlBuilder == null ? null : urlBuilder.cdnUrl(publicKey).toString()
        );
    }

    private void enqueueStaleDelete(Long assetId, String s3Key, String cdnUrl) {
        MediaDeleteJobProducer producer = mediaDeleteJobProducerProvider.getIfAvailable();
        if (producer == null) {
            log.error("No media delete producer available; stale object {} for asset {} remains", s3Key, assetId);
            return;
        }
        try {
            producer.enqueueStaleS3Delete(assetId, s3Key, cdnUrl);
        } catch (RuntimeException enqueueFailure) {
            log.error("Could not enqueue cleanup of stale object {} for asset {}", s3Key, assetId, enqueueFailure);
        }
    }

    public MediaAsset promoteToPublic(Long assetId) {
        AtomicReference<String> previousPrivateKey = new AtomicReference<>();
        AtomicReference<String> copiedKey = new AtomicReference<>();
        AtomicBoolean cleanupRegistered = new AtomicBoolean();
        AtomicBoolean cleanedUp = new AtomicBoolean();
        MediaAsset updated;
        try {
            updated = new TransactionTemplate(transactionManager).execute(status -> {
                MediaAsset managed = requireTenantAssetForUpdate(assetId);
                validateReadyAudio(managed);
                if (managed.getVisibility() == AssetVisibility.PUBLIC) {
                    return managed;
                }
                String publicKey = publicKeyFor(managed);
                String previousKey = managed.getS3Key();
                previousPrivateKey.set(previousKey);
                if (directwerkConfig.isStorageEnabled()) {
                    S3Client s3Client = s3ClientProvider.getIfAvailable();
                    if (s3Client == null) {
                        throw new StorageNotConfiguredException("Object storage client is not available");
                    }
                    if (!publicKey.equals(previousKey)) {
                        DirectwerkProperties.Storage storage = StorageConfigs.requireEnabled(directwerkConfig);
                        s3Client.copyObject(CopyObjectRequest.builder()
                                .sourceBucket(storage.bucket())
                                .sourceKey(previousKey)
                                .destinationBucket(storage.bucket())
                                .destinationKey(publicKey)
                                .build());
                        copiedKey.set(publicKey);
                        cleanupRegistered.set(registerRollbackCleanup(assetId, publicKey, cleanedUp));
                    }
                }
                managed.setS3Key(publicKey);
                managed.setVisibility(AssetVisibility.PUBLIC);
                managed.setScope(AssetScope.TENANT_PUBLIC);
                return mediaAssetRepository.save(managed);
            });
        } catch (RuntimeException promoteFailure) {
            // The metadata transition failed after our copy succeeded: without
            // cleanup the copied object would sit untracked under the public
            // prefix while the DB still says PRIVATE. Best-effort removal.
            if (copiedKey.get() != null && !cleanupRegistered.get()
                    && cleanedUp.compareAndSet(false, true)) {
                deleteCopiedObjectIfUnreferenced(assetId, copiedKey.get());
            }
            throw promoteFailure;
        }

        // Issue #305 / #1385: the asset no longer references the private object — without this
        // the whole audio payload is duplicated under {tenant}/private/ with no reader, doubling
        // storage per published free episode. Delete it through the durable queue: the enqueue
        // joins the caller's transaction and disappears on rollback, while an inline delete is
        // irreversible even though an ambient caller transaction has not committed yet.
        if (directwerkConfig.isStorageEnabled() && previousPrivateKey.get() != null) {
            enqueueStaleDelete(assetId, previousPrivateKey.get(), null);
        }

        return updated;
    }

    public MediaAsset demoteToPrivate(Long assetId) {
        AtomicReference<String> previousPublicKey = new AtomicReference<>();
        AtomicReference<String> copiedKey = new AtomicReference<>();
        AtomicBoolean cleanupRegistered = new AtomicBoolean();
        AtomicBoolean cleanedUp = new AtomicBoolean();
        MediaAsset updated;
        try {
            // Copy and metadata transition are serialized on the asset row so a rolled-back
            // cleanup can never race a concurrent operation writing the same deterministic key.
            updated = new TransactionTemplate(transactionManager).execute(status -> {
                MediaAsset managed = requireTenantAssetForUpdate(assetId);
                if (managed.getVisibility() == AssetVisibility.PRIVATE) {
                    return managed;
                }
                String publicKey = managed.getS3Key();
                String privateKey = privateKeyFor(managed);
                previousPublicKey.set(publicKey);
                if (directwerkConfig.isStorageEnabled() && !privateKey.equals(publicKey)) {
                    S3Client s3Client = s3ClientProvider.getIfAvailable();
                    if (s3Client == null) {
                        throw new StorageNotConfiguredException("Object storage client is not available");
                    }
                    DirectwerkProperties.Storage storage = StorageConfigs.requireEnabled(directwerkConfig);
                    s3Client.copyObject(CopyObjectRequest.builder()
                            .sourceBucket(storage.bucket())
                            .sourceKey(publicKey)
                            .destinationBucket(storage.bucket())
                            .destinationKey(privateKey)
                            .build());
                    copiedKey.set(privateKey);
                    cleanupRegistered.set(registerRollbackCleanup(assetId, privateKey, cleanedUp));
                }
                managed.setS3Key(privateKey);
                managed.setVisibility(AssetVisibility.PRIVATE);
                managed.setScope(AssetScope.CONTENT);
                return mediaAssetRepository.save(managed);
            });
        } catch (RuntimeException demoteFailure) {
            if (copiedKey.get() != null && !cleanupRegistered.get()
                    && cleanedUp.compareAndSet(false, true)) {
                deleteCopiedObjectIfUnreferenced(assetId, copiedKey.get());
            }
            throw demoteFailure;
        }

        String publicKey = previousPublicKey.get();
        if (copiedKey.get() != null) {
            // #1385: the public object is deleted by the queue after the transaction commits.
            // Inline deletion here would survive a rollback (the row reverts to the public key
            // whose object is already gone, leaving the audio permanently 404).
            enqueueStalePublicDelete(assetId, publicKey);
        }

        // The public pull zone caches {tenant}/public/** at the CDN edge; deleting the origin object
        // alone leaves the previously-public audio reachable until cache TTL expiry. Purge the old
        // public URL so un-publishing/paywalling revokes public access immediately.
        BunnyCdnPurgeClient cdnPurgeClient = cdnPurgeClientProvider.getIfAvailable();
        S3PublicUrlBuilder publicUrlBuilder = publicUrlBuilderProvider.getIfAvailable();
        if (publicKey != null && cdnPurgeClient != null && publicUrlBuilder != null) {
            try {
                cdnPurgeClient.purgeUrl(publicUrlBuilder.cdnUrl(publicKey));
            } catch (RuntimeException ex) {
                log.warn("Failed to purge public CDN cache for asset {} after demoting to private", assetId, ex);
            }
        }

        return updated;
    }

    @Transactional(readOnly = true)
    public Optional<URL> publicCdnUrl(MediaAsset asset) {
        return publicCdnUrlResolver.resolve(asset);
    }

    /**
     * Same URL resolution for an asset the caller already loaded through an entity graph
     * ({@code publicCdnUrl} re-selects it by id, one SELECT per row on list surfaces).
     */
    public Optional<URL> publicCdnUrlLoaded(MediaAsset asset) {
        return publicCdnUrlResolver.resolveLoaded(asset);
    }

    private boolean registerRollbackCleanup(Long assetId, String s3Key, AtomicBoolean cleanedUp) {
        if (!TransactionSynchronizationManager.isSynchronizationActive()) {
            return false;
        }
        TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
            @Override
            public void afterCompletion(int status) {
                if (status == TransactionSynchronization.STATUS_ROLLED_BACK
                        && cleanedUp.compareAndSet(false, true)) {
                    deleteCopiedObjectIfUnreferenced(assetId, s3Key);
                }
            }
        });
        return true;
    }

    private void deleteCopiedObjectIfUnreferenced(Long assetId, String s3Key) {
        try {
            if (!directwerkConfig.isStorageEnabled()) {
                return;
            }
            // Fresh transaction + row lock: serialize with any concurrent copy/metadata transition
            // so a just-committed row still pointing at s3Key is never left dangling.
            TransactionTemplate cleanupTransaction = new TransactionTemplate(transactionManager);
            cleanupTransaction.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
            cleanupTransaction.executeWithoutResult(status -> {
                MediaAsset current = mediaAssetRepository.findByIdForUpdate(assetId).orElse(null);
                if (current != null && s3Key.equals(current.getS3Key())) {
                    return;
                }
                deleteCopiedObject(s3Key);
            });
        } catch (Exception cleanupEx) {
            // Never mask the original failure.
        }
    }

    private void deleteCopiedObject(String s3Key) {
        try {
            if (!directwerkConfig.isStorageEnabled()) {
                return;
            }
            S3Client s3Client = s3ClientProvider.getIfAvailable();
            if (s3Client == null) {
                return;
            }
            DirectwerkProperties.Storage storage = StorageConfigs.requireEnabled(directwerkConfig);
            s3Client.deleteObject(DeleteObjectRequest.builder()
                    .bucket(storage.bucket())
                    .key(s3Key)
                    .build());
        } catch (Exception cleanupEx) {
            // Never mask the original failure.
        }
    }

    private MediaAsset requireTenantAssetForUpdate(Long assetId) {
        Long tenantId = TenantContext.requireTenantId();
        MediaAsset asset = mediaAssetRepository.findByIdForUpdate(assetId)
                .orElseThrow(() -> new MediaAssetNotFoundException(assetId));
        if (!tenantId.equals(asset.getTenant().getId())) {
            throw new MediaAssetNotFoundException(assetId);
        }
        return asset;
    }

    private MediaAsset requireTenantAsset(Long assetId) {
        Long tenantId = TenantContext.requireTenantId();
        MediaAsset asset = mediaAssetRepository.findById(assetId)
                .orElseThrow(() -> new MediaAssetNotFoundException(assetId));
        if (!tenantId.equals(asset.getTenant().getId())) {
            throw new MediaAssetNotFoundException(assetId);
        }
        return asset;
    }

    private String publicKeyFor(MediaAsset asset) {
        String tenantSlug = asset.getTenant().getSlug();
        String key = TenantAssetKeys.requireTenantPrefix(tenantSlug, asset.getS3Key());
        String privatePrefix = tenantSlug + "/private/";
        String publicPrefix = tenantSlug + "/public/";
        if (key.startsWith(publicPrefix)) {
            return key;
        }
        if (!key.startsWith(privatePrefix)) {
            throw new UploadValidationException(
                    "UPLOAD_VALIDATION_FAILED",
                    "Private audio asset must live under the tenant private prefix"
            );
        }
        return publicPrefix + key.substring(privatePrefix.length());
    }

    private String privateKeyFor(MediaAsset asset) {
        String tenantSlug = asset.getTenant().getSlug();
        String key = TenantAssetKeys.requireTenantPrefix(tenantSlug, asset.getS3Key());
        String privatePrefix = tenantSlug + "/private/";
        String publicPrefix = tenantSlug + "/public/";
        if (key.startsWith(privatePrefix)) {
            return key;
        }
        if (!key.startsWith(publicPrefix)) {
            throw new UploadValidationException(
                    "UPLOAD_VALIDATION_FAILED",
                    "Public audio asset must live under the tenant public prefix"
            );
        }
        return privatePrefix + key.substring(publicPrefix.length());
    }


}
