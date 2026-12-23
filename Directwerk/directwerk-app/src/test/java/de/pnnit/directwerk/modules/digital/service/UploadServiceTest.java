package de.pnnit.directwerk.modules.digital.service;

import de.pnnit.directwerk.modules.digital.storage.S3BulkObjectDeleter;
import static de.pnnit.directwerk.testsupport.RbacTestFixtures.override;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import de.pnnit.directwerk.config.DirectwerkConfig;
import de.pnnit.directwerk.config.DirectwerkProperties;
import de.pnnit.directwerk.modules.core.entity.Tenant;
import de.pnnit.directwerk.modules.core.audit.PlatformAuditService;
import de.pnnit.directwerk.modules.core.authorization.ContentEntityType;
import de.pnnit.directwerk.modules.core.authorization.ContentOperation;
import de.pnnit.directwerk.modules.core.authorization.RestrictionScope;
import de.pnnit.directwerk.modules.core.entity.Role;
import de.pnnit.directwerk.modules.core.exception.ContentAccessDeniedException;
import de.pnnit.directwerk.modules.core.repository.MembershipPermissionOverrideRepository;
import de.pnnit.directwerk.modules.core.repository.TenantMembershipRepository;
import de.pnnit.directwerk.modules.core.service.MembershipPermissionService;
import de.pnnit.directwerk.security.DirectwerkUserPrincipal;
import de.pnnit.directwerk.modules.core.repository.TenantRepository;
import de.pnnit.directwerk.modules.digital.api.MediaFolderApi;
import de.pnnit.directwerk.modules.digital.api.UploadApi;
import de.pnnit.directwerk.modules.digital.entity.AssetScope;
import de.pnnit.directwerk.modules.digital.entity.AssetStatus;
import de.pnnit.directwerk.modules.digital.entity.AssetType;
import de.pnnit.directwerk.modules.digital.entity.AssetVisibility;
import de.pnnit.directwerk.modules.digital.entity.MediaAsset;
import de.pnnit.directwerk.modules.digital.exception.UploadValidationException;
import de.pnnit.directwerk.modules.digital.job.MediaDeleteJobProducer;
import de.pnnit.directwerk.modules.digital.job.StagingCleanupService;
import de.pnnit.directwerk.modules.digital.repository.MediaAssetRepository;
import de.pnnit.directwerk.multitenancy.TenantContext;
import java.net.URI;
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
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.SimpleTransactionStatus;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.services.s3.model.CopyObjectRequest;
import software.amazon.awssdk.services.s3.model.DeleteObjectRequest;
import software.amazon.awssdk.services.s3.model.HeadObjectRequest;
import software.amazon.awssdk.services.s3.model.HeadObjectResponse;
import software.amazon.awssdk.services.s3.model.S3Exception;
import software.amazon.awssdk.services.s3.presigner.S3Presigner;
import software.amazon.awssdk.services.s3.presigner.model.PresignedPutObjectRequest;
import software.amazon.awssdk.services.s3.presigner.model.PutObjectPresignRequest;

@ExtendWith(MockitoExtension.class)
class UploadServiceTest {

    @Mock
    private S3Client s3Client;

    @Mock
    private S3Presigner s3Presigner;

    @Mock
    private MediaAssetRepository mediaAssetRepository;

    @Mock
    private TenantRepository tenantRepository;

    @Mock
    private DirectwerkConfig directwerkConfig;

    @Mock
    private StagingCleanupService stagingCleanupService;

    @Mock
    private MediaDeleteJobProducer mediaDeleteJobProducer;

    @Mock
    private PlatformTransactionManager transactionManager;

    @Mock
    private MediaFolderApi mediaFolderApi;
    @Mock
    private PlatformAuditService platformAuditService;

    @Mock
    private MembershipPermissionOverrideRepository overrideRepository;

    @Mock
    private TenantMembershipRepository tenantMembershipRepository;


    @Mock
    private PresignedPutObjectRequest presignedPut;

    @Mock
    private org.springframework.beans.factory.ObjectProvider<
            de.pnnit.directwerk.modules.digital.api.EpisodeLinkValidator> episodeLinkValidators;

    private UploadService uploadService;
    private Tenant tenant;

    @BeforeEach
    void setUp() {
        uploadService = new UploadService(
                s3Client,
                s3Presigner,
                mediaAssetRepository,
                tenantRepository,
                directwerkConfig,
                stagingCleanupService,
                mediaDeleteJobProducer,
                transactionManager,
                mediaFolderApi,
                new MembershipPermissionService(
                        overrideRepository, tenantMembershipRepository, tenantRepository,
                        platformAuditService),
                episodeLinkValidators
        );
        lenient().when(transactionManager.getTransaction(org.mockito.ArgumentMatchers.any()))
                .thenReturn(new SimpleTransactionStatus());
        tenant = new Tenant();
        tenant.setId(10L);
        tenant.setSlug("alpha-show-a");
        TenantContext.setTenantId(10L);
    }

    @AfterEach
    void clear() {
        TenantContext.clear();
        org.springframework.security.core.context.SecurityContextHolder.clearContext();
    }

