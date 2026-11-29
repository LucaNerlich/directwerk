package de.pnnit.directwerk.modules.podcast.service;

import de.pnnit.directwerk.modules.core.exception.ConflictException;
import de.pnnit.directwerk.modules.core.exception.ConflictCodes;
import de.pnnit.directwerk.modules.core.RequiresModule;
import de.pnnit.directwerk.modules.core.authorization.ContentOperation;
import de.pnnit.directwerk.modules.core.repository.TenantRepository;
import de.pnnit.directwerk.modules.core.service.MembershipPermissionService;
import de.pnnit.directwerk.modules.core.util.FieldConstraints;
import de.pnnit.directwerk.modules.core.util.FeedUrls;
import de.pnnit.directwerk.modules.core.util.OffsetLimitPageRequest;
import de.pnnit.directwerk.modules.core.util.SlugNormalizer;
import de.pnnit.directwerk.modules.core.util.TitleNormalizer;
import de.pnnit.directwerk.modules.digital.entity.AssetVisibility;
import de.pnnit.directwerk.modules.digital.service.HtmlSanitizer;
import de.pnnit.directwerk.modules.podcast.PodcastModule;
import de.pnnit.directwerk.modules.podcast.job.RssFeedRefreshJobProducer;
import de.pnnit.directwerk.modules.podcast.entity.Episode;
import de.pnnit.directwerk.modules.podcast.entity.PodcastSeries;
import de.pnnit.directwerk.modules.podcast.entity.SeriesStatus;
import de.pnnit.directwerk.modules.podcast.exception.SeriesNotFoundException;
import de.pnnit.directwerk.modules.podcast.repository.EpisodeRepository;
import de.pnnit.directwerk.modules.podcast.repository.PodcastSeriesRepository;
import de.pnnit.directwerk.modules.search.SearchIndex;
import de.pnnit.directwerk.security.SecurityUtils;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
public class SeriesService {

    private static final int MAX_LANGUAGE_LENGTH = 8;
    private static final int MAX_ITUNES_CATEGORY_LENGTH = 128;

    private final PodcastSeriesRepository podcastSeriesRepository;
    private final EpisodeRepository episodeRepository;
    private final TenantRepository tenantRepository;
    private final PodcastCoverAssetResolver podcastCoverAssetResolver;
    private final RssFeedRefreshJobProducer rssFeedRefreshScheduler;
    private final HtmlSanitizer htmlSanitizer;
    private final MembershipPermissionService permissionService;
    private final SearchIndex searchIndex;

    @Transactional(readOnly = true)
    public List<PodcastSeries> listSeries(Long tenantId, boolean publishedOnly) {
        if (publishedOnly) {
            return podcastSeriesRepository.findByTenantIdAndStatusOrderByTitleAscIdAsc(
                    tenantId,
                    SeriesStatus.PUBLISHED
            );
        }
        return podcastSeriesRepository.findByTenantIdOrderByTitleAscIdAsc(tenantId);
    }

        /** Paged variant (#310) — mirrors EpisodeService.listEpisodes. */
    @Transactional(readOnly = true)
    public List<PodcastSeries> listSeries(Long tenantId, boolean publishedOnly, int limit) {
        PageRequest page = PageRequest.of(0, limit);
        if (publishedOnly) {
            return podcastSeriesRepository.findByTenantIdAndStatusOrderByTitleAscIdAsc(
                    tenantId, SeriesStatus.PUBLISHED, page);
        }
        return podcastSeriesRepository.findByTenantIdOrderByTitleAscIdAsc(tenantId, page);
    }

    /** Same page bound with an offset, for the anonymous catalog (#1194): rows, and so
     * descriptions, are limited in SQL instead of after loading the whole table. */
    @Transactional(readOnly = true)
    public List<PodcastSeries> listSeries(Long tenantId, boolean publishedOnly, int limit, int offset) {
        Pageable page = OffsetLimitPageRequest.of(limit, offset);
        if (publishedOnly) {
            return podcastSeriesRepository.findByTenantIdAndStatusOrderByTitleAscIdAsc(
                    tenantId, SeriesStatus.PUBLISHED, page);
        }
        return podcastSeriesRepository.findByTenantIdOrderByTitleAscIdAsc(tenantId, page);
    }

