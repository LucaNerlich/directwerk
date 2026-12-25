package de.pnnit.directwerk.controller.podcast;

import de.pnnit.directwerk.api.dto.ContentTextLimits;
import de.pnnit.directwerk.api.response.Response;
import de.pnnit.directwerk.job.SeriesPurgeJobPayload;
import de.pnnit.directwerk.modules.content.LifecycleAction;
import de.pnnit.directwerk.modules.content.PublicationActions;
import de.pnnit.directwerk.modules.core.RequiresModule;
import de.pnnit.directwerk.modules.core.util.FeedUrls;
import de.pnnit.directwerk.modules.core.util.PublicUrlBuilder;
import de.pnnit.directwerk.modules.core.util.SlugNormalizer;
import de.pnnit.directwerk.modules.podcast.PodcastModule;
import de.pnnit.directwerk.modules.podcast.PodcastRssModule;
import de.pnnit.directwerk.modules.podcast.entity.PodcastSeries;
import de.pnnit.directwerk.modules.podcast.entity.SeriesStatus;
import de.pnnit.directwerk.modules.podcast.service.RssFeedSnapshotService;
import de.pnnit.directwerk.modules.podcast.service.SeriesPurgeService;
import de.pnnit.directwerk.modules.podcast.service.SeriesPurgeService.PurgedAsset;
import de.pnnit.directwerk.modules.podcast.service.SeriesPurgeService.SeriesPurgePreview;
import de.pnnit.directwerk.modules.podcast.service.SeriesService;
import de.pnnit.directwerk.modules.queue.JobEnqueueMetadata;
import de.pnnit.directwerk.modules.queue.QueueJob;
import de.pnnit.directwerk.modules.queue.QueueNames;
import de.pnnit.directwerk.modules.queue.QueueService;
import de.pnnit.directwerk.multitenancy.TenantContext;
import de.pnnit.directwerk.security.DirectwerkUserPrincipal;
import de.pnnit.directwerk.security.SecurityUtils;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.responses.ApiResponses;
import tools.jackson.databind.ObjectMapper;

@RestController
@RequiresModule(PodcastModule.KEY)
@PreAuthorize("hasAnyRole('EDITOR', 'TENANT_ADMIN')")
@RequestMapping("/api/v1/series")
public class SeriesController {

    private final SeriesService seriesService;
    private final SeriesPurgeService seriesPurgeService;
    private final RssFeedSnapshotService rssFeedSnapshotService;
    private final QueueService queueService;
    private final ObjectMapper objectMapper;

    public SeriesController(
            SeriesService seriesService,
            SeriesPurgeService seriesPurgeService,
            RssFeedSnapshotService rssFeedSnapshotService,
            QueueService queueService,
            ObjectMapper objectMapper
    ) {
        this.seriesService = seriesService;
        this.seriesPurgeService = seriesPurgeService;
        this.rssFeedSnapshotService = rssFeedSnapshotService;
        this.queueService = queueService;
        this.objectMapper = objectMapper;
    }

    /**
     * Lists the series available to the current tenant.
     *
     * @param request the HTTP request used to determine the public RSS URL origin
     * @return the tenant's series, including RSS URLs when the RSS module is enabled
     */
    @GetMapping
    ResponseEntity<Response<List<SeriesView>>> listSeries(
            @RequestParam(defaultValue = "100") @Min(1) @Max(500) int limit,
            @RequestParam(defaultValue = "0") @Min(0) int offset,
            HttpServletRequest request
    ) {
        Long tenantId = TenantContext.requireTenantId();
        final String tenantSlug = rssTenantSlug(tenantId);
        final String rssOrigin = tenantSlug == null ? null : rssOrigin(request);
        List<SeriesView> series = seriesService.listSeries(tenantId, false, limit, offset).stream()
                .map(item -> toView(item, rssOrigin, tenantSlug))
                .toList();
        return ResponseEntity.ok(Response.ok(series));
    }

    /**
     * Retrieves a tenant-scoped podcast series and its API view.
     *
     * @param seriesId the identifier of the series to retrieve
     * @return the requested series view
     */
    @GetMapping("/{seriesId}")
    ResponseEntity<Response<SeriesView>> getSeries(@PathVariable Long seriesId, HttpServletRequest request) {
        Long tenantId = TenantContext.requireTenantId();
        String tenantSlug = rssTenantSlug(tenantId);
        String rssOrigin = tenantSlug == null ? null : rssOrigin(request);
        return ResponseEntity.ok(
                Response.ok(toView(seriesService.requireSeries(tenantId, seriesId), rssOrigin, tenantSlug))
        );
    }

