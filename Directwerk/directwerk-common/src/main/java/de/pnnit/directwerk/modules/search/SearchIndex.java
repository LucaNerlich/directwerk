package de.pnnit.directwerk.modules.search;

/**
 * Port for keeping the tenant search index aligned with published content.
 * The table itself is only read through the filtered public endpoint.
 */
public interface SearchIndex {

    void sync(SearchIndexDraft draft);

    void remove(long tenantId, String kind, long sourceId);
}
