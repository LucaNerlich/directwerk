package de.pnnit.directwerk.modules.queue;

/**
 * Canonical queue names used across Directwerk modules.
 */
public final class QueueNames {

    public static final String EMAIL = "email";
    public static final String CONTENT_NOTIFY = "content-notify";
    public static final String PODCAST_RSS_FEED_REFRESH = "podcast-rss-feed-refresh";
    public static final String ARTICLE_RSS_FEED_REFRESH = "article-rss-feed-refresh";
    public static final String PODCAST_RSS_BULK_IMPORT = "podcast-rss-bulk-import";
    public static final String ARTICLE_RSS_BULK_IMPORT = "article-rss-bulk-import";
    public static final String PODCAST_SERIES_PURGE = "podcast-series-purge";

    private QueueNames() {
    }
}
