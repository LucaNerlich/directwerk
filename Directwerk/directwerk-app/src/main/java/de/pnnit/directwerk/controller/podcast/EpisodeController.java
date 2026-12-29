package de.pnnit.directwerk.controller.podcast;

import de.pnnit.directwerk.api.dto.ContentNotifyPreviewView;
import de.pnnit.directwerk.api.dto.ContentTextLimits;
import de.pnnit.directwerk.api.dto.EpisodeView;
import de.pnnit.directwerk.api.PublicEpisodeViewMapper;
import de.pnnit.directwerk.api.dto.BulkDeleteView;
import de.pnnit.directwerk.api.dto.BulkIdsRequest;
import de.pnnit.directwerk.api.dto.BulkPublishRequest;
import de.pnnit.directwerk.api.dto.PublishOptionsRequest;
import de.pnnit.directwerk.api.dto.ReplaceCategoriesRequest;
import de.pnnit.directwerk.api.response.Response;
import de.pnnit.directwerk.controller.support.ContentEndpointSupport;
import de.pnnit.directwerk.modules.core.FeatureModuleKeys;
import de.pnnit.directwerk.modules.core.RequiresModule;
import de.pnnit.directwerk.modules.core.content.PublicationSort;
import de.pnnit.directwerk.modules.core.util.SlugNormalizer;
import de.pnnit.directwerk.modules.email.content.ContentNotifyStudioService;
import de.pnnit.directwerk.modules.digital.entity.AccessPolicy;
import de.pnnit.directwerk.modules.podcast.entity.Episode;
import de.pnnit.directwerk.modules.podcast.service.EpisodeService;
import de.pnnit.directwerk.modules.podcast.service.PublicationWorkflowService;
import de.pnnit.directwerk.multitenancy.TenantContext;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponses;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.util.List;
import java.util.Set;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequiresModule(FeatureModuleKeys.PODCAST)
@PreAuthorize("hasAnyRole('EDITOR', 'TENANT_ADMIN')")
@RequestMapping("/api/v1/episodes")
public class EpisodeController {

    private final EpisodeService episodeService;
    private final PublicationWorkflowService publicationWorkflowService;
    private final PublicEpisodeViewMapper publicEpisodeViewMapper;
    private final ContentNotifyStudioService contentNotifyStudioService;

    public EpisodeController(
            EpisodeService episodeService,
            PublicationWorkflowService publicationWorkflowService,
            PublicEpisodeViewMapper publicEpisodeViewMapper,
            ContentNotifyStudioService contentNotifyStudioService
    ) {
        this.episodeService = episodeService;
        this.publicationWorkflowService = publicationWorkflowService;
        this.publicEpisodeViewMapper = publicEpisodeViewMapper;
        this.contentNotifyStudioService = contentNotifyStudioService;
    }

    @GetMapping
    ResponseEntity<Response<List<EpisodeView>>> listEpisodes(
            @RequestParam(defaultValue = "100") @Min(1) @Max(500) int limit,
            @RequestParam(defaultValue = "0") @Min(0) int offset,
            @RequestParam(defaultValue = "CREATED") PublicationSort sort,
            @RequestParam(required = false) @Min(1) Long seriesId,
            @RequestParam(required = false) @Size(max = 200) String q,
            @RequestParam(defaultValue = "false") boolean summary
    ) {
        Long tenantId = TenantContext.requireTenantId();
        List<Episode> episodes = episodeService.listEpisodes(
                tenantId, seriesId, q, limit, offset, sort, summary);
        return summary
                ? ContentEndpointSupport.okList(episodes, publicEpisodeViewMapper::toSummaryView)
                : ContentEndpointSupport.okList(episodes, publicEpisodeViewMapper::toStudioView);
    }

    @GetMapping("/{episodeId}")
    ResponseEntity<Response<EpisodeView>> getEpisode(@PathVariable Long episodeId) {
        Long tenantId = TenantContext.requireTenantId();
        return ContentEndpointSupport.ok(episodeService.requireEpisode(tenantId, episodeId), publicEpisodeViewMapper::toStudioView);
    }