    @Transactional(readOnly = true)
    public PodcastSeries requireSeries(Long tenantId, Long seriesId) {
        return podcastSeriesRepository.findByIdAndTenantId(seriesId, tenantId)
                .orElseThrow(() -> new SeriesNotFoundException(seriesId));
    }

    @Transactional
    @RequiresModule(PodcastModule.KEY)
    public PodcastSeries createSeries(
            Long tenantId,
            String rawSlug,
            String title,
            String description,
            Long coverAssetId,
            String language,
            String itunesCategory,
            Boolean itunesExplicit,
            Integer defaultRequiredLevelSortOrder
    ) {
        permissionService.requireSeriesAccess(ContentOperation.CREATE, null);
        String slug = SlugNormalizer.normalize(rawSlug);
        requireNotReservedSlug(slug);
        if (podcastSeriesRepository.existsByTenantIdAndSlug(tenantId, slug)) {
            throw new ConflictException(ConflictCodes.SERIES_SLUG_EXISTS, "Series slug already exists: " + slug);
        }

        PodcastSeries series = new PodcastSeries();
        series.setTenant(tenantRepository.getReferenceById(tenantId));
        series.setCreatedBy(SecurityUtils.currentUserId());
        series.setSlug(slug);
        series.setTitle(TitleNormalizer.normalize(title, "Series"));
        series.setDescription(sanitizeDescription(description));
        series.setCoverAsset(podcastCoverAssetResolver.resolveCoverAsset(tenantId, coverAssetId));
        series.setLanguage(normalizeLanguage(language));
        series.setItunesCategory(normalizeItunesCategory(itunesCategory));
        series.setItunesExplicit(itunesExplicit != null && itunesExplicit);
        series.setDefaultRequiredLevelSortOrder(FieldConstraints.requireNonNegative(
                defaultRequiredLevelSortOrder,
                "defaultRequiredLevelSortOrder"
        ));
        series.setStatus(SeriesStatus.DRAFT);
        PodcastSeries saved = podcastSeriesRepository.save(series);
        rssFeedRefreshScheduler.requestRefreshAfterCommit(tenantId);
        return saved;
    }

    @Transactional
    @RequiresModule(PodcastModule.KEY)
    public PodcastSeries updateSeries(
            Long tenantId,
            Long seriesId,
            String rawSlug,
            String title,
            String description,
            Long coverAssetId,
            String language,
            String itunesCategory,
            Boolean itunesExplicit,
            Integer defaultRequiredLevelSortOrder,
            SeriesStatus status
    ) {
        PodcastSeries series = requireSeries(tenantId, seriesId);
        permissionService.requireSeriesAccess(ContentOperation.UPDATE, series.getCreatedBy());
        if (rawSlug != null) {
            String slug = SlugNormalizer.normalize(rawSlug);
            requireNotReservedSlug(slug);
            if (podcastSeriesRepository.existsByTenantIdAndSlugAndIdNot(tenantId, slug, seriesId)) {
                throw new ConflictException(ConflictCodes.SERIES_SLUG_EXISTS, "Series slug already exists: " + slug);
            }
            series.setSlug(slug);
        }
        if (title != null) {
            series.setTitle(TitleNormalizer.normalize(title, "Series"));
        }
        if (description != null) {
            series.setDescription(sanitizeDescription(description));
        }
        if (coverAssetId != null) {
            series.setCoverAsset(podcastCoverAssetResolver.resolveCoverAsset(tenantId, coverAssetId));
        }
        if (language != null) {
            series.setLanguage(normalizeLanguage(language));
        }
        if (itunesCategory != null) {
            series.setItunesCategory(normalizeItunesCategory(itunesCategory));
        }
        if (itunesExplicit != null) {
            series.setItunesExplicit(itunesExplicit);
        }
        if (defaultRequiredLevelSortOrder != null) {
            series.setDefaultRequiredLevelSortOrder(FieldConstraints.requireNonNegative(
                    defaultRequiredLevelSortOrder,
                    "defaultRequiredLevelSortOrder"
            ));
        }
        SeriesStatus previousStatus = series.getStatus();
        if (status != null && status != previousStatus) {
            // Issue #322: an unguarded write allowed DRAFT -> PUBLISHED on a series with no cover
            // (publishing a feed the module itself documents as directory-invalid) and
            // PUBLISHED -> DRAFT, silently dropping the whole series from every feed.
            requireValidStatusTransition(series, status);
            series.setStatus(status);
        }
        PodcastSeries saved = podcastSeriesRepository.save(series);
        if (status != null && status != previousStatus) {
            refreshEpisodeSearchForSeries(tenantId, saved);
        }
        rssFeedRefreshScheduler.requestRefreshAfterCommit(tenantId);
        return saved;
    }