    @Test
    void createUploadUrlPersistsPendingAssetAndReturnsPresignedPut() throws Exception {
        when(directwerkConfig.isStorageEnabled()).thenReturn(true);
        when(directwerkConfig.storage()).thenReturn(storageProps());
        when(tenantRepository.requireById(10L)).thenReturn(tenant);
        when(mediaAssetRepository.saveAndFlush(any(MediaAsset.class))).thenAnswer(invocation -> {
            MediaAsset asset = invocation.getArgument(0);
            asset.setId(1001L);
            return asset;
        });
        when(presignedPut.url()).thenReturn(URI.create("https://s3.example/put").toURL());
        when(s3Presigner.presignPutObject(any(PutObjectPresignRequest.class))).thenReturn(presignedPut);
        doAnswer(invocation -> {
            MediaAsset asset = invocation.getArgument(1);
            asset.setFolderId(invocation.getArgument(2));
            return null;
        }).when(mediaFolderApi).assignAssetToFolder(eq(10L), any(MediaAsset.class), eq(11L));

        UploadApi.UploadUrlResult result = uploadService.createUploadUrl(new UploadApi.CreateUploadUrlCommand(
                "episode.mp3",
                "audio/mp3; charset=binary",
                2048,
                AssetType.AUDIO,
                AssetVisibility.PRIVATE,
                AssetScope.CONTENT,
                null,
                null,
                11L
        ));

        assertThat(result.assetId()).isEqualTo(1001L);
        assertThat(result.uploadUrl()).isEqualTo("https://s3.example/put");
        assertThat(result.stagingKey()).startsWith("alpha-show-a/staging/");
        assertThat(result.headers()).containsEntry("Content-Type", "audio/mpeg");

        ArgumentCaptor<PutObjectPresignRequest> presignCaptor =
                ArgumentCaptor.forClass(PutObjectPresignRequest.class);
        verify(s3Presigner).presignPutObject(presignCaptor.capture());
        var putObjectRequest = presignCaptor.getValue().putObjectRequest();
        assertThat(putObjectRequest.contentLength()).isNull();
        assertThat(putObjectRequest.contentType()).isEqualTo("audio/mpeg");
        assertThat(putObjectRequest.bucket()).isEqualTo("directwerk-dev");
        assertThat(putObjectRequest.key()).startsWith("alpha-show-a/staging/");

        ArgumentCaptor<MediaAsset> assetCaptor = ArgumentCaptor.forClass(MediaAsset.class);
        verify(mediaAssetRepository).saveAndFlush(assetCaptor.capture());
        assertThat(assetCaptor.getValue().getStatus()).isEqualTo(AssetStatus.PENDING);
        assertThat(assetCaptor.getValue().getMimeType()).isEqualTo("audio/mpeg");
        assertThat(assetCaptor.getValue().getFolderId()).isEqualTo(11L);
        verify(mediaFolderApi).assignAssetToFolder(10L, assetCaptor.getValue(), 11L);
    }

    @Test
    void createUploadUrlRejectsSystemScope() {
        when(directwerkConfig.isStorageEnabled()).thenReturn(true);
        when(directwerkConfig.storage()).thenReturn(storageProps());
        when(tenantRepository.requireById(10L)).thenReturn(tenant);

        // Regression: SYSTEM assets bypass CONTENT entitlement checks server-side, so the
        // upload API must never mint them — no server flow creates SYSTEM assets.
        assertThatThrownBy(() -> uploadService.createUploadUrl(new UploadApi.CreateUploadUrlCommand(
                "cover.jpg",
                "image/jpeg",
                1024,
                AssetType.IMAGE,
                AssetVisibility.PRIVATE,
                AssetScope.SYSTEM,
                null,
                null,
                null
        )))
                .isInstanceOf(UploadValidationException.class)
                .hasMessageContaining("SYSTEM");
        verify(mediaAssetRepository, never()).saveAndFlush(any(MediaAsset.class));
    }

    @Test
    void createUploadUrlRejectsInvalidMime() {
        when(directwerkConfig.isStorageEnabled()).thenReturn(true);
        when(directwerkConfig.storage()).thenReturn(storageProps());
        when(tenantRepository.requireById(10L)).thenReturn(tenant);

        assertThatThrownBy(() -> uploadService.createUploadUrl(new UploadApi.CreateUploadUrlCommand(
                "x.exe",
                "application/octet-stream",
                100,
                AssetType.AUDIO,
                AssetVisibility.PRIVATE,
                AssetScope.CONTENT,
                null,
                null,
                null
        ))).isInstanceOf(UploadValidationException.class);
    }