    @ApiResponse(responseCode = "201", description = "Created")
    @PostMapping
    ResponseEntity<Response<EpisodeView>> createDraft(@Valid @RequestBody CreateEpisodeRequest request) {
        Long tenantId = TenantContext.requireTenantId();
        Episode episode = episodeService.createDraft(
                tenantId,
                request.seriesId(),
                request.episodeNumber(),
                request.slug(),
                request.title(),
                request.description(),
                request.audioAssetId(),
                request.coverAssetId(),
                request.durationSeconds(),
                request.accessPolicy(),
                request.requiredLevelSortOrder(),
                request.formatIds(),
                request.categoryIds()
        );
        return ContentEndpointSupport.created(episode, publicEpisodeViewMapper::toStudioView);
    }

    @PutMapping("/{episodeId}")
    ResponseEntity<Response<EpisodeView>> updateDraft(
            @PathVariable Long episodeId,
            @Valid @RequestBody UpdateEpisodeRequest request
    ) {
        Long tenantId = TenantContext.requireTenantId();
        Episode episode = episodeService.updateDraft(
                tenantId,
                episodeId,
                request.episodeNumber(),
                request.slug(),
                request.title(),
                request.description(),
                request.coverAssetId(),
                request.durationSeconds(),
                request.accessPolicy(),
                request.requiredLevelSortOrder(),
                request.clearCoverAsset(),
                request.clearEpisodeNumber()
        );
        return ContentEndpointSupport.ok(episode, publicEpisodeViewMapper::toStudioView);
    }

    @PutMapping("/{episodeId}/formats")
    ResponseEntity<Response<EpisodeView>> replaceFormats(
            @PathVariable Long episodeId,
            @Valid @RequestBody ReplaceFormatsRequest request
    ) {
        Long tenantId = TenantContext.requireTenantId();
        return ContentEndpointSupport.ok(
                episodeService.replaceFormats(tenantId, episodeId, request.formatIds()),
                publicEpisodeViewMapper::toStudioView
        );
    }

    @PutMapping("/{episodeId}/categories")
    ResponseEntity<Response<EpisodeView>> replaceCategories(
            @PathVariable Long episodeId,
            @Valid @RequestBody ReplaceCategoriesRequest request
    ) {
        Long tenantId = TenantContext.requireTenantId();
        return ContentEndpointSupport.ok(
                episodeService.replaceCategories(tenantId, episodeId, request.categoryIds()),
                publicEpisodeViewMapper::toStudioView
        );
    }

    @PostMapping("/{episodeId}/audio")
    ResponseEntity<Response<EpisodeView>> attachAudio(
            @PathVariable Long episodeId,
            @Valid @RequestBody AttachAudioRequest request
    ) {
        Long tenantId = TenantContext.requireTenantId();
        return ContentEndpointSupport.ok(
                episodeService.attachAudio(tenantId, episodeId, request.audioAssetId()),
                publicEpisodeViewMapper::toStudioView
        );
    }

    @Operation(summary = "Demote the episode's audio to private",
            description = "Repairs an episode whose audio was uploaded as PUBLIC for a PAID show: "
                    + "the asset moves to the private prefix and stays attached to the same episode. "
                    + "Idempotent when the audio is already private; rejected for FREE episodes.")
    @ApiResponses({
            @ApiResponse(responseCode = "200", description = "Episode returned with private audio"),
            @ApiResponse(responseCode = "400", description = "FREE episode or missing audio (EPISODE_VALIDATION_FAILED)"),
            @ApiResponse(responseCode = "404", description = "Unknown episode (EPISODE_NOT_FOUND)")
    })
    @PostMapping("/{episodeId}/audio/demote")
    ResponseEntity<Response<EpisodeView>> demoteAudio(@PathVariable Long episodeId) {
        Long tenantId = TenantContext.requireTenantId();
        return ContentEndpointSupport.ok(
                episodeService.demoteAudio(tenantId, episodeId),
                publicEpisodeViewMapper::toStudioView
        );
    }

