package de.pnnit.directwerk.modules.digital.job;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import de.pnnit.directwerk.config.DirectwerkConfig;
import de.pnnit.directwerk.config.DirectwerkProperties;
import de.pnnit.directwerk.modules.core.entity.Tenant;
import de.pnnit.directwerk.modules.core.repository.TenantRepository;
import de.pnnit.directwerk.modules.digital.storage.BunnyCdnPurgeClient;
import de.pnnit.directwerk.modules.digital.repository.MediaAssetRepository;
import de.pnnit.directwerk.modules.digital.storage.S3BulkObjectDeleter;
import de.pnnit.directwerk.modules.digital.storage.S3PublicUrlBuilder;
import java.net.URL;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.services.s3.model.ListObjectsV2Request;
import software.amazon.awssdk.services.s3.model.ListObjectsV2Response;
import software.amazon.awssdk.services.s3.model.S3Exception;
import software.amazon.awssdk.services.s3.model.S3Object;

@ExtendWith(MockitoExtension.class)
class MediaOrphanCleanupServiceTest {

    private static final String BUCKET = "directwerk-test";

    @Mock
    private S3Client s3Client;
    @Mock
    private S3BulkObjectDeleter bulkObjectDeleter;
    @Mock
    private DirectwerkConfig directwerkConfig;
    @Mock
    private TenantRepository tenantRepository;
    @Mock
    private MediaAssetRepository mediaAssetRepository;
    @Mock
    private BunnyCdnPurgeClient cdnPurgeClient;

    private final S3PublicUrlBuilder publicUrlBuilder =
            new S3PublicUrlBuilder("https://cdn.example.test");
    private MediaOrphanCleanupService service;
    private Tenant alpha;

    @BeforeEach
    void setUp() {
        service = new MediaOrphanCleanupService(
                s3Client,
                bulkObjectDeleter,
                directwerkConfig,
                tenantRepository,
                mediaAssetRepository,
                publicUrlBuilder,
                cdnPurgeClient
        );
        alpha = tenant(10L, "alpha");
        lenient().when(directwerkConfig.isStorageEnabled()).thenReturn(true);
        lenient().when(directwerkConfig.storage()).thenReturn(storageProps());
        lenient().when(bulkObjectDeleter.deleteQuietly(any(), any())).thenAnswer(invocation -> {
            Collection<?> keys = invocation.getArgument(1);
            return List.copyOf(keys);
        });
    }

    @Test
    void deletesOldUnreferencedMediaAndPurgesOnlyPublicKeys() throws Exception {
        Instant old = Instant.now().minus(2, ChronoUnit.HOURS);
        Instant fresh = Instant.now();
        when(tenantRepository.findAll()).thenReturn(List.of(alpha));
        when(mediaAssetRepository.findLiveS3KeysByTenantId(10L))
                .thenReturn(List.of("alpha/private/audio/asset-1_ref.mp3"));
        when(s3Client.listObjectsV2(any(ListObjectsV2Request.class))).thenAnswer(invocation -> {
            ListObjectsV2Request request = invocation.getArgument(0);
            if (request.prefix().equals("alpha/public/")) {
                return response(
                        object("alpha/public/audio/asset-2_orphan.mp3", old, 100L),
                        object("alpha/public/rss/podcast.xml", old, 10L),
                        object("alpha/public/audio/", old, 0L),
                        object("alpha/public/audio/asset-3_fresh.mp3", fresh, 100L)
                );
            }
            return response(
                    object("alpha/private/audio/asset-1_ref.mp3", old, 100L),
                    object("alpha/private/audio/asset-4_orphan.mp3", old, 100L),
                    object("alpha/private/audio/", old, 0L),
                    object("alpha/private/audio/asset-5_fresh.mp3", fresh, 100L)
            );
        });

        MediaOrphanCleanupService.OrphanCleanupResult result = service.cleanup(() -> false);

        assertThat(result.tenantsScanned()).isEqualTo(1);
        assertThat(result.objectsScanned()).isEqualTo(8);
        assertThat(result.deletedObjects()).isEqualTo(2);
        assertThat(result.cdnPurges()).isEqualTo(1);
        assertThat(result.failedTenants()).isZero();

        @SuppressWarnings("unchecked")
        ArgumentCaptor<Collection<String>> keysCaptor = ArgumentCaptor.forClass(Collection.class);
        verify(bulkObjectDeleter, times(2)).deleteQuietly(eq(BUCKET), keysCaptor.capture());
        List<String> deletedKeys = keysCaptor.getAllValues().stream()
                .flatMap(Collection::stream)
                .toList();
        assertThat(deletedKeys).containsExactlyInAnyOrder(
                "alpha/public/audio/asset-2_orphan.mp3",
                "alpha/private/audio/asset-4_orphan.mp3"
        );
        verify(cdnPurgeClient).purgeUrl(
                new URL("https://cdn.example.test/alpha/public/audio/asset-2_orphan.mp3"));
        verify(cdnPurgeClient, never()).purgeUrl(
                new URL("https://cdn.example.test/alpha/private/audio/asset-4_orphan.mp3"));
    }