    @Test
    void createUploadUrlReplacesMissingExtensionWithMimeDerivedExtension() throws Exception {
        when(directwerkConfig.isStorageEnabled()).thenReturn(true);
        when(directwerkConfig.storage()).thenReturn(storageProps());
        when(tenantRepository.requireById(10L)).thenReturn(tenant);
        when(mediaAssetRepository.saveAndFlush(any(MediaAsset.class))).thenAnswer(invocation -> {
            MediaAsset asset = invocation.getArgument(0);
            asset.setId(1001L);
            return asset;
        });
        when(presignedPut.url()).thenReturn(URI.create("https://s3.example/put").toURL());
        when(s3Presigner.presignPutObject(any(PutObjectPresignRequest.class))).thenReturn(presignedPut);

        UploadApi.UploadUrlResult result = uploadService.createUploadUrl(new UploadApi.CreateUploadUrlCommand(
                "download",
                "audio/mpeg",
                2048,
                AssetType.AUDIO,
                AssetVisibility.PRIVATE,
                AssetScope.CONTENT,
                null,
                null,
                null
        ));

        assertThat(result.stagingKey()).matches("alpha-show-a/staging/.+/download\\.mp3");
        assertThat(result.headers()).containsEntry("Content-Type", "audio/mpeg");

        ArgumentCaptor<MediaAsset> assetCaptor = ArgumentCaptor.forClass(MediaAsset.class);
        verify(mediaAssetRepository).saveAndFlush(assetCaptor.capture());
        assertThat(assetCaptor.getValue().getOriginalFilename()).isEqualTo("download.mp3");
        assertThat(assetCaptor.getValue().getMimeType()).isEqualTo("audio/mpeg");
    }

    @Test
    void createUploadUrlDerivesObjectExtensionFromMimeNotCallerFilename() throws Exception {
        when(directwerkConfig.isStorageEnabled()).thenReturn(true);
        when(directwerkConfig.storage()).thenReturn(storageProps());
        when(tenantRepository.requireById(10L)).thenReturn(tenant);
        when(mediaAssetRepository.saveAndFlush(any(MediaAsset.class))).thenAnswer(invocation -> {
            MediaAsset asset = invocation.getArgument(0);
            asset.setId(1001L);
            return asset;
        });
        when(presignedPut.url()).thenReturn(URI.create("https://s3.example/put").toURL());
        when(s3Presigner.presignPutObject(any(PutObjectPresignRequest.class))).thenReturn(presignedPut);

        // Regression: an active caller extension must not survive despite an image/* Content-Type.
        UploadApi.UploadUrlResult result = uploadService.createUploadUrl(new UploadApi.CreateUploadUrlCommand(
                "evil.html",
                "image/png",
                1024,
                AssetType.IMAGE,
                AssetVisibility.PUBLIC,
                AssetScope.TENANT_PUBLIC,
                null,
                null,
                null
        ));

        assertThat(result.stagingKey()).matches("alpha-show-a/staging/.+/evil\\.png");
        ArgumentCaptor<MediaAsset> assetCaptor = ArgumentCaptor.forClass(MediaAsset.class);
        verify(mediaAssetRepository).saveAndFlush(assetCaptor.capture());
        assertThat(assetCaptor.getValue().getOriginalFilename()).isEqualTo("evil.png");
    }

    @Test
    void confirmUploadPromotesStagingObject() {
        when(directwerkConfig.isStorageEnabled()).thenReturn(true);
        when(directwerkConfig.storage()).thenReturn(storageProps());
        when(tenantRepository.requireById(10L)).thenReturn(tenant);

        MediaAsset pending = new MediaAsset();
        pending.setId(55L);
        pending.setTenant(tenant);
        pending.setS3Key("alpha-show-a/staging/sess/episode.mp3");
        pending.setVisibility(AssetVisibility.PRIVATE);
        pending.setScope(AssetScope.CONTENT);
        pending.setAssetType(AssetType.AUDIO);
        pending.setStatus(AssetStatus.PENDING);
        pending.setMimeType("audio/mpeg");
        pending.setSizeBytes(2048L);
        pending.setOriginalFilename("episode.mp3");
        when(mediaAssetRepository.findById(55L)).thenReturn(Optional.of(pending));
        when(mediaAssetRepository.findByIdForUpdate(55L)).thenReturn(Optional.of(pending));
        when(mediaAssetRepository.saveAndFlush(any(MediaAsset.class))).thenAnswer(inv -> inv.getArgument(0));
        when(s3Client.headObject(any(HeadObjectRequest.class))).thenReturn(
                HeadObjectResponse.builder()
                        .contentLength(2048L)
                        .contentType("audio/mpeg")
                        .eTag("\"abc\"")
                        .build()
        );

        UploadApi.ConfirmUploadResult result = uploadService.confirmUpload(new UploadApi.ConfirmUploadCommand(55L));

        assertThat(result.status()).isEqualTo("READY");
        assertThat(result.s3Key()).startsWith("alpha-show-a/private/audio/");
        assertThat(result.s3Key()).matches(
                "alpha-show-a/private/audio/asset-\\d+_episode\\.mp3"
        );
        verify(s3Client).copyObject(any(CopyObjectRequest.class));
        verify(stagingCleanupService).deleteStagingKeyAndFolder(
                "directwerk-dev",
                "alpha-show-a/staging/sess/episode.mp3"
        );
        verify(mediaDeleteJobProducer, never()).enqueueStagingCleanup(any());
    }