    @PutMapping("/{episodeId}/enclosure-enabled")
    ResponseEntity<Response<EpisodeView>> setEnclosureEnabled(
            @PathVariable Long episodeId,
            @Valid @RequestBody EnclosureEnabledRequest request
    ) {
        Long tenantId = TenantContext.requireTenantId();
        return ContentEndpointSupport.ok(
                episodeService.setEnclosureEnabled(tenantId, episodeId, request.enabled()),
                publicEpisodeViewMapper::toStudioView
        );
    }

    @Operation(summary = "Notify preview for an episode",
            description = "Estimated opted-in recipients, last email_notified_at, and content-notify job status. "
                    + "EMAIL_NOTIFY gated via notifyAvailable; used by studio publish checkbox.")
    @GetMapping("/{episodeId}/notify-preview")
    ResponseEntity<Response<ContentNotifyPreviewView>> notifyPreview(@PathVariable Long episodeId) {
        Long tenantId = TenantContext.requireTenantId();
        return ResponseEntity.ok(Response.ok(contentNotifyStudioService.previewEpisode(tenantId, episodeId)));
    }

    @Operation(summary = "Send or retry subscriber notification for a published episode",
            description = "Clears the one-shot claim when needed and enqueues content-notify. "
                    + "Per-recipient markers still suppress duplicate addresses. Rejects in-flight jobs.")
    @PostMapping("/{episodeId}/notify")
    ResponseEntity<Response<EpisodeView>> notifySubscribers(@PathVariable Long episodeId) {
        Long tenantId = TenantContext.requireTenantId();
        return ContentEndpointSupport.ok(
                contentNotifyStudioService.retryEpisode(tenantId, episodeId),
                publicEpisodeViewMapper::toStudioView
        );
    }

    @PostMapping("/{episodeId}/publish")
    ResponseEntity<Response<EpisodeView>> publish(
            @PathVariable Long episodeId,
            @RequestBody(required = false) PublishOptionsRequest request
    ) {
        Long tenantId = TenantContext.requireTenantId();
        return ContentEndpointSupport.publish(
                request,
                (notifySubscribers, publishedAt) -> publicationWorkflowService.publish(
                        tenantId, episodeId, notifySubscribers, publishedAt),
                publicEpisodeViewMapper::toStudioView
        );
    }

    @PostMapping("/{episodeId}/schedule")
    ResponseEntity<Response<EpisodeView>> schedule(
            @PathVariable Long episodeId,
            @Valid @RequestBody ScheduleEpisodeRequest request
    ) {
        Long tenantId = TenantContext.requireTenantId();
        Episode episode = publicationWorkflowService.schedule(
                tenantId,
                episodeId,
                request.scheduledAt(),
                Boolean.TRUE.equals(request.notifySubscribers())
        );
        return ContentEndpointSupport.ok(episode, publicEpisodeViewMapper::toStudioView);
    }

    @PostMapping("/{episodeId}/cancel-schedule")
    ResponseEntity<Response<EpisodeView>> cancelSchedule(@PathVariable Long episodeId) {
        Long tenantId = TenantContext.requireTenantId();
        return ContentEndpointSupport.ok(
                publicationWorkflowService.cancelSchedule(tenantId, episodeId),
                publicEpisodeViewMapper::toStudioView
        );
    }

    @PostMapping("/{episodeId}/unpublish")
    ResponseEntity<Response<EpisodeView>> unpublish(@PathVariable Long episodeId) {
        Long tenantId = TenantContext.requireTenantId();
        return ContentEndpointSupport.ok(
                publicationWorkflowService.unpublish(tenantId, episodeId),
                publicEpisodeViewMapper::toStudioView
        );
    }

