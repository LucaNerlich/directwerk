package de.pnnit.directwerk.modules.digital.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import de.pnnit.directwerk.config.DirectwerkConfig;
import de.pnnit.directwerk.config.DirectwerkProperties;
import de.pnnit.directwerk.modules.core.entity.Tenant;
import de.pnnit.directwerk.modules.core.repository.TenantRepository;
import de.pnnit.directwerk.modules.core.service.MembershipPermissionService;
import de.pnnit.directwerk.modules.digital.api.RemoteAssetIngestApi;
import de.pnnit.directwerk.modules.digital.entity.AssetStatus;
import de.pnnit.directwerk.modules.digital.entity.AssetType;
import de.pnnit.directwerk.modules.digital.entity.AssetVisibility;
import de.pnnit.directwerk.modules.digital.entity.MediaAsset;
import de.pnnit.directwerk.modules.digital.exception.UploadValidationException;
import de.pnnit.directwerk.modules.digital.job.RemoteAssetIngestJobProducer;
import de.pnnit.directwerk.modules.digital.net.JdkRemoteContentClient;
import de.pnnit.directwerk.modules.digital.repository.MediaAssetRepository;
import de.pnnit.directwerk.multitenancy.TenantContext;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionStatus;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import software.amazon.awssdk.core.sync.RequestBody;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.services.s3.model.AbortMultipartUploadRequest;
import software.amazon.awssdk.services.s3.model.CompleteMultipartUploadRequest;
import software.amazon.awssdk.services.s3.model.CreateMultipartUploadRequest;
import software.amazon.awssdk.services.s3.model.CreateMultipartUploadResponse;
import software.amazon.awssdk.services.s3.model.PutObjectRequest;
import software.amazon.awssdk.services.s3.model.UploadPartRequest;

@ExtendWith(MockitoExtension.class)
class RemoteAssetIngestServiceTest {

    @Mock
    private S3Client s3Client;
    @Mock
    private JdkRemoteContentClient remoteContentClient;
    @Mock
    private MediaAssetRepository mediaAssetRepository;
    @Mock
    private TenantRepository tenantRepository;
    @Mock
    private DirectwerkConfig directwerkConfig;
    @Mock
    private PlatformTransactionManager transactionManager;
    @Mock
    private RemoteAssetIngestJobProducer remoteAssetIngestJobProducer;
    @Mock
    private MembershipPermissionService permissionService;

    @Mock
    private ObjectProvider<de.pnnit.directwerk.modules.digital.job.MediaDeleteJobProducer> mediaDeleteJobProducerProvider;

    @Mock
    private de.pnnit.directwerk.modules.digital.job.MediaDeleteJobProducer mediaDeleteJobProducer;

    private RemoteAssetIngestService service;
    private TransactionStatus transactionStatus;
    private final java.util.concurrent.atomic.AtomicReference<MediaAsset> persistedAsset =
            new java.util.concurrent.atomic.AtomicReference<>();

    @BeforeEach
    void setUp() {
        TenantContext.setTenantId(10L);
        transactionStatus = org.mockito.Mockito.mock(TransactionStatus.class);
        lenient().when(transactionManager.getTransaction(any())).thenReturn(transactionStatus);
        service = new RemoteAssetIngestService(
                s3Client,
                remoteContentClient,
                mediaAssetRepository,
                tenantRepository,
                directwerkConfig,
                transactionManager,
                remoteAssetIngestJobProducer,
                permissionService,
                mediaDeleteJobProducerProvider
        );
    }

    @AfterEach
    void tearDown() {
        TenantContext.clear();
    }