    @Test
    void confirmUploadDeletesTheCopyWhenTheRowLeftPendingMidConfirm() {
        // Issue #582: an ARCHIVED/PENDING_DELETE transition is not "a concurrent confirm won",
        // so the copy at the deterministic final key must be removed instead of leaking forever.
        when(directwerkConfig.isStorageEnabled()).thenReturn(true);
        when(directwerkConfig.storage()).thenReturn(storageProps());
        when(tenantRepository.requireById(10L)).thenReturn(tenant);

        MediaAsset archived = new MediaAsset();
        archived.setId(55L);
        archived.setTenant(tenant);
        archived.setS3Key("alpha-show-a/staging/sess/episode.mp3");
        archived.setVisibility(AssetVisibility.PRIVATE);
        archived.setScope(AssetScope.CONTENT);
        archived.setAssetType(AssetType.AUDIO);
        archived.setStatus(AssetStatus.ARCHIVED);
        archived.setMimeType("audio/mpeg");
        archived.setSizeBytes(2048L);
        archived.setOriginalFilename("episode.mp3");
        // The first read still sees PENDING (the copy happens), the locked transition sees
        // ARCHIVED — the interleaving the issue describes.
        MediaAsset pending = new MediaAsset();
        pending.setId(55L);
        pending.setTenant(tenant);
        pending.setS3Key("alpha-show-a/staging/sess/episode.mp3");
        pending.setVisibility(AssetVisibility.PRIVATE);
        pending.setScope(AssetScope.CONTENT);
        pending.setAssetType(AssetType.AUDIO);
        pending.setStatus(AssetStatus.PENDING);
        pending.setMimeType("audio/mpeg");
        pending.setSizeBytes(2048L);
        pending.setOriginalFilename("episode.mp3");
        when(mediaAssetRepository.findById(55L)).thenReturn(Optional.of(pending));
        when(mediaAssetRepository.findByIdForUpdate(55L)).thenReturn(Optional.of(archived));
        when(s3Client.headObject(any(HeadObjectRequest.class))).thenReturn(
                HeadObjectResponse.builder().contentLength(2048L).contentType("audio/mpeg").build()
        );

        assertThatThrownBy(() -> uploadService.confirmUpload(new UploadApi.ConfirmUploadCommand(55L)))
                .isInstanceOf(UploadValidationException.class);
        ArgumentCaptor<DeleteObjectRequest> deleted = ArgumentCaptor.forClass(DeleteObjectRequest.class);
        verify(s3Client).deleteObject(deleted.capture());
        // The leaked copy is the final-key object, not the staging key.
        assertThat(deleted.getValue().key()).isEqualTo("alpha-show-a/private/audio/asset-55_episode.mp3");
    }

    @Test
    void confirmUploadKeepsTheCopyWhenAConcurrentConfirmWonWithTheSameKey() {
        when(directwerkConfig.isStorageEnabled()).thenReturn(true);
        when(directwerkConfig.storage()).thenReturn(storageProps());
        when(tenantRepository.requireById(10L)).thenReturn(tenant);

        MediaAsset pending = new MediaAsset();
        pending.setId(55L);
        pending.setTenant(tenant);
        pending.setS3Key("alpha-show-a/staging/sess/episode.mp3");
        pending.setVisibility(AssetVisibility.PRIVATE);
        pending.setScope(AssetScope.CONTENT);
        pending.setAssetType(AssetType.AUDIO);
        pending.setStatus(AssetStatus.PENDING);
        pending.setMimeType("audio/mpeg");
        pending.setSizeBytes(2048L);
        pending.setOriginalFilename("episode.mp3");
        MediaAsset ready = new MediaAsset();
        ready.setId(55L);
        ready.setTenant(tenant);
        ready.setS3Key("alpha-show-a/private/audio/asset-55_episode.mp3");
        ready.setStatus(AssetStatus.READY);
        when(mediaAssetRepository.findById(55L)).thenReturn(Optional.of(pending));
        when(mediaAssetRepository.findByIdForUpdate(55L)).thenReturn(Optional.of(ready));
        when(s3Client.headObject(any(HeadObjectRequest.class))).thenReturn(
                HeadObjectResponse.builder().contentLength(2048L).contentType("audio/mpeg").build()
        );

        assertThatThrownBy(() -> uploadService.confirmUpload(new UploadApi.ConfirmUploadCommand(55L)))
                .isInstanceOf(UploadValidationException.class);
        // The winner's READY row references this exact object — it must survive.
        verify(s3Client, never()).deleteObject(any(DeleteObjectRequest.class));
    }

    @Test
    void confirmUploadAppendsSanitizedFilenameStem() {
        when(directwerkConfig.isStorageEnabled()).thenReturn(true);
        when(directwerkConfig.storage()).thenReturn(storageProps());
        when(tenantRepository.requireById(10L)).thenReturn(tenant);

        MediaAsset pending = new MediaAsset();
        pending.setId(55L);
        pending.setTenant(tenant);
        pending.setS3Key("alpha-show-a/staging/sess/episode_42.mp3");
        pending.setVisibility(AssetVisibility.PRIVATE);
        pending.setScope(AssetScope.CONTENT);
        pending.setAssetType(AssetType.AUDIO);
        pending.setStatus(AssetStatus.PENDING);
        pending.setMimeType("audio/mpeg");
        pending.setSizeBytes(2048L);
        pending.setOriginalFilename("episode 42.mp3");
        when(mediaAssetRepository.findById(55L)).thenReturn(Optional.of(pending));
        when(mediaAssetRepository.findByIdForUpdate(55L)).thenReturn(Optional.of(pending));
        when(mediaAssetRepository.saveAndFlush(any(MediaAsset.class))).thenAnswer(inv -> inv.getArgument(0));
        when(s3Client.headObject(any(HeadObjectRequest.class))).thenReturn(
                HeadObjectResponse.builder()
                        .contentLength(2048L)
                        .contentType("audio/mpeg")
                        .eTag("\"abc\"")
                        .build()
        );

        UploadApi.ConfirmUploadResult result = uploadService.confirmUpload(new UploadApi.ConfirmUploadCommand(55L));

        assertThat(result.status()).isEqualTo("READY");
        assertThat(result.s3Key()).matches(
                "alpha-show-a/private/audio/asset-\\d+_episode_42\\.mp3"
        );
    }