    @PostMapping("/{episodeId}/archive")
    ResponseEntity<Response<EpisodeView>> archive(@PathVariable Long episodeId) {
        Long tenantId = TenantContext.requireTenantId();
        return ContentEndpointSupport.ok(
                publicationWorkflowService.archive(tenantId, episodeId),
                publicEpisodeViewMapper::toStudioView
        );
    }

    @PostMapping("/{episodeId}/unarchive")
    ResponseEntity<Response<EpisodeView>> unarchive(@PathVariable Long episodeId) {
        Long tenantId = TenantContext.requireTenantId();
        return ContentEndpointSupport.ok(
                publicationWorkflowService.unarchive(tenantId, episodeId),
                publicEpisodeViewMapper::toStudioView
        );
    }

    @Operation(
            summary = "Discard working draft",
            description = "Clears the draft-over-publish overlay on a PUBLISHED episode. "
                    + "Live columns stay unchanged; the public page and feeds are unaffected."
    )
    @PostMapping("/{episodeId}/discard-draft")
    ResponseEntity<Response<EpisodeView>> discardWorkingDraft(@PathVariable Long episodeId) {
        Long tenantId = TenantContext.requireTenantId();
        return ContentEndpointSupport.ok(
                publicationWorkflowService.discardWorkingDraft(tenantId, episodeId),
                publicEpisodeViewMapper::toStudioView
        );
    }

    @Operation(
            summary = "Publish multiple episodes",
            description = "Publishes every id in a single transaction with a single RSS refresh. "
                    + "Atomic: the first failure rolls back all changes. Duplicate ids are "
                    + "published once. Accepts 1-100 ids."
    )
    @ApiResponses({
            @ApiResponse(responseCode = "200", description = "All episodes published"),
            @ApiResponse(responseCode = "400", description = "Empty id list, or an episode failed validation (EPISODE_VALIDATION_FAILED)"),
            @ApiResponse(responseCode = "404", description = "Unknown id, or id belongs to another tenant (EPISODE_NOT_FOUND)"),
            @ApiResponse(responseCode = "409", description = "An episode is not publishable (PUBLICATION_INVALID_TRANSITION)")
    })
    @PostMapping("/bulk/publish")
    ResponseEntity<Response<List<EpisodeView>>> bulkPublish(@Valid @RequestBody BulkPublishRequest request) {
        Long tenantId = TenantContext.requireTenantId();
        return ContentEndpointSupport.okList(
                publicationWorkflowService.bulkPublish(
                        tenantId,
                        request.ids(),
                        ContentEndpointSupport.notifySubscribers(request.notifySubscribers()),
                        request.publishedAt()
                ),
                publicEpisodeViewMapper::toStudioView
        );
    }

    @Operation(
            summary = "Unpublish multiple episodes",
            description = "Unpublishes every id in a single transaction with a single RSS refresh. "
                    + "Atomic: the first failure rolls back all changes. Duplicate ids are "
                    + "unpublished once. Accepts 1-100 ids."
    )
    @ApiResponses({
            @ApiResponse(responseCode = "200", description = "All episodes unpublished"),
            @ApiResponse(responseCode = "400", description = "Empty id list (VALIDATION_ERROR)"),
            @ApiResponse(responseCode = "404", description = "Unknown id, or id belongs to another tenant (EPISODE_NOT_FOUND)"),
            @ApiResponse(responseCode = "409", description = "An episode is not published (PUBLICATION_INVALID_TRANSITION)")
    })
    @PostMapping("/bulk/unpublish")
    ResponseEntity<Response<List<EpisodeView>>> bulkUnpublish(@Valid @RequestBody BulkIdsRequest request) {
        Long tenantId = TenantContext.requireTenantId();
        return ContentEndpointSupport.okList(
                publicationWorkflowService.bulkUnpublish(tenantId, request.ids()),
                publicEpisodeViewMapper::toStudioView
        );
    }

