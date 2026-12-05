package de.pnnit.directwerk.modules.content;

/**
 * Cross-module port for the canonical published-episode gate. The email module cannot see the
 * podcast entities, so it asks this port before fanning out a queued notification (#1409).
 */
public interface EpisodePublishStateApi {

    /** True when the episode and its series are both published for the tenant. */
    boolean isPublished(Long tenantId, Long episodeId);

    /** Clears a pre-enqueue notification claim so a republish can notify again. */
    void clearEmailNotificationClaim(Long tenantId, Long episodeId);
}
