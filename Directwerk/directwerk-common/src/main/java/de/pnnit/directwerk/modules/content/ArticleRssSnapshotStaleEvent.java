package de.pnnit.directwerk.modules.content;

/**
 * Article-only RSS snapshot invalidation. Category activation affects custom article feeds only;
 * a tenant-wide {@link TenantRssSnapshotStaleEvent} would also rebuild every podcast and
 * subscriber snapshot for no reason (#1401 review).
 */
public record ArticleRssSnapshotStaleEvent(Long tenantId) {
}