    @Test
    void streamsKnownLengthBodyToS3WithoutBufferingWholeFile() throws Exception {
        Tenant tenant = new Tenant();
        tenant.setId(10L);
        tenant.setSlug("alpha");
        when(tenantRepository.requireById(10L)).thenReturn(tenant);
        when(directwerkConfig.isStorageEnabled()).thenReturn(true);
        when(directwerkConfig.storage()).thenReturn(storage());

        byte[] body = "id3-fake-mp3".getBytes(StandardCharsets.UTF_8);
        when(remoteContentClient.get(any(URI.class), any(Duration.class))).thenReturn(
                new JdkRemoteContentClient.RemoteResponse(
                        URI.create("https://1.1.1.1/ep.mp3"),
                        200,
                        "audio/mpeg",
                        (long) body.length,
                        new ByteArrayInputStream(body)
                )
        );
        stubSavedAsset();
        doAnswer(invocation -> {
            RequestBody requestBody = invocation.getArgument(1);
            try (InputStream uploaded = requestBody.contentStreamProvider().newStream()) {
                uploaded.transferTo(OutputStream.nullOutputStream());
            }
            return null;
        }).when(s3Client).putObject(any(PutObjectRequest.class), any(RequestBody.class));

        MediaAsset ingested = service.ingestFromUrl(new RemoteAssetIngestApi.IngestCommand(
                "https://1.1.1.1/ep.mp3",
                AssetType.AUDIO,
                AssetVisibility.PRIVATE,
                null
        )).asset();

        assertThat(ingested.getStatus()).isEqualTo(AssetStatus.READY);
        assertThat(ingested.getS3Key()).startsWith("alpha/private/audio/asset-42_");
        assertThat(ingested.getS3Key()).endsWith("_ep.mp3");
        assertThat(ingested.getOriginalFilename()).isEqualTo("ep.mp3");
        assertThat(ingested.getSizeBytes()).isEqualTo(body.length);
        ArgumentCaptor<PutObjectRequest> put = ArgumentCaptor.forClass(PutObjectRequest.class);
        verify(s3Client).putObject(put.capture(), any(RequestBody.class));
        assertThat(put.getValue().contentLength()).isEqualTo((long) body.length);
        assertThat(put.getValue().contentType()).isEqualTo("audio/mpeg");
    }

    @Test
    void replacesGenericBinExtensionWithExtensionForResolvedMime() throws Exception {
        Tenant tenant = new Tenant();
        tenant.setId(10L);
        tenant.setSlug("alpha");
        when(tenantRepository.requireById(10L)).thenReturn(tenant);
        when(directwerkConfig.isStorageEnabled()).thenReturn(true);
        when(directwerkConfig.storage()).thenReturn(storage());

        byte[] body = "id3-fake-mp3".getBytes(StandardCharsets.UTF_8);
        when(remoteContentClient.get(any(URI.class), any(Duration.class))).thenReturn(
                new JdkRemoteContentClient.RemoteResponse(
                        URI.create("https://1.1.1.1/download"),
                        200,
                        "audio/mpeg",
                        (long) body.length,
                        new ByteArrayInputStream(body)
                )
        );
        stubSavedAsset();
        doAnswer(invocation -> null).when(s3Client)
                .putObject(any(PutObjectRequest.class), any(RequestBody.class));

        MediaAsset ingested = service.ingestFromUrl(new RemoteAssetIngestApi.IngestCommand(
                "https://1.1.1.1/download",
                AssetType.AUDIO,
                AssetVisibility.PRIVATE,
                "download"
        )).asset();

        assertThat(ingested.getOriginalFilename()).isEqualTo("download.mp3");
        assertThat(ingested.getMimeType()).isEqualTo("audio/mpeg");
        assertThat(ingested.getS3Key()).matches("alpha/private/audio/asset-\\d+_download\\.mp3$");
    }

    @Test
    void startIngestFromUrlAssignsUsableFinalKeyForExtensionlessHint() {
        Tenant tenant = new Tenant();
        tenant.setId(10L);
        tenant.setSlug("alpha");
        when(tenantRepository.requireById(10L)).thenReturn(tenant);
        when(directwerkConfig.isStorageEnabled()).thenReturn(true);
        when(directwerkConfig.storage()).thenReturn(storage());
        stubSavedAsset();

        MediaAsset pending = service.startIngestFromUrl(new RemoteAssetIngestApi.IngestCommand(
                "https://1.1.1.1/download",
                AssetType.AUDIO,
                AssetVisibility.PRIVATE,
                "download"
        )).asset();

        assertThat(pending.getOriginalFilename()).isEqualTo("download.mp3");
        assertThat(pending.getS3Key()).matches("alpha/private/audio/asset-\\d+_download\\.mp3$");
        verifyNoInteractions(remoteContentClient);
    }