    @Test
    void followsContinuationTokensForEachPrefix() {
        Instant old = Instant.now().minus(2, ChronoUnit.HOURS);
        when(tenantRepository.findAll()).thenReturn(List.of(alpha));
        when(mediaAssetRepository.findLiveS3KeysByTenantId(10L)).thenReturn(List.of());
        when(s3Client.listObjectsV2(any(ListObjectsV2Request.class))).thenReturn(
                ListObjectsV2Response.builder()
                        .isTruncated(true)
                        .nextContinuationToken("token-1")
                        .contents(object("alpha/public/audio/page1.mp3", old, 100L))
                        .build(),
                response(object("alpha/public/audio/page2.mp3", old, 100L)),
                response()
        );

        service.cleanup(() -> false);

        ArgumentCaptor<ListObjectsV2Request> captor = ArgumentCaptor.forClass(ListObjectsV2Request.class);
        verify(s3Client, times(3)).listObjectsV2(captor.capture());
        assertThat(captor.getAllValues().get(1).continuationToken()).isEqualTo("token-1");
        verify(bulkObjectDeleter, times(2)).deleteQuietly(eq(BUCKET), any());
    }

    @Test
    void continuesAfterTenantFailureAndThrowsAtEnd() {
        Instant old = Instant.now().minus(2, ChronoUnit.HOURS);
        Tenant broken = tenant(1L, "broken");
        when(tenantRepository.findAll()).thenReturn(List.of(broken, alpha));
        when(mediaAssetRepository.findLiveS3KeysByTenantId(1L)).thenReturn(List.of());
        when(mediaAssetRepository.findLiveS3KeysByTenantId(10L)).thenReturn(List.of());
        when(s3Client.listObjectsV2(any(ListObjectsV2Request.class))).thenAnswer(invocation -> {
            ListObjectsV2Request request = invocation.getArgument(0);
            if (request.prefix().startsWith("broken/")) {
                throw S3Exception.builder().statusCode(503).message("unavailable").build();
            }
            if (request.prefix().equals("alpha/public/")) {
                return response(object("alpha/public/audio/orphan.mp3", old, 100L));
            }
            return response();
        });

        assertThatThrownBy(() -> service.cleanup(() -> false))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("failed for 1 tenant");

        ArgumentCaptor<Collection<String>> keysCaptor = ArgumentCaptor.forClass(Collection.class);
        verify(bulkObjectDeleter).deleteQuietly(eq(BUCKET), keysCaptor.capture());
        assertThat(new ArrayList<>(keysCaptor.getValue()))
                .containsExactly("alpha/public/audio/orphan.mp3");
    }

    @Test
    void stopsWithoutScanningWhenCancelled() {
        when(tenantRepository.findAll()).thenReturn(List.of(alpha));

        MediaOrphanCleanupService.OrphanCleanupResult result = service.cleanup(() -> true);

        assertThat(result.tenantsScanned()).isZero();
        assertThat(result.deletedObjects()).isZero();
        verifyNoInteractions(s3Client, mediaAssetRepository, cdnPurgeClient, bulkObjectDeleter);
    }

    private static Tenant tenant(Long id, String slug) {
        Tenant tenant = new Tenant();
        tenant.setId(id);
        tenant.setSlug(slug);
        return tenant;
    }

    private static S3Object object(String key, Instant lastModified, Long size) {
        return S3Object.builder()
                .key(key)
                .lastModified(lastModified)
                .size(size)
                .build();
    }

    private static ListObjectsV2Response response(S3Object... objects) {
        return ListObjectsV2Response.builder()
                .isTruncated(false)
                .contents(objects)
                .build();
    }

    private static DirectwerkProperties.Storage storageProps() {
        return new DirectwerkProperties.Storage(
                true,
                "bunny",
                "de",
                BUCKET,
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
}
