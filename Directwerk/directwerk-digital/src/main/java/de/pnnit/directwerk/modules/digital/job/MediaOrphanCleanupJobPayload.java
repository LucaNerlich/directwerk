package de.pnnit.directwerk.modules.digital.job;

/**
 * Payload for {@link MediaJobQueueNames#MEDIA_ORPHAN_CLEANUP}. The scan has no tenant scope;
 * every tenant prefix in the bucket is inspected.
 */
public record MediaOrphanCleanupJobPayload() {
}