    @Test
    void streamsLargeKnownLengthBodyViaMultipart() throws Exception {
        Tenant tenant = new Tenant();
        tenant.setId(10L);
        tenant.setSlug("alpha");
        when(tenantRepository.requireById(10L)).thenReturn(tenant);
        when(directwerkConfig.isStorageEnabled()).thenReturn(true);
        when(directwerkConfig.storage()).thenReturn(storage());

        byte[] body = new byte[(8 * 1024 * 1024) + 1];
        when(remoteContentClient.get(any(URI.class), any(Duration.class))).thenReturn(
                new JdkRemoteContentClient.RemoteResponse(
                        URI.create("https://1.1.1.1/large-ep.mp3"),
                        200,
                        "audio/mpeg",
                        (long) body.length,
                        new ByteArrayInputStream(body)
                )
        );
        stubSavedAsset();
        when(s3Client.createMultipartUpload(any(CreateMultipartUploadRequest.class))).thenReturn(
                CreateMultipartUploadResponse.builder().uploadId("upload-1").build()
        );
        when(s3Client.uploadPart(any(UploadPartRequest.class), any(RequestBody.class))).thenAnswer(invocation -> {
            RequestBody requestBody = invocation.getArgument(1);
            try (InputStream uploaded = requestBody.contentStreamProvider().newStream()) {
                uploaded.transferTo(OutputStream.nullOutputStream());
            }
            return software.amazon.awssdk.services.s3.model.UploadPartResponse.builder().eTag("etag").build();
        });

        MediaAsset ingested = service.ingestFromUrl(new RemoteAssetIngestApi.IngestCommand(
                "https://1.1.1.1/large-ep.mp3",
                AssetType.AUDIO,
                AssetVisibility.PRIVATE,
                "episode.mp3"
        )).asset();

        assertThat(ingested.getStatus()).isEqualTo(AssetStatus.READY);
        assertThat(ingested.getSizeBytes()).isEqualTo(body.length);
        assertThat(ingested.getOriginalFilename()).isEqualTo("episode.mp3");
        assertThat(ingested.getS3Key()).endsWith("_episode.mp3");
        verify(s3Client).createMultipartUpload(any(CreateMultipartUploadRequest.class));
        verify(s3Client, org.mockito.Mockito.atLeastOnce()).uploadPart(any(UploadPartRequest.class), any(RequestBody.class));
        verify(s3Client).completeMultipartUpload(any(CompleteMultipartUploadRequest.class));
        verify(s3Client, org.mockito.Mockito.never()).putObject(any(PutObjectRequest.class), any(RequestBody.class));
    }

    @Test
    void startIngestFromUrlPreparesAssetAndEnqueuesJob() {
        Tenant tenant = new Tenant();
        tenant.setId(10L);
        tenant.setSlug("alpha");
        when(tenantRepository.requireById(10L)).thenReturn(tenant);
        when(directwerkConfig.isStorageEnabled()).thenReturn(true);
        when(directwerkConfig.storage()).thenReturn(storage());
        stubSavedAsset();

        MediaAsset pending = service.startIngestFromUrl(new RemoteAssetIngestApi.IngestCommand(
                "https://1.1.1.1/ep.mp3",
                AssetType.AUDIO,
                AssetVisibility.PRIVATE,
                "episode.mp3"
        )).asset();

        assertThat(pending.getId()).isEqualTo(42L);
        assertThat(pending.getStatus()).isEqualTo(AssetStatus.PENDING);
        verify(remoteAssetIngestJobProducer).validateQueueAvailability();
        verify(remoteAssetIngestJobProducer).enqueue(
                42L,
                "https://1.1.1.1/ep.mp3",
                "episode.mp3"
        );
        verifyNoInteractions(remoteContentClient);
    }

    @Test
    void reusesReadyAssetWithSameImportSourceUrl() {
        when(directwerkConfig.isStorageEnabled()).thenReturn(true);
        when(directwerkConfig.storage()).thenReturn(storage());
        Tenant tenant = new Tenant();
        tenant.setId(10L);
        tenant.setSlug("alpha");
        MediaAsset existing = new MediaAsset();
        existing.setId(99L);
        existing.setTenant(tenant);
        existing.setStatus(AssetStatus.READY);
        existing.setOriginalFilename("cover.jpg");
        when(mediaAssetRepository.findFirstByTenant_IdAndImportSourceUrlAndAssetTypeAndStatusInOrderByIdDesc(
                eq(10L),
                eq("https://1.1.1.1/cover.jpg"),
                eq(AssetType.IMAGE),
                eq(List.of(AssetStatus.READY))
        )).thenReturn(Optional.of(existing));

        MediaAsset reused = service.ingestFromUrl(new RemoteAssetIngestApi.IngestCommand(
                "https://1.1.1.1/cover.jpg",
                AssetType.IMAGE,
                AssetVisibility.PUBLIC,
                "cover.jpg"
        )).asset();

        assertThat(reused.getId()).isEqualTo(99L);
        verifyNoInteractions(remoteContentClient, tenantRepository);
        verify(mediaAssetRepository, never()).saveAndFlush(any(MediaAsset.class));
    }