    /**
     * Creates a podcast series for the current tenant.
     *
     * @param request     the series details to create
     * @param httpRequest the request used to build the RSS feed URL
     * @return the created series, or a conflict response when its slug already exists
     */
    @ApiResponse(responseCode = "201", description = "Created")
    @PostMapping
    ResponseEntity<Response<SeriesView>> createSeries(
            @Valid @RequestBody CreateSeriesRequest request,
            HttpServletRequest httpRequest
    ) {
        Long tenantId = TenantContext.requireTenantId();
                PodcastSeries series = seriesService.createSeries(
                tenantId,
                request.slug(),
                request.title(),
                request.description(),
                request.coverAssetId(),
                request.language(),
                request.itunesCategory(),
                request.itunesExplicit(),
                request.defaultRequiredLevelSortOrder()
        );
        String tenantSlug = rssTenantSlug(tenantId);
        String rssOrigin = tenantSlug == null ? null : rssOrigin(httpRequest);
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(Response.created(toView(series, rssOrigin, tenantSlug)));
    }

    @Operation(
            summary = "Preview a series purge",
            description = "Counts episodes, series-scoped access rules, and media that a purge would "
                    + "wipe versus keep because other content still references it."
    )
    @GetMapping("/{seriesId}/purge")
    ResponseEntity<Response<SeriesPurgePreviewView>> previewPurge(@PathVariable Long seriesId) {
        Long tenantId = TenantContext.requireTenantId();
        return ResponseEntity.ok(Response.ok(toPreviewView(seriesPurgeService.preview(tenantId, seriesId))));
    }

    @Operation(
            summary = "Purge a series",
            description = "Queues a background job that hard-deletes the series, its episodes, "
                    + "series-scoped access rules, and media that become unreferenced. Shared media "
                    + "is kept. Requires confirmSlug to match the series slug. Soft unpublish stays "
                    + "available separately."
    )
    @ApiResponses({
            @ApiResponse(responseCode = "202", description = "Purge queued"),
            @ApiResponse(responseCode = "400", description = "confirmSlug missing or does not match (SERIES_PURGE_CONFIRM_MISMATCH)"),
            @ApiResponse(responseCode = "404", description = "Unknown id, or id belongs to another tenant (SERIES_NOT_FOUND)")
    })
    @PostMapping("/{seriesId}/purge")
    ResponseEntity<Response<SeriesPurgeQueuedView>> purgeSeries(
            @PathVariable Long seriesId,
            @Valid @RequestBody PurgeSeriesRequest request,
            @AuthenticationPrincipal DirectwerkUserPrincipal principal
    ) {
        Long tenantId = TenantContext.requireTenantId();
        DirectwerkUserPrincipal user = SecurityUtils.requireTenantPrincipal(principal);
        seriesPurgeService.validatePurge(tenantId, seriesId, request.confirmSlug());
        SeriesPurgeJobPayload payload = new SeriesPurgeJobPayload(
                seriesId,
                request.confirmSlug().trim(),
                user.userId()
        );
        QueueJob job = queueService.enqueue(
                QueueNames.PODCAST_SERIES_PURGE,
                objectMapper.valueToTree(payload),
                0,
                null,
                null,
                new JobEnqueueMetadata(tenantId, "podcast-series-purge-" + seriesId, null)
        );
        return ResponseEntity.status(HttpStatus.ACCEPTED).body(
                Response.accepted(new SeriesPurgeQueuedView(job.id().toString(), seriesId))
        );
    }

    @PutMapping("/{seriesId}")
    ResponseEntity<Response<SeriesView>> updateSeries(
            @PathVariable Long seriesId,
            @Valid @RequestBody UpdateSeriesRequest request,
            HttpServletRequest httpRequest
    ) {
        Long tenantId = TenantContext.requireTenantId();
                PodcastSeries series = seriesService.updateSeries(
                tenantId,
                seriesId,
                request.slug(),
                request.title(),
                request.description(),
                request.coverAssetId(),
                request.language(),
                request.itunesCategory(),
                request.itunesExplicit(),
                request.defaultRequiredLevelSortOrder(),
                request.status()
        );
        String tenantSlug = rssTenantSlug(tenantId);
        String rssOrigin = tenantSlug == null ? null : rssOrigin(httpRequest);
        return ResponseEntity.ok(Response.ok(toView(series, rssOrigin, tenantSlug)));
    }