    @Test
    void confirmUploadDerivesFinalKeyExtensionFromMimeTypeAfterPendingRename() {
        // Regression: rename on a PENDING asset can rewrite originalFilename to an active
        // extension; the final key must keep the MIME-derived extension.
        when(directwerkConfig.isStorageEnabled()).thenReturn(true);
        when(directwerkConfig.storage()).thenReturn(storageProps());
        when(tenantRepository.requireById(10L)).thenReturn(tenant);

        MediaAsset pending = new MediaAsset();
        pending.setId(55L);
        pending.setTenant(tenant);
        pending.setS3Key("alpha-show-a/staging/sess/evil.png");
        pending.setVisibility(AssetVisibility.PUBLIC);
        pending.setScope(AssetScope.TENANT_PUBLIC);
        pending.setAssetType(AssetType.IMAGE);
        pending.setStatus(AssetStatus.PENDING);
        pending.setMimeType("image/png");
        pending.setSizeBytes(1024L);
        pending.setOriginalFilename("evil.html");
        when(mediaAssetRepository.findById(55L)).thenReturn(Optional.of(pending));
        when(mediaAssetRepository.findByIdForUpdate(55L)).thenReturn(Optional.of(pending));
        when(mediaAssetRepository.saveAndFlush(any(MediaAsset.class))).thenAnswer(inv -> inv.getArgument(0));
        when(s3Client.headObject(any(HeadObjectRequest.class))).thenReturn(
                HeadObjectResponse.builder().contentLength(1024L).contentType("image/png").build()
        );

        UploadApi.ConfirmUploadResult result = uploadService.confirmUpload(new UploadApi.ConfirmUploadCommand(55L));

        assertThat(result.s3Key()).isEqualTo("alpha-show-a/public/images/asset-55_evil.png");
        ArgumentCaptor<CopyObjectRequest> copyCaptor = ArgumentCaptor.forClass(CopyObjectRequest.class);
        verify(s3Client).copyObject(copyCaptor.capture());
        assertThat(copyCaptor.getValue().destinationKey())
                .isEqualTo("alpha-show-a/public/images/asset-55_evil.png");
    }

    @Test
    void confirmUploadEnqueuesCleanupWhenS3DeleteFails() {
        when(directwerkConfig.isStorageEnabled()).thenReturn(true);
        when(directwerkConfig.storage()).thenReturn(storageProps());
        when(tenantRepository.requireById(10L)).thenReturn(tenant);

        MediaAsset pending = new MediaAsset();
        pending.setId(55L);
        pending.setTenant(tenant);
        pending.setS3Key("alpha-show-a/staging/sess/episode.mp3");
        pending.setVisibility(AssetVisibility.PRIVATE);
        pending.setScope(AssetScope.CONTENT);
        pending.setAssetType(AssetType.AUDIO);
        pending.setStatus(AssetStatus.PENDING);
        pending.setMimeType("audio/mpeg");
        pending.setSizeBytes(2048L);
        pending.setOriginalFilename("episode.mp3");
        when(mediaAssetRepository.findById(55L)).thenReturn(Optional.of(pending));
        when(mediaAssetRepository.findByIdForUpdate(55L)).thenReturn(Optional.of(pending));
        when(mediaAssetRepository.saveAndFlush(any(MediaAsset.class))).thenAnswer(inv -> inv.getArgument(0));
        when(s3Client.headObject(any(HeadObjectRequest.class))).thenReturn(
                HeadObjectResponse.builder()
                        .contentLength(2048L)
                        .contentType("audio/mpeg")
                        .eTag("\"abc\"")
                        .build()
        );
        S3Exception s3Unavailable = (S3Exception) S3Exception.builder()
                .statusCode(503)
                .message("Service Unavailable")
                .build();
        org.mockito.Mockito.doThrow(s3Unavailable)
                .when(stagingCleanupService)
                .deleteStagingKeyAndFolder("directwerk-dev", "alpha-show-a/staging/sess/episode.mp3");

        UploadApi.ConfirmUploadResult result = uploadService.confirmUpload(new UploadApi.ConfirmUploadCommand(55L));

        assertThat(result.status()).isEqualTo("READY");
        verify(mediaDeleteJobProducer).enqueueStagingCleanup("alpha-show-a/staging/sess/episode.mp3");
    }