    @Test
    void startIngestFromUrlReusesPendingAssetWithoutEnqueue() {
        when(directwerkConfig.isStorageEnabled()).thenReturn(true);
        when(directwerkConfig.storage()).thenReturn(storage());
        Tenant tenant = new Tenant();
        tenant.setId(10L);
        tenant.setSlug("alpha");
        MediaAsset existing = new MediaAsset();
        existing.setId(99L);
        existing.setTenant(tenant);
        existing.setStatus(AssetStatus.PENDING);
        when(mediaAssetRepository.findFirstByTenant_IdAndImportSourceUrlAndAssetTypeAndStatusInOrderByIdDesc(
                eq(10L),
                eq("https://1.1.1.1/cover.jpg"),
                eq(AssetType.IMAGE),
                eq(List.of(AssetStatus.READY, AssetStatus.PENDING))
        )).thenReturn(Optional.of(existing));

        MediaAsset reused = service.startIngestFromUrl(new RemoteAssetIngestApi.IngestCommand(
                "https://1.1.1.1/cover.jpg",
                AssetType.IMAGE,
                AssetVisibility.PUBLIC,
                "cover.jpg"
        )).asset();

        assertThat(reused.getId()).isEqualTo(99L);
        verifyNoInteractions(remoteAssetIngestJobProducer, remoteContentClient, tenantRepository);
    }

    @Test
    void rejectsUnavailableQueueBeforeCreatingAsset() {
        when(directwerkConfig.isStorageEnabled()).thenReturn(true);
        when(directwerkConfig.storage()).thenReturn(storage());
        when(mediaAssetRepository.findFirstByTenant_IdAndImportSourceUrlAndAssetTypeAndStatusInOrderByIdDesc(
                any(),
                any(),
                any(),
                any()
        )).thenReturn(Optional.empty());
        doThrow(new UploadValidationException("REMOTE_ASSET_FAILED", "job queue unavailable"))
                .when(remoteAssetIngestJobProducer).validateQueueAvailability();

        assertThatThrownBy(() -> service.startIngestFromUrl(new RemoteAssetIngestApi.IngestCommand(
                "https://1.1.1.1/ep.mp3",
                AssetType.AUDIO,
                AssetVisibility.PRIVATE,
                "episode.mp3"
        )))
                .isInstanceOf(UploadValidationException.class)
                .hasMessageContaining("job queue");

        verify(transactionManager, never()).getTransaction(any());
        verify(mediaAssetRepository).findFirstByTenant_IdAndImportSourceUrlAndAssetTypeAndStatusInOrderByIdDesc(
                any(),
                any(),
                any(),
                any()
        );
        verify(mediaAssetRepository, never()).saveAndFlush(any(MediaAsset.class));
        verifyNoInteractions(tenantRepository, remoteContentClient);
    }

    @Test
    void rollsBackPendingAssetWhenEnqueueFails() {
        Tenant tenant = new Tenant();
        tenant.setId(10L);
        tenant.setSlug("alpha");
        when(tenantRepository.requireById(10L)).thenReturn(tenant);
        when(directwerkConfig.isStorageEnabled()).thenReturn(true);
        when(directwerkConfig.storage()).thenReturn(storage());
        when(mediaAssetRepository.saveAndFlush(any(MediaAsset.class))).thenAnswer(invocation -> {
            MediaAsset asset = invocation.getArgument(0);
            asset.setId(42L);
            return asset;
        });
        doThrow(new IllegalStateException("queue insert failed"))
                .when(remoteAssetIngestJobProducer).enqueue(
                        42L,
                        "https://1.1.1.1/ep.mp3",
                        "episode.mp3"
                );

        assertThatThrownBy(() -> service.startIngestFromUrl(new RemoteAssetIngestApi.IngestCommand(
                "https://1.1.1.1/ep.mp3",
                AssetType.AUDIO,
                AssetVisibility.PRIVATE,
                "episode.mp3"
        )))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("queue insert failed");

        verify(transactionManager).rollback(transactionStatus);
        verify(transactionManager, never()).commit(any());
        verifyNoInteractions(remoteContentClient);
    }

    @Test
    void discardDeletesTheRowAndEnqueuesStagingCleanup() {
        Tenant tenant = new Tenant();
        tenant.setId(10L);
        tenant.setSlug("alpha");
        MediaAsset asset = new MediaAsset();
        asset.setId(42L);
        asset.setTenant(tenant);
        asset.setS3Key("alpha/private/audio/asset-42_episode.mp3");
        asset.setIngestCleanupToken(java.util.UUID.randomUUID());
        when(directwerkConfig.isStorageEnabled()).thenReturn(true);
        when(directwerkConfig.storage()).thenReturn(storage());
        when(mediaAssetRepository.findByIdForUpdate(42L)).thenReturn(java.util.Optional.of(asset));

        when(mediaDeleteJobProducerProvider.getIfAvailable()).thenReturn(mediaDeleteJobProducer);

        service.discard(new RemoteAssetIngestApi.CleanupClaim(42L, asset.getIngestCleanupToken()));

        verify(mediaAssetRepository).delete(asset);
        verify(mediaDeleteJobProducer).enqueueStagingCleanupAfterCommit(asset.getS3Key());
        verify(s3Client, never()).deleteObject(
                any(software.amazon.awssdk.services.s3.model.DeleteObjectRequest.class));
    }

