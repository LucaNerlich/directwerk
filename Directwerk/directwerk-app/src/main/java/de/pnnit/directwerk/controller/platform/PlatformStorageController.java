package de.pnnit.directwerk.controller.platform;

import de.pnnit.directwerk.api.response.Response;
import de.pnnit.directwerk.config.DirectwerkConfig;
import de.pnnit.directwerk.modules.digital.job.MediaJobQueueNames;
import de.pnnit.directwerk.modules.digital.job.MediaOrphanCleanupJobPayload;
import de.pnnit.directwerk.modules.digital.storage.StorageConfigs;
import de.pnnit.directwerk.modules.queue.JobEnqueueMetadata;
import de.pnnit.directwerk.modules.queue.QueueJob;
import de.pnnit.directwerk.modules.queue.QueueService;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.responses.ApiResponses;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.databind.ObjectMapper;

/**
 * Platform-admin storage maintenance. The cleanup endpoint only enqueues the scan job; the worker
 * inspects every tenant's object-storage prefixes and removes unreferenced media objects.
 */
@RestController
@Validated
@PreAuthorize("hasRole('PLATFORM_ADMIN')")
@RequestMapping("/api/v1/platform/storage")
public class PlatformStorageController {

    private final QueueService queueService;
    private final ObjectMapper objectMapper;
    private final DirectwerkConfig directwerkConfig;

    public PlatformStorageController(
            QueueService queueService,
            ObjectMapper objectMapper,
            DirectwerkConfig directwerkConfig
    ) {
        this.queueService = queueService;
        this.objectMapper = objectMapper;
        this.directwerkConfig = directwerkConfig;
    }

    @ApiResponses({
            @ApiResponse(responseCode = "202", description = "Storage cleanup job queued"),
            @ApiResponse(responseCode = "503", description = "Object storage is disabled or not configured")
    })
    @PostMapping("/cleanup")
    ResponseEntity<Response<StorageCleanupQueuedView>> cleanupOrphans() {
        StorageConfigs.requireEnabled(directwerkConfig);
        QueueJob job = queueService.enqueue(
                MediaJobQueueNames.MEDIA_ORPHAN_CLEANUP,
                objectMapper.valueToTree(new MediaOrphanCleanupJobPayload()),
                0,
                null,
                null,
                JobEnqueueMetadata.empty()
        );
        return ResponseEntity.status(HttpStatus.ACCEPTED).body(
                Response.accepted(new StorageCleanupQueuedView(job.id().toString()))
        );
    }

    public record StorageCleanupQueuedView(String jobId) {
    }
}