    @Test
    void confirmUploadEnqueuesCleanupWhenAPerKeyDeleteFails() {
        when(directwerkConfig.isStorageEnabled()).thenReturn(true);
        when(directwerkConfig.storage()).thenReturn(storageProps());
        when(tenantRepository.requireById(10L)).thenReturn(tenant);

        MediaAsset pending = new MediaAsset();
        pending.setId(55L);
        pending.setTenant(tenant);
        pending.setS3Key("alpha-show-a/staging/sess/episode.mp3");
        pending.setVisibility(AssetVisibility.PRIVATE);
        pending.setScope(AssetScope.CONTENT);
        pending.setAssetType(AssetType.AUDIO);
        pending.setStatus(AssetStatus.PENDING);
        pending.setMimeType("audio/mpeg");
        pending.setSizeBytes(2048L);
        pending.setOriginalFilename("episode.mp3");
        when(mediaAssetRepository.findById(55L)).thenReturn(Optional.of(pending));
        when(mediaAssetRepository.findByIdForUpdate(55L)).thenReturn(Optional.of(pending));
        when(mediaAssetRepository.saveAndFlush(any(MediaAsset.class))).thenAnswer(inv -> inv.getArgument(0));
        when(s3Client.headObject(any(HeadObjectRequest.class))).thenReturn(
                HeadObjectResponse.builder()
                        .contentLength(2048L)
                        .contentType("audio/mpeg")
                        .eTag("\"abc\"")
                        .build()
        );
        org.mockito.Mockito.doThrow(new S3BulkObjectDeleter.PartialBulkDeleteException(
                        List.of(),
                        new IllegalStateException("AccessDenied")
                ))
                .when(stagingCleanupService)
                .deleteStagingKeyAndFolder("directwerk-dev", "alpha-show-a/staging/sess/episode.mp3");

        UploadApi.ConfirmUploadResult result = uploadService.confirmUpload(new UploadApi.ConfirmUploadCommand(55L));

        assertThat(result.status()).isEqualTo("READY");
        verify(mediaDeleteJobProducer).enqueueStagingCleanup("alpha-show-a/staging/sess/episode.mp3");
    }

    @Test
    void confirmUploadMapsAnS3CompatibleHead404ToValidationFailure() {
        // #563: on the S3-compatible endpoints this deployment uses, HEAD 404 raises a plain
        // S3Exception (no error body to model as NoSuchKeyException) — the documented answer is
        // 400 UPLOAD_VALIDATION_FAILED, not the 500 the catch-all produced.
        when(directwerkConfig.isStorageEnabled()).thenReturn(true);
        when(directwerkConfig.storage()).thenReturn(storageProps());
        when(tenantRepository.requireById(10L)).thenReturn(tenant);

        MediaAsset pending = new MediaAsset();
        pending.setId(55L);
        pending.setTenant(tenant);
        pending.setS3Key("alpha-show-a/staging/sess/episode.mp3");
        pending.setAssetType(AssetType.AUDIO);
        pending.setStatus(AssetStatus.PENDING);
        when(mediaAssetRepository.findById(55L)).thenReturn(Optional.of(pending));

        when(s3Client.headObject(any(HeadObjectRequest.class))).thenThrow(
                S3Exception.builder().statusCode(404).message("Not Found").build());

        assertThatThrownBy(() -> uploadService.confirmUpload(new UploadApi.ConfirmUploadCommand(55L)))
                .isInstanceOf(UploadValidationException.class)
                .hasMessageContaining("Staging object not found");
    }

    @Test
    void confirmUploadWithoutStagingObjectArchivesThePendingRow() {
        // #564: the missing-object branch only threw, so the row stayed PENDING forever — the
        // staging sweep cannot heal it (its key is never in the bucket listing), and the asset
        // kept showing in the library with its declared size counted.
        when(directwerkConfig.isStorageEnabled()).thenReturn(true);
        when(directwerkConfig.storage()).thenReturn(storageProps());
        when(tenantRepository.requireById(10L)).thenReturn(tenant);

        MediaAsset pending = new MediaAsset();
        pending.setId(55L);
        pending.setTenant(tenant);
        pending.setS3Key("alpha-show-a/staging/sess/episode.mp3");
        pending.setAssetType(AssetType.AUDIO);
        pending.setStatus(AssetStatus.PENDING);
        when(mediaAssetRepository.findById(55L)).thenReturn(Optional.of(pending));
        // rejectPendingAsset re-reads the row for update inside its own transaction.
        when(mediaAssetRepository.findByIdForUpdate(55L)).thenReturn(Optional.of(pending));
        when(mediaAssetRepository.saveAndFlush(any(MediaAsset.class))).thenAnswer(inv -> inv.getArgument(0));

        when(s3Client.headObject(any(HeadObjectRequest.class))).thenThrow(
                S3Exception.builder().statusCode(404).message("Not Found").build());

        assertThatThrownBy(() -> uploadService.confirmUpload(new UploadApi.ConfirmUploadCommand(55L)))
                .isInstanceOf(UploadValidationException.class);

        assertThat(pending.getStatus()).isEqualTo(AssetStatus.ARCHIVED);
        // Review fix: the absence is only asserted by a HEAD 404, so storage must be left alone —
        // deleting here would destroy the bytes and close the confirm retry the client keeps.
        verify(s3Client, never()).deleteObject(any(DeleteObjectRequest.class));
    }