    @Test
    void discardEnqueuesCleanupOnlyAfterCommit() {
        Tenant tenant = new Tenant();
        tenant.setId(10L);
        tenant.setSlug("alpha");
        MediaAsset asset = new MediaAsset();
        asset.setId(42L);
        asset.setTenant(tenant);
        asset.setS3Key("alpha/staging/asset-42_episode.mp3");
        asset.setIngestCleanupToken(java.util.UUID.randomUUID());
        when(directwerkConfig.isStorageEnabled()).thenReturn(true);
        when(directwerkConfig.storage()).thenReturn(storage());
        when(mediaAssetRepository.findByIdForUpdate(42L)).thenReturn(java.util.Optional.of(asset));
        when(mediaDeleteJobProducerProvider.getIfAvailable()).thenReturn(mediaDeleteJobProducer);

        TransactionSynchronizationManager.initSynchronization();
        try {
            service.discard(new RemoteAssetIngestApi.CleanupClaim(42L, asset.getIngestCleanupToken()));

            verify(mediaDeleteJobProducer, never()).enqueueStagingCleanupAfterCommit(any());
            TransactionSynchronizationManager.getSynchronizations()
                    .forEach(TransactionSynchronization::afterCommit);
            verify(mediaDeleteJobProducer).enqueueStagingCleanupAfterCommit("alpha/staging/asset-42_episode.mp3");
        } finally {
            TransactionSynchronizationManager.clearSynchronization();
        }
    }

    @Test
    void discardDoesNotEnqueueWhenTheTransactionRollsBack() {
        Tenant tenant = new Tenant();
        tenant.setId(10L);
        tenant.setSlug("alpha");
        MediaAsset asset = new MediaAsset();
        asset.setId(42L);
        asset.setTenant(tenant);
        asset.setS3Key("alpha/staging/asset-42_episode.mp3");
        asset.setIngestCleanupToken(java.util.UUID.randomUUID());
        when(directwerkConfig.isStorageEnabled()).thenReturn(true);
        when(directwerkConfig.storage()).thenReturn(storage());
        when(mediaAssetRepository.findByIdForUpdate(42L)).thenReturn(java.util.Optional.of(asset));

        TransactionSynchronizationManager.initSynchronization();
        try {
            service.discard(new RemoteAssetIngestApi.CleanupClaim(42L, asset.getIngestCleanupToken()));
            // Rollback: afterCommit never runs, so the queued cleanup must not exist.
            verify(mediaDeleteJobProducer, never()).enqueueStagingCleanupAfterCommit(any());
        } finally {
            TransactionSynchronizationManager.clearSynchronization();
        }
    }

    @Test
    void discardRefusesAssetAlreadyPendingDelete() {
        Tenant tenant = new Tenant();
        tenant.setId(10L);
        tenant.setSlug("alpha");
        MediaAsset asset = new MediaAsset();
        asset.setId(42L);
        asset.setTenant(tenant);
        asset.setStatus(AssetStatus.PENDING_DELETE);
        asset.setIngestCleanupToken(java.util.UUID.randomUUID());
        when(directwerkConfig.isStorageEnabled()).thenReturn(true);
        when(directwerkConfig.storage()).thenReturn(storage());
        when(mediaAssetRepository.findByIdForUpdate(42L)).thenReturn(java.util.Optional.of(asset));

        assertThatThrownBy(() -> service.discard(
                new RemoteAssetIngestApi.CleanupClaim(42L, asset.getIngestCleanupToken())))
                .isInstanceOf(UploadValidationException.class);

        verify(mediaAssetRepository, never()).delete(any(MediaAsset.class));
        verify(s3Client, never()).deleteObject(
                any(software.amazon.awssdk.services.s3.model.DeleteObjectRequest.class));
    }

