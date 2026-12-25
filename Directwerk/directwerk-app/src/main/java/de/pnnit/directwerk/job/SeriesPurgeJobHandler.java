package de.pnnit.directwerk.job;

import de.pnnit.directwerk.modules.core.service.MembershipPermissionService;
import de.pnnit.directwerk.modules.podcast.exception.SeriesNotFoundException;
import de.pnnit.directwerk.modules.podcast.service.SeriesPurgeService;
import de.pnnit.directwerk.modules.queue.JobHandler;
import de.pnnit.directwerk.modules.queue.QueueJob;
import de.pnnit.directwerk.modules.queue.QueueNames;
import de.pnnit.directwerk.security.DirectwerkUserPrincipal;
import de.pnnit.directwerk.security.SecurityUtils;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.annotation.Lazy;
import org.springframework.stereotype.Component;
import tools.jackson.databind.ObjectMapper;

/**
 * Hard-deletes a series in the background and enqueues S3 delete jobs for its
 * unreferenced media. The HTTP path only validates and enqueues this job.
 */
@Component
public class SeriesPurgeJobHandler implements JobHandler {

    private static final Logger log = LoggerFactory.getLogger(SeriesPurgeJobHandler.class);

    private final ObjectMapper objectMapper;
    private final SeriesPurgeService seriesPurgeService;
    private final MembershipPermissionService permissionService;

    public SeriesPurgeJobHandler(
            ObjectMapper objectMapper,
            @Lazy SeriesPurgeService seriesPurgeService,
            MembershipPermissionService permissionService
    ) {
        this.objectMapper = objectMapper;
        this.seriesPurgeService = seriesPurgeService;
        this.permissionService = permissionService;
    }

    @Override
    public String queueName() {
        return QueueNames.PODCAST_SERIES_PURGE;
    }

    @Override
    public void handle(QueueJob job) {
        SeriesPurgeJobPayload payload = objectMapper.convertValue(job.payload(), SeriesPurgeJobPayload.class);
        if (payload == null || payload.seriesId() == null
                || payload.confirmSlug() == null || payload.confirmSlug().isBlank()) {
            throw new IllegalArgumentException("Invalid podcast-series-purge job payload");
        }
        DirectwerkUserPrincipal requester = permissionService
                .principalForMember(job.tenantId(), payload.requestedByUserId())
                .orElseThrow(() -> new IllegalStateException(
                        "Series purge requester is not an active member of tenant " + job.tenantId()
                                + " (userId=" + payload.requestedByUserId() + ")"));
        SecurityUtils.runAs(requester, () -> {
            try {
                SeriesPurgeService.SeriesPurgeResult result = seriesPurgeService.purge(
                        job.tenantId(), payload.seriesId(), payload.confirmSlug());
                log.info("Purged series id={} episodes={} deletedAssets={} retainedAssets={}",
                        result.seriesId(),
                        result.deletedEpisodeCount(),
                        result.deletedAssetIds().size(),
                        result.retainedAssetIds().size());
            } catch (SeriesNotFoundException ex) {
                log.info("Series {} already gone; purge job complete", payload.seriesId());
            }
        });
    }
}