    private static String rssOrigin(HttpServletRequest request) {
        return PublicUrlBuilder.baseUrl(request.getScheme(), request.getServerName(), request.getServerPort());
    }

    private String rssTenantSlug(Long tenantId) {
        return rssFeedSnapshotService.publicRssTenantSlug(tenantId).orElse(null);
    }

    private SeriesView toView(PodcastSeries series, String rssOrigin, String tenantSlug) {
        String rssUrl = null;
        if (rssOrigin != null && tenantSlug != null) {
            rssUrl = FeedUrls.seriesFeed(rssOrigin, tenantSlug, series.getSlug());
        }
        return new SeriesView(
                series.getId(),
                series.getSlug(),
                series.getTitle(),
                series.getDescription(),
                series.getCoverAsset() != null ? series.getCoverAsset().getId() : null,
                series.getLanguage(),
                series.getItunesCategory(),
                series.isItunesExplicit(),
                series.getDefaultRequiredLevelSortOrder(),
                series.getStatus().name(),
                rssUrl,
                series.getCreatedBy(),
                series.getCreatedAt(),
                series.getUpdatedAt(),
                PublicationActions.forSeries(series.getStatus().phase())
        );
    }

    public record PurgeSeriesRequest(@NotBlank @Size(max = 64) String confirmSlug) {
    }

    public record SeriesPurgeAssetView(Long id, String filename) {
    }

    public record SeriesPurgePreviewView(
            Long seriesId,
            String slug,
            String title,
            String status,
            int episodeCount,
            int accessRuleCount,
            List<SeriesPurgeAssetView> assetsToDelete,
            List<SeriesPurgeAssetView> assetsRetained
    ) {
    }

    public record SeriesPurgeQueuedView(
            String jobId,
            Long seriesId
    ) {
    }

    private static SeriesPurgePreviewView toPreviewView(SeriesPurgePreview preview) {
        return new SeriesPurgePreviewView(
                preview.seriesId(),
                preview.slug(),
                preview.title(),
                preview.status(),
                preview.episodeCount(),
                preview.accessRuleCount(),
                preview.assetsToDelete().stream().map(SeriesController::toAssetView).toList(),
                preview.assetsRetained().stream().map(SeriesController::toAssetView).toList()
        );
    }

    private static SeriesPurgeAssetView toAssetView(PurgedAsset asset) {
        return new SeriesPurgeAssetView(asset.id(), asset.filename());
    }

    public record CreateSeriesRequest(
            @NotBlank
            @Pattern(regexp = SlugNormalizer.SLUG_REGEX)
            String slug,
            @NotBlank @Size(max = 255) String title,
            @Size(max = ContentTextLimits.DESCRIPTION_MAX) String description,
            @Min(1) Long coverAssetId,
            @Size(max = 8) String language,
            @Size(max = 128) String itunesCategory,
            Boolean itunesExplicit,
            @Min(0) Integer defaultRequiredLevelSortOrder
    ) {
    }

    public record UpdateSeriesRequest(
            @Pattern(regexp = SlugNormalizer.SLUG_REGEX)
            String slug,
            @Size(max = 255) String title,
            @Size(max = ContentTextLimits.DESCRIPTION_MAX) String description,
            @Min(1) Long coverAssetId,
            @Size(max = 8) String language,
            @Size(max = 128) String itunesCategory,
            Boolean itunesExplicit,
            @Min(0) Integer defaultRequiredLevelSortOrder,
            SeriesStatus status
    ) {
    }

    public record SeriesView(
            Long id,
            String slug,
            String title,
            String description,
            Long coverAssetId,
            String language,
            String itunesCategory,
            boolean itunesExplicit,
            Integer defaultRequiredLevelSortOrder,
            String status,
            String rssUrl,
            Long createdBy,
            Instant createdAt,
            Instant updatedAt,
            List<LifecycleAction> availableActions
    ) {
    }
}