    @Operation(
            summary = "Delete multiple episodes",
            description = "Deletes every id in a single transaction with at most one RSS refresh "
                    + "(only when a visible episode was deleted). Atomic: the first failure "
                    + "rolls back all deletes. Duplicate ids are deleted once. "
                    + "Accepts 1-100 ids."
    )
    @ApiResponses({
            @ApiResponse(responseCode = "200", description = "All episodes deleted"),
            @ApiResponse(responseCode = "400", description = "Empty id list (VALIDATION_ERROR)"),
            @ApiResponse(responseCode = "404", description = "Unknown id, or id belongs to another tenant (EPISODE_NOT_FOUND)")
    })
    @PostMapping("/bulk/delete")
    ResponseEntity<Response<BulkDeleteView>> bulkDelete(@Valid @RequestBody BulkIdsRequest request) {
        Long tenantId = TenantContext.requireTenantId();
        return ResponseEntity.ok(Response.ok(
                new BulkDeleteView(episodeService.bulkDelete(tenantId, request.ids()))
        ));
    }

    @Operation(
            summary = "Delete an episode",
            description = "Deletes an episode in any status. Media assets are detached, never deleted "
                    + "(S3 objects survive); format/category assignments are removed with the episode. "
                    + "Custom and subscriber feeds select by format/category at read time and never "
                    + "reference episode ids, so no feed rules need cleanup — feeds simply stop "
                    + "including the episode. Returns 204 with an empty body."
    )
    @ApiResponses({
            @ApiResponse(responseCode = "204", description = "Episode deleted"),
            @ApiResponse(responseCode = "404", description = "Unknown id, or id belongs to another tenant (EPISODE_NOT_FOUND)")
    })
    @DeleteMapping("/{episodeId}")
    ResponseEntity<Void> deleteEpisode(@PathVariable Long episodeId) {
        Long tenantId = TenantContext.requireTenantId();
        episodeService.deleteEpisode(tenantId, episodeId);
        return ResponseEntity.noContent().build();
    }

    public record CreateEpisodeRequest(
            @NotNull @Min(1) Long seriesId,
            @Min(1) Integer episodeNumber,
            @NotBlank
            @Pattern(regexp = SlugNormalizer.SLUG_REGEX)
            String slug,
            @NotBlank @Size(max = 255) String title,
            @Size(max = ContentTextLimits.DESCRIPTION_MAX) String description,
            @Min(1) Long audioAssetId,
            @Min(1) Long coverAssetId,
            @Min(1) Integer durationSeconds,
            AccessPolicy accessPolicy,
            @Min(0) Integer requiredLevelSortOrder,
            @Size(max = BulkIdsRequest.MAX_IDS) Set<@NotNull @Min(1) Long> formatIds,
            @Size(max = BulkIdsRequest.MAX_IDS) Set<@NotNull @Min(1) Long> categoryIds
    ) {
    }

    public record UpdateEpisodeRequest(
            @Min(1) Integer episodeNumber,
            @Pattern(regexp = SlugNormalizer.SLUG_REGEX)
            String slug,
            @Size(max = 255) String title,
            @Size(max = ContentTextLimits.DESCRIPTION_MAX) String description,
            @Min(1) Long coverAssetId,
            @Min(1) Integer durationSeconds,
            AccessPolicy accessPolicy,
            @Min(0) Integer requiredLevelSortOrder,
            Boolean clearCoverAsset,
            @Schema(description = "Remove the episode number; takes precedence over episodeNumber")
            Boolean clearEpisodeNumber
    ) {
    }

    public record ReplaceFormatsRequest(@NotNull @Size(max = BulkIdsRequest.MAX_IDS) Set<@NotNull @Min(1) Long> formatIds) {
    }

    public record AttachAudioRequest(@NotNull @Min(1) Long audioAssetId) {
    }

    public record EnclosureEnabledRequest(@NotNull Boolean enabled) {
    }

    public record ScheduleEpisodeRequest(
            @NotNull Instant scheduledAt,
            Boolean notifySubscribers
    ) {
    }
}