    /**
     * Keep the public search index aligned with {@code requirePublishedEpisode}: withdrawing a
     * series removes its episodes from the feed; republishing re-mirrors published ones.
     */
    private void refreshEpisodeSearchForSeries(Long tenantId, PodcastSeries series) {
        List<Episode> episodes = episodeRepository.findByTenantIdAndSeriesId(tenantId, series.getId());
        if (series.getStatus() == SeriesStatus.PUBLISHED) {
            episodes.forEach(episode -> EpisodeSearchIndex.mirror(searchIndex, episode));
            return;
        }
        episodes.forEach(episode -> EpisodeSearchIndex.remove(searchIndex, tenantId, episode.getId()));
    }

    private static String normalizeLanguage(String language) {
        if (language == null || language.isBlank()) {
            return "de";
        }
        String normalized = language.trim();
        if (normalized.length() > MAX_LANGUAGE_LENGTH) {
            throw new IllegalArgumentException("Language must be at most 8 characters");
        }
        return normalized;
    }

    private static String normalizeItunesCategory(String itunesCategory) {
        if (itunesCategory == null || itunesCategory.isBlank()) {
            return null;
        }
        String normalized = itunesCategory.trim();
        if (normalized.length() > MAX_ITUNES_CATEGORY_LENGTH) {
            throw new IllegalArgumentException("iTunes category must be at most 128 characters");
        }
        return normalized;
    }

    private String sanitizeDescription(String value) {
        if (value == null || value.isBlank()) {
            return null;
        }
        String sanitized = htmlSanitizer.sanitize(value).trim();
        return sanitized.isEmpty() ? null : sanitized;
    }


    /**
     * Rejects series slugs reserved by literal public feed routes (issue #389): with such a slug
     * the series' own {@code {slug}.xml} feed would never be matched.
     */
    private static void requireNotReservedSlug(String slug) {
        if (FeedUrls.isReservedSeriesSlug(slug)) {
            throw new IllegalArgumentException("Series slug is reserved: " + slug);
        }
    }

    /**
     * Guards a series status change (issue #322). Allowed transitions are DRAFT -> PUBLISHED and
     * PUBLISHED -> DRAFT; publishing additionally requires channel artwork, which the RSS builder
     * documents as required by podcast directories.
     */
    private static void requireValidStatusTransition(PodcastSeries series, SeriesStatus target) {
        SeriesStatus current = series.getStatus();
        boolean allowed = (current == SeriesStatus.DRAFT && target == SeriesStatus.PUBLISHED)
                || (current == SeriesStatus.PUBLISHED && target == SeriesStatus.DRAFT);
        if (!allowed) {
            throw new IllegalArgumentException(
                    "Invalid series status transition: " + current + " -> " + target);
        }
        if (target == SeriesStatus.PUBLISHED
                && (series.getCoverAsset() == null
                || series.getCoverAsset().getVisibility() != AssetVisibility.PUBLIC)) {
            // Legacy rows could store a private image before the resolver checked visibility;
            // the feed and public pages only render public covers.
            throw new IllegalArgumentException(
                    "A public cover image is required before publishing a series");
        }
    }
}