    @Test
    void discardRechecksCleanupClaimAndAttachmentsUnderAssetLock() {
        Tenant tenant = new Tenant();
        tenant.setId(10L);
        tenant.setSlug("alpha");
        MediaAsset asset = new MediaAsset();
        asset.setId(42L);
        asset.setTenant(tenant);
        asset.setS3Key("alpha/private/audio/asset-42_episode.mp3");
        asset.setIngestCleanupToken(java.util.UUID.randomUUID());
        when(directwerkConfig.isStorageEnabled()).thenReturn(true);
        when(directwerkConfig.storage()).thenReturn(storage());
        when(mediaAssetRepository.findByIdForUpdate(42L)).thenReturn(Optional.of(asset));
        when(mediaAssetRepository.hasAttachedReferences(42L)).thenReturn(true);

        assertThatThrownBy(() -> service.discard(
                new RemoteAssetIngestApi.CleanupClaim(42L, asset.getIngestCleanupToken())))
                .isInstanceOf(UploadValidationException.class)
                .hasMessageContaining("Attached");

        verify(mediaAssetRepository, never()).delete(any(MediaAsset.class));
        verify(s3Client, never()).deleteObject(
                any(software.amazon.awssdk.services.s3.model.DeleteObjectRequest.class));
    }

    @Test
    void removesPendingAssetWhenUnknownLengthStreamFails() throws Exception {
        Tenant tenant = new Tenant();
        tenant.setId(10L);
        tenant.setSlug("alpha");
        when(tenantRepository.requireById(10L)).thenReturn(tenant);
        when(directwerkConfig.isStorageEnabled()).thenReturn(true);
        when(directwerkConfig.storage()).thenReturn(storage());
        InputStream broken = new InputStream() {
            @Override
            public int read() throws IOException {
                throw new IOException("upstream disconnected");
            }
        };
        when(remoteContentClient.get(any(URI.class), any(Duration.class))).thenReturn(
                new JdkRemoteContentClient.RemoteResponse(
                        URI.create("https://1.1.1.1/ep.mp3"),
                        200,
                        "audio/mpeg",
                        null,
                        broken
                )
        );
        when(mediaAssetRepository.saveAndFlush(any(MediaAsset.class))).thenAnswer(invocation -> {
            MediaAsset asset = invocation.getArgument(0);
            asset.setId(42L);
            return asset;
        });
        when(s3Client.createMultipartUpload(any(CreateMultipartUploadRequest.class))).thenReturn(
                CreateMultipartUploadResponse.builder().uploadId("upload-1").build()
        );

        assertThatThrownBy(() -> service.ingestFromUrl(new RemoteAssetIngestApi.IngestCommand(
                "https://1.1.1.1/ep.mp3",
                AssetType.AUDIO,
                AssetVisibility.PRIVATE,
                null
        ))).isInstanceOf(de.pnnit.directwerk.modules.digital.exception.UploadValidationException.class);

        verify(s3Client).abortMultipartUpload(any(AbortMultipartUploadRequest.class));
        verify(mediaAssetRepository).delete(any(MediaAsset.class));
    }

    @Test
    void removesThePendingRowWhenTheRemoteResponseIsNotOk() throws Exception {
        // #718: every throw before the stream starts bypassed the row cleanup and left a
        // PENDING row that nothing heals and that poisons the async import's reuse lookup.
        Tenant tenant = new Tenant();
        tenant.setId(10L);
        tenant.setSlug("alpha");
        when(tenantRepository.requireById(10L)).thenReturn(tenant);
        when(directwerkConfig.isStorageEnabled()).thenReturn(true);
        when(directwerkConfig.storage()).thenReturn(storage());
        when(remoteContentClient.get(any(URI.class), any(Duration.class))).thenReturn(
                new JdkRemoteContentClient.RemoteResponse(
                        URI.create("https://1.1.1.1/ep.mp3"),
                        403,
                        "audio/mpeg",
                        null,
                        new ByteArrayInputStream(new byte[0])
                )
        );
        stubSavedAsset();

        assertThatThrownBy(() -> service.ingestFromUrl(new RemoteAssetIngestApi.IngestCommand(
                "https://1.1.1.1/ep.mp3",
                AssetType.AUDIO,
                AssetVisibility.PRIVATE,
                null
        ))).isInstanceOf(de.pnnit.directwerk.modules.digital.exception.UploadValidationException.class);

        verify(mediaAssetRepository).delete(any(MediaAsset.class));
    }