    @Test
    void confirmUploadSizeMismatchArchivesPendingAsset() {
        when(directwerkConfig.isStorageEnabled()).thenReturn(true);
        when(directwerkConfig.storage()).thenReturn(storageProps());
        when(tenantRepository.requireById(10L)).thenReturn(tenant);

        MediaAsset pending = new MediaAsset();
        pending.setId(55L);
        pending.setTenant(tenant);
        pending.setS3Key("alpha-show-a/staging/sess/episode.mp3");
        pending.setVisibility(AssetVisibility.PRIVATE);
        pending.setScope(AssetScope.CONTENT);
        pending.setAssetType(AssetType.AUDIO);
        pending.setStatus(AssetStatus.PENDING);
        pending.setMimeType("audio/mpeg");
        pending.setSizeBytes(2048L);
        pending.setOriginalFilename("episode.mp3");
        when(mediaAssetRepository.findById(55L)).thenReturn(Optional.of(pending));
        when(mediaAssetRepository.findByIdForUpdate(55L)).thenReturn(Optional.of(pending));
        when(mediaAssetRepository.saveAndFlush(any(MediaAsset.class))).thenAnswer(inv -> inv.getArgument(0));
        when(s3Client.headObject(any(HeadObjectRequest.class))).thenReturn(
                HeadObjectResponse.builder().contentLength(4096L).contentType("audio/mpeg").build());

        assertThatThrownBy(() -> uploadService.confirmUpload(new UploadApi.ConfirmUploadCommand(55L)))
                .isInstanceOf(UploadValidationException.class);

        // Issue #304: the rejected staging object is deleted AND its PENDING row archived,
        // so no unreachable "pending upload" survives the staging sweep.
        assertThat(pending.getStatus()).isEqualTo(AssetStatus.ARCHIVED);
        verify(s3Client).deleteObject(any(DeleteObjectRequest.class));
    }

    @Test
    void confirmUploadStoresChecksumFromHeadNotEtag() {
        when(directwerkConfig.isStorageEnabled()).thenReturn(true);
        when(directwerkConfig.storage()).thenReturn(storageProps());
        when(tenantRepository.requireById(10L)).thenReturn(tenant);

        MediaAsset pending = new MediaAsset();
        pending.setId(55L);
        pending.setTenant(tenant);
        pending.setS3Key("alpha-show-a/staging/sess/episode.mp3");
        pending.setVisibility(AssetVisibility.PRIVATE);
        pending.setScope(AssetScope.CONTENT);
        pending.setAssetType(AssetType.AUDIO);
        pending.setStatus(AssetStatus.PENDING);
        pending.setMimeType("audio/mpeg");
        pending.setSizeBytes(2048L);
        pending.setOriginalFilename("episode.mp3");
        when(mediaAssetRepository.findById(55L)).thenReturn(Optional.of(pending));
        when(mediaAssetRepository.findByIdForUpdate(55L)).thenReturn(Optional.of(pending));
        when(mediaAssetRepository.saveAndFlush(any(MediaAsset.class))).thenAnswer(inv -> inv.getArgument(0));
        when(s3Client.headObject(any(HeadObjectRequest.class))).thenReturn(
                HeadObjectResponse.builder()
                        .contentLength(2048L)
                        .contentType("audio/mpeg")
                        .eTag("\"not-a-sha256\"")
                        .checksumSHA256("Zm9vYmFy")
                        .build());

        uploadService.confirmUpload(new UploadApi.ConfirmUploadCommand(55L));

        // Issue #364: the column holds the real SHA-256 the SDK exposes, never the ETag.
        assertThat(pending.getChecksumSha256()).isEqualTo("Zm9vYmFy");
    }

    private static DirectwerkProperties.Storage storageProps() {
        return new DirectwerkProperties.Storage(
                true,
                "bunny",
                "de",
                "directwerk-dev",
                "https://de-s3.storage.bunnycdn.com",
                true,
                "zone",
                "password",
                "https://cdn.example.test",
                null,
                null,
                Duration.ofMinutes(15),
                Duration.ofHours(1),
                Duration.ofHours(24),
                24,
                3600000L,
                null,
                null
        );
    }

    @Test
    void createUploadUrlRecordsCreatorFromContext() throws Exception {
        when(directwerkConfig.isStorageEnabled()).thenReturn(true);
        when(directwerkConfig.storage()).thenReturn(storageProps());
        when(tenantRepository.requireById(10L)).thenReturn(tenant);
        when(mediaAssetRepository.saveAndFlush(any(MediaAsset.class))).thenAnswer(invocation -> {
            MediaAsset asset = invocation.getArgument(0);
            asset.setId(1001L);
            return asset;
        });
        when(presignedPut.url()).thenReturn(URI.create("https://s3.example/put").toURL());
        when(s3Presigner.presignPutObject(any(PutObjectPresignRequest.class))).thenReturn(presignedPut);
        authenticate(10L, 5L, Role.EDITOR);

        uploadService.createUploadUrl(new UploadApi.CreateUploadUrlCommand(
                "episode.mp3",
                "audio/mpeg",
                2048,
                AssetType.AUDIO,
                AssetVisibility.PRIVATE,
                AssetScope.CONTENT,
                null,
                null,
                null
        ));

        ArgumentCaptor<MediaAsset> assetCaptor = ArgumentCaptor.forClass(MediaAsset.class);
        verify(mediaAssetRepository).saveAndFlush(assetCaptor.capture());
        assertThat(assetCaptor.getValue().getCreatedBy()).isEqualTo(5L);
    }

