package de.pnnit.directwerk.modules.newsletter.repository;

import de.pnnit.directwerk.modules.core.entity.TenantStatus;
import de.pnnit.directwerk.modules.newsletter.entity.Article;
import de.pnnit.directwerk.modules.newsletter.entity.ArticleStatus;
import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface ArticleRepository extends JpaRepository<Article, Long> {

    /** Serializes the scheduled-publish re-check with a concurrent reschedule/edit. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select a from Article a where a.id = :id and a.tenant.id = :tenantId")
    Optional<Article> findByIdAndTenantIdForUpdate(@Param("id") Long id, @Param("tenantId") Long tenantId);

    /**
     * Paged variant (#310) — bounds the response instead of materialising every row.
     * open-in-view=false: heroAsset.tenant for any CDN/access on hero; tenant for scheduled publish (#531). Ordering comes from the pageable
     * so studio can pick a sort.
     */
    @EntityGraph(attributePaths = {
            "tenant", "heroAsset", "heroAsset.tenant", "categories", "categories.parent", "newsletterLists"
    })
    List<Article> findByTenantId(Long tenantId, Pageable pageable);

    @EntityGraph(attributePaths = {
            "tenant", "heroAsset", "heroAsset.tenant", "categories", "categories.parent", "newsletterLists"
    })
    Optional<Article> findByIdAndTenantId(Long id, Long tenantId);

    @EntityGraph(attributePaths = {"tenant", "categories"})
    List<Article> findByTenantIdAndIdIn(Long tenantId, Collection<Long> ids);

    @EntityGraph(attributePaths = {
            "tenant", "heroAsset", "heroAsset.tenant", "categories", "categories.parent", "newsletterLists"
    })
    Optional<Article> findByTenantIdAndSlug(Long tenantId, String slug);

    @EntityGraph(attributePaths = {
            "tenant", "heroAsset", "heroAsset.tenant", "categories", "categories.parent", "newsletterLists"
    })
    Optional<Article> findByTenantIdAndImportIdentity(Long tenantId, String importIdentity);

    /**
     * Lightweight batch lookup for import preview — IDs only, no association graph.
     */
    @Query("""
            select a.importIdentity as importIdentity, a.id as id
            from Article a
            where a.tenant.id = :tenantId
              and a.importIdentity in :identities
            """)
    List<ImportIdentityId> findIdsByTenantIdAndImportIdentityIn(
            @Param("tenantId") Long tenantId,
            @Param("identities") Collection<String> identities
    );

    boolean existsByTenantIdAndSlug(Long tenantId, String slug);

    boolean existsByTenantIdAndSlugAndIdNot(Long tenantId, String slug, Long id);

    @EntityGraph(attributePaths = {
            "tenant", "heroAsset", "heroAsset.tenant", "categories", "categories.parent", "newsletterLists"
    })
    List<Article> findByTenantIdAndStatusOrderByPublishedAtDescIdDesc(Long tenantId, ArticleStatus status);

    /**
     * Published ids in public order (#1036 review). The page is applied in SQL; the collection
     * graph is loaded afterwards because a paged collection fetch would fall back to in-memory
     * pagination over the whole corpus.
     */
    @Query("""
            select a.id from Article a
            where a.tenant.id = :tenantId
              and a.status = :status
            order by a.publishedAt desc, a.id desc
            """)
    List<Long> findPublishedIds(
            @Param("tenantId") Long tenantId,
            @Param("status") ArticleStatus status,
            Pageable pageable
    );

    @EntityGraph(attributePaths = {
            "tenant", "heroAsset", "heroAsset.tenant", "categories", "categories.parent", "newsletterLists"
    })
    @Query("select a from Article a where a.tenant.id = :tenantId and a.id in :ids")
    List<Article> findPublicByIds(@Param("tenantId") Long tenantId, @Param("ids") Collection<Long> ids);

    @EntityGraph(attributePaths = {
            "tenant", "heroAsset", "heroAsset.tenant", "categories", "categories.parent", "newsletterLists"
    })
    @Query("""
            select a from Article a
            where a.status = :status
              and a.scheduledAt <= :scheduledAt
              and a.tenant.status = :tenantStatus
            order by a.scheduledAt asc, a.id asc
            """)
    List<Article> findDueScheduled(
            @Param("status") ArticleStatus status,
            @Param("scheduledAt") Instant scheduledAt,
            @Param("tenantStatus") TenantStatus tenantStatus
    );

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("""
            update Article a
            set a.emailNotifiedAt = :notifiedAt
            where a.id = :articleId
              and a.tenant.id = :tenantId
              and a.emailNotifiedAt is null
            """)
    int claimEmailNotification(
            @Param("tenantId") Long tenantId,
            @Param("articleId") Long articleId,
            @Param("notifiedAt") Instant notifiedAt
    );

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("""
            update Article a
            set a.emailNotifiedAt = null
            where a.id = :articleId
              and a.tenant.id = :tenantId
            """)
    int clearEmailNotification(
            @Param("tenantId") Long tenantId,
            @Param("articleId") Long articleId
    );

    boolean existsByIdAndTenantIdAndStatus(Long id, Long tenantId, ArticleStatus status);


    /** Grouped status counts for the studio overview; one query per content type. */
    @Query("""
            select a.status, count(a)
            from Article a
            where a.tenant.id = :tenantId
            group by a.status
            """)
    List<Object[]> countByStatus(@Param("tenantId") Long tenantId);

    /** Summary projection: no tenant graph or collection fetch, ordered by the pageable. */
    @Query("select a from Article a where a.tenant.id = :tenantId")
    List<Article> findSummariesByTenantId(@Param("tenantId") Long tenantId, Pageable pageable);

    /**
     * Id page for the studio title/slug search. Paging ids first avoids HHH000104 once the
     * full entity graph joins collections; the service hydrates the page by id.
     */
    @Query("""
            select a.id from Article a
            where a.tenant.id = :tenantId
              and (:q = ''
                   or lower(a.title) like lower(concat('%', :q, '%')) escape '!'
                   or lower(a.slug) like lower(concat('%', :q, '%')) escape '!')
            """)
    List<Long> searchIdsByTenantId(
            @Param("tenantId") Long tenantId,
            @Param("q") String q,
            Pageable pageable
    );

    /** Summary projection hydrated by id for search results. */
    @Query("select a from Article a where a.tenant.id = :tenantId and a.id in :ids")
    List<Article> findSummariesByIds(
            @Param("tenantId") Long tenantId,
            @Param("ids") Collection<Long> ids
    );

    /** Summary projection bounded to the overview queue statuses. */
    @Query("""
            select a from Article a
            where a.tenant.id = :tenantId
              and a.status in :statuses
            """)
    List<Article> findSummariesByTenantIdAndStatusIn(
            @Param("tenantId") Long tenantId,
            @Param("statuses") Collection<ArticleStatus> statuses,
            Pageable pageable
    );

    interface ImportIdentityId {
        String getImportIdentity();

        Long getId();
    }
}