    @Test
    void queuedIngestSkipsAssetFromAnotherTenant() throws Exception {
        Tenant otherTenant = new Tenant();
        otherTenant.setId(99L);
        otherTenant.setSlug("other");
        MediaAsset foreignAsset = new MediaAsset();
        foreignAsset.setId(42L);
        foreignAsset.setTenant(otherTenant);
        foreignAsset.setStatus(AssetStatus.PENDING);
        when(mediaAssetRepository.findById(42L)).thenReturn(Optional.of(foreignAsset));

        de.pnnit.directwerk.modules.queue.QueueJob job =
                new de.pnnit.directwerk.modules.queue.QueueJob(
                        java.util.UUID.randomUUID(),
                        de.pnnit.directwerk.modules.digital.job.MediaJobQueueNames.REMOTE_ASSET_INGEST,
                        null,
                        0,
                        de.pnnit.directwerk.modules.queue.JobStatus.PROCESSING,
                        java.time.Instant.now(),
                        1,
                        5,
                        "worker-1",
                        java.time.Instant.now().plusSeconds(900),
                        null,
                        10L,
                        "remote-asset-ingest-42",
                        null,
                        java.time.Instant.now(),
                        java.time.Instant.now()
                );

        service.processQueuedIngest(
                new de.pnnit.directwerk.modules.digital.job.RemoteAssetIngestJobPayload(
                        42L, "https://1.1.1.1/ep.mp3", "episode.mp3"),
                job
        );

        verifyNoInteractions(remoteContentClient, s3Client);
        verify(mediaAssetRepository, never()).saveAndFlush(any(MediaAsset.class));
    }

    @Test
    void derivesStoredExtensionFromResolvedMimeNotFilenameHint() throws Exception {
        Tenant tenant = new Tenant();
        tenant.setId(10L);
        tenant.setSlug("alpha");
        when(tenantRepository.requireById(10L)).thenReturn(tenant);
        when(directwerkConfig.isStorageEnabled()).thenReturn(true);
        when(directwerkConfig.storage()).thenReturn(storage());

        byte[] body = "png-bytes".getBytes(StandardCharsets.UTF_8);
        when(remoteContentClient.get(any(URI.class), any(Duration.class))).thenReturn(
                new JdkRemoteContentClient.RemoteResponse(
                        URI.create("https://1.1.1.1/pic"),
                        200,
                        "image/png",
                        (long) body.length,
                        new ByteArrayInputStream(body)
                )
        );
        stubSavedAsset();
        doAnswer(invocation -> null).when(s3Client)
                .putObject(any(PutObjectRequest.class), any(RequestBody.class));

        MediaAsset ingested = service.ingestFromUrl(new RemoteAssetIngestApi.IngestCommand(
                "https://1.1.1.1/pic",
                AssetType.IMAGE,
                AssetVisibility.PUBLIC,
                "evil.html"
        )).asset();

        assertThat(ingested.getMimeType()).isEqualTo("image/png");
        assertThat(ingested.getOriginalFilename()).isEqualTo("evil.png");
        assertThat(ingested.getS3Key()).matches("alpha/public/images/asset-\\d+_evil\\.png");
    }

    @Test
    void queuedIngestSkipsReadyTransitionWhenAssetDeletedMidFlight() throws Exception {
        Tenant tenant = new Tenant();
        tenant.setId(10L);
        tenant.setSlug("alpha");
        MediaAsset pending = new MediaAsset();
        pending.setId(42L);
        pending.setTenant(tenant);
        pending.setAssetType(AssetType.AUDIO);
        pending.setVisibility(AssetVisibility.PRIVATE);
        pending.setStatus(AssetStatus.PENDING);
        MediaAsset deleted = new MediaAsset();
        deleted.setId(42L);
        deleted.setTenant(tenant);
        deleted.setStatus(AssetStatus.PENDING_DELETE);
        when(mediaAssetRepository.findById(42L)).thenReturn(Optional.of(pending));
        when(mediaAssetRepository.findByIdForUpdate(42L)).thenReturn(Optional.of(deleted));
        when(directwerkConfig.isStorageEnabled()).thenReturn(true);
        when(directwerkConfig.storage()).thenReturn(storage());
        byte[] body = "id3-fake-mp3".getBytes(StandardCharsets.UTF_8);
        when(remoteContentClient.get(any(URI.class), any(Duration.class))).thenReturn(
                new JdkRemoteContentClient.RemoteResponse(
                        URI.create("https://1.1.1.1/ep.mp3"),
                        200,
                        "audio/mpeg",
                        (long) body.length,
                        new ByteArrayInputStream(body)
                )
        );
        doAnswer(invocation -> null).when(s3Client)
                .putObject(any(PutObjectRequest.class), any(RequestBody.class));

        service.processQueuedIngest(
                new de.pnnit.directwerk.modules.digital.job.RemoteAssetIngestJobPayload(
                        42L, "https://1.1.1.1/ep.mp3", "episode.mp3"),
                jobFor(42L)
        );

        assertThat(deleted.getStatus()).isEqualTo(AssetStatus.PENDING_DELETE);
        verify(mediaAssetRepository, never()).saveAndFlush(pending);
        verify(s3Client).deleteObject(any(software.amazon.awssdk.services.s3.model.DeleteObjectRequest.class));
    }

