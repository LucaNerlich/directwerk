package de.pnnit.directwerk.search;

import static org.assertj.core.api.Assertions.assertThat;

import de.pnnit.directwerk.modules.core.entity.Tenant;
import de.pnnit.directwerk.modules.core.entity.TenantStatus;
import de.pnnit.directwerk.modules.search.SearchKinds;
import java.time.Instant;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import org.springframework.boot.jpa.test.autoconfigure.TestEntityManager;
import org.springframework.data.domain.PageRequest;
import org.springframework.test.context.ActiveProfiles;

/** Issue #1441: disabled kinds must be filtered by the query, not by a caller re-filter. */
@DataJpaTest
@ActiveProfiles("test")
class SearchDocumentRepositoryTest {

    @Autowired
    private SearchDocumentRepository repository;

    @Autowired
    private TestEntityManager entityManager;

    @Test
    void kindInMatchesOnlyTheRequestedKindsAcrossAllKinds() {
        Instant now = Instant.parse("2026-01-01T00:00:00Z");
        Tenant tenant = new Tenant();
        tenant.setName("Alpha");
        tenant.setSlug("alpha");
        tenant.setStatus(TenantStatus.ACTIVE);
        tenant.setCreatedAt(now);
        tenant.setUpdatedAt(now);
        entityManager.persist(tenant);
        for (String kind : List.of(
                SearchKinds.ARTICLE,
                SearchKinds.EPISODE,
                SearchKinds.PRODUCT,
                SearchKinds.NEWSLETTER_LIST)) {
            persist(tenant, kind, kind.hashCode() & 0xffffL);
        }
        entityManager.flush();
        entityManager.clear();

        List<SearchDocument> found = repository.findByTenant_IdAndKindInOrderByIdDesc(
                tenant.getId(),
                List.of(SearchKinds.ARTICLE, SearchKinds.EPISODE),
                PageRequest.of(0, 10));

        assertThat(found).extracting(SearchDocument::getKind)
                .containsExactlyInAnyOrder(SearchKinds.ARTICLE, SearchKinds.EPISODE);
    }

    private void persist(Tenant tenant, String kind, long sourceId) {
        SearchDocument document = new SearchDocument();
        document.setTenant(tenant);
        document.setKind(kind);
        document.setSourceId(sourceId);
        document.setTitle(kind + " title");
        document.setSlug(kind.toLowerCase());
        document.setPlainText("text");
        document.setExcerpt("text");
        document.setHrefPath("/" + kind.toLowerCase());
        document.setAccess("PUBLIC");
        Instant now = Instant.parse("2026-01-01T00:00:00Z");
        document.setCreatedAt(now);
        document.setUpdatedAt(now);
        entityManager.persist(document);
    }
}
