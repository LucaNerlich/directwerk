package de.pnnit.directwerk.modules.queue;

/** Payload of a tenant-scoped refresh job. */
public record TenantRefreshJobPayload(Long tenantId) {
}