    @Test
    void queuedIngestMarksPendingAssetFailedWhenUrlValidationFailsOnFinalAttempt() {
        Tenant tenant = new Tenant();
        tenant.setId(10L);
        tenant.setSlug("alpha");
        MediaAsset pending = new MediaAsset();
        pending.setId(42L);
        pending.setTenant(tenant);
        pending.setStatus(AssetStatus.PENDING);
        pending.setS3Key("alpha/public/images/asset-42_episode.png");
        when(mediaAssetRepository.findById(42L)).thenReturn(Optional.of(pending));
        when(directwerkConfig.isStorageEnabled()).thenReturn(true);
        when(directwerkConfig.storage()).thenReturn(storage());

        service.processQueuedIngest(
                new de.pnnit.directwerk.modules.digital.job.RemoteAssetIngestJobPayload(
                        42L, "http://127.0.0.1/episode.png", "episode.png"),
                jobFor(42L, 5, 5)
        );

        assertThat(pending.getStatus()).isEqualTo(AssetStatus.ARCHIVED);
        verify(mediaAssetRepository).save(pending);
        verify(s3Client).deleteObject(any(software.amazon.awssdk.services.s3.model.DeleteObjectRequest.class));
        verifyNoInteractions(remoteContentClient);
    }

    @Test
    void queuedIngestRetriesResolutionFailureWithoutMarkingPendingAssetFailed() {
        Tenant tenant = new Tenant();
        tenant.setId(10L);
        tenant.setSlug("alpha");
        MediaAsset pending = new MediaAsset();
        pending.setId(42L);
        pending.setTenant(tenant);
        pending.setStatus(AssetStatus.PENDING);
        pending.setS3Key("alpha/public/images/asset-42_episode.png");
        when(mediaAssetRepository.findById(42L)).thenReturn(Optional.of(pending));

        assertThatThrownBy(() -> service.processQueuedIngest(
                new de.pnnit.directwerk.modules.digital.job.RemoteAssetIngestJobPayload(
                        42L, "https://nonexistent.invalid/episode.png", "episode.png"),
                jobFor(42L, 1, 5)
        ))
                .isInstanceOf(UploadValidationException.class)
                .extracting("code")
                .isEqualTo("REMOTE_URL_RESOLUTION_FAILED");

        assertThat(pending.getStatus()).isEqualTo(AssetStatus.PENDING);
        verify(mediaAssetRepository, never()).save(pending);
        verifyNoInteractions(s3Client, remoteContentClient);
    }

    private static de.pnnit.directwerk.modules.queue.QueueJob jobFor(Long assetId) {
        return jobFor(assetId, 1, 5);
    }

    private static de.pnnit.directwerk.modules.queue.QueueJob jobFor(
            Long assetId,
            int attempts,
            int maxAttempts
    ) {
        return new de.pnnit.directwerk.modules.queue.QueueJob(
                java.util.UUID.randomUUID(),
                de.pnnit.directwerk.modules.digital.job.MediaJobQueueNames.REMOTE_ASSET_INGEST,
                null,
                0,
                de.pnnit.directwerk.modules.queue.JobStatus.PROCESSING,
                java.time.Instant.now(),
                attempts,
                maxAttempts,
                "worker-1",
                java.time.Instant.now().plusSeconds(900),
                null,
                10L,
                "remote-asset-ingest-" + assetId,
                null,
                java.time.Instant.now(),
                java.time.Instant.now()
        );
    }

    private void stubSavedAsset() {
        lenient().when(mediaAssetRepository.saveAndFlush(any(MediaAsset.class))).thenAnswer(invocation -> {
            MediaAsset asset = invocation.getArgument(0);
            if (asset.getId() == null) {
                asset.setId(42L);
            }
            persistedAsset.set(asset);
            return asset;
        });
        lenient().when(mediaAssetRepository.findByIdForUpdate(any())).thenAnswer(
                invocation -> Optional.ofNullable(persistedAsset.get()));
    }

    private static DirectwerkProperties.Storage storage() {
        return new DirectwerkProperties.Storage(
                true,
                "hetzner",
                "nbg1",
                "directwerk-dev",
                "https://s3.example.com",
                true,
                "key",
                "secret",
                null,
                null,
                null,
                Duration.ofMinutes(15),
                Duration.ofHours(1),
                Duration.ofHours(24),
                24,
                3_600_000,
                null,
                null
        );
    }
}
