package de.pnnit.directwerk.modules.digital.service;

import de.pnnit.directwerk.modules.digital.api.MediaAssetLifecycleApi;
import de.pnnit.directwerk.modules.digital.api.RemoteAssetIngestApi;
import de.pnnit.directwerk.modules.digital.api.UploadApi;
import de.pnnit.directwerk.modules.digital.entity.MediaAsset;
import de.pnnit.directwerk.modules.digital.exception.StorageNotConfiguredException;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Service;

/**
 * Fallback when object storage is disabled — media upload, delete and remote ingest fail closed with 503.
 */
@Service
@ConditionalOnProperty(prefix = "directwerk.storage", name = "enabled", havingValue = "false", matchIfMissing = true)
public class UnsupportedStorageApi implements UploadApi, MediaAssetLifecycleApi, RemoteAssetIngestApi {

    @Override
    public UploadUrlResult createUploadUrl(CreateUploadUrlCommand command) {
        throw disabled();
    }

    @Override
    public ConfirmUploadResult confirmUpload(ConfirmUploadCommand command) {
        throw disabled();
    }

    @Override
    public MediaAsset delete(DeleteCommand command) {
        throw disabled();
    }

    @Override
    public IngestResult ingestFromUrl(IngestCommand command) {
        throw disabled();
    }

    @Override
    public IngestResult startIngestFromUrl(IngestCommand command) {
        throw disabled();
    }

    @Override
    public void discard(CleanupClaim cleanupClaim) {
        throw disabled();
    }

    private static StorageNotConfiguredException disabled() {
        return new StorageNotConfiguredException("Object storage is disabled — set directwerk.storage.enabled=true");
    }
}