    @Test
    void createUploadUrlRejectsForeignOwnerUserId() {
        when(directwerkConfig.isStorageEnabled()).thenReturn(true);
        when(directwerkConfig.storage()).thenReturn(storageProps());
        when(tenantRepository.requireById(10L)).thenReturn(tenant);
        authenticate(10L, 5L, Role.EDITOR);

        // Regression: an editor must not mint USER-scoped assets owned by
        // another user (would plant files into the victim's private library).
        assertThatThrownBy(() -> uploadService.createUploadUrl(new UploadApi.CreateUploadUrlCommand(
                "notes.pdf",
                "application/pdf",
                1024,
                AssetType.DOCUMENT,
                AssetVisibility.PRIVATE,
                AssetScope.USER,
                null,
                6L,
                null
        )))
                .isInstanceOf(UploadValidationException.class)
                .hasMessageContaining("ownerUserId");
        verify(mediaAssetRepository, never()).saveAndFlush(any(MediaAsset.class));
    }

    @Test
    void createUploadUrlRejectsUnknownEpisodeId() {
        when(directwerkConfig.isStorageEnabled()).thenReturn(true);
        when(directwerkConfig.storage()).thenReturn(storageProps());
        when(tenantRepository.requireById(10L)).thenReturn(tenant);
        authenticate(10L, 5L, Role.EDITOR);

        // Regression: caller-supplied episodeId must resolve to an episode of
        // the current tenant — no validator available here, so fail closed.
        assertThatThrownBy(() -> uploadService.createUploadUrl(new UploadApi.CreateUploadUrlCommand(
                "episode.mp3",
                "audio/mpeg",
                2048,
                AssetType.AUDIO,
                AssetVisibility.PRIVATE,
                AssetScope.CONTENT,
                999L,
                null,
                null
        )))
                .isInstanceOf(UploadValidationException.class)
                .hasMessageContaining("Unknown episode");
        verify(mediaAssetRepository, never()).saveAndFlush(any(MediaAsset.class));
    }

    @Test
    void createUploadUrlDeniedWithDenyCreateOverride() {
        when(directwerkConfig.isStorageEnabled()).thenReturn(true);
        when(directwerkConfig.storage()).thenReturn(storageProps());
        when(overrideRepository.findByTenantIdAndUserId(10L, 5L)).thenReturn(List.of(
                override(ContentEntityType.MEDIA_ASSET, ContentOperation.CREATE, RestrictionScope.DENY)));
        authenticate(10L, 5L, Role.EDITOR);

        assertThatThrownBy(() -> uploadService.createUploadUrl(new UploadApi.CreateUploadUrlCommand(
                "episode.mp3",
                "audio/mpeg",
                2048,
                AssetType.AUDIO,
                AssetVisibility.PRIVATE,
                AssetScope.CONTENT,
                null,
                null,
                null
        ))).isInstanceOf(ContentAccessDeniedException.class);
        verify(mediaAssetRepository, never()).saveAndFlush(any(MediaAsset.class));
    }

    @Test
    void confirmUploadDeniedWithDenyUpdateOverride() {
        when(directwerkConfig.isStorageEnabled()).thenReturn(true);
        when(directwerkConfig.storage()).thenReturn(storageProps());
        when(tenantRepository.requireById(10L)).thenReturn(tenant);

        MediaAsset pending = new MediaAsset();
        pending.setId(55L);
        pending.setTenant(tenant);
        pending.setS3Key("alpha-show-a/staging/sess/episode.mp3");
        pending.setStatus(AssetStatus.PENDING);
        pending.setCreatedBy(7L);
        when(mediaAssetRepository.findById(55L)).thenReturn(Optional.of(pending));

        when(overrideRepository.findByTenantIdAndUserId(10L, 5L)).thenReturn(List.of(
                override(ContentEntityType.MEDIA_ASSET, ContentOperation.UPDATE, RestrictionScope.DENY)));
        authenticate(10L, 5L, Role.EDITOR);

        assertThatThrownBy(() -> uploadService.confirmUpload(new UploadApi.ConfirmUploadCommand(55L)))
                .isInstanceOf(ContentAccessDeniedException.class);
        // Denied before any S3 or state work.
        verify(s3Client, never()).headObject(any(HeadObjectRequest.class));
        verify(mediaAssetRepository, never()).saveAndFlush(any(MediaAsset.class));
    }

    private static void authenticate(Long tenantId, Long userId, Role... roles) {
        java.util.List<org.springframework.security.core.authority.SimpleGrantedAuthority> authorities =
                java.util.Arrays.stream(roles)
                        .map(role -> new org.springframework.security.core.authority.SimpleGrantedAuthority(
                                "ROLE_" + role.name()))
                        .toList();
        DirectwerkUserPrincipal principal = new DirectwerkUserPrincipal(
                userId, "user@example.com", "hash", tenantId, authorities);
        org.springframework.security.core.context.SecurityContextHolder.getContext().setAuthentication(
                new org.springframework.security.authentication.UsernamePasswordAuthenticationToken(
                        principal, null, authorities));
    }

}
