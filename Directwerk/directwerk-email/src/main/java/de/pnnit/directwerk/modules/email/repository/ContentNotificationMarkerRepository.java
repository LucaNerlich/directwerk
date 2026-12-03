package de.pnnit.directwerk.modules.email.repository;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

/**
 * Per-content/per-recipient idempotency markers for content-notify fan-out.
 *
 * <p>Claims are taken before the enqueue: the atomic insert is the idempotency gate, and the
 * caller's transaction rolls the claim back when the enqueue fails, so a disabled mailer cannot
 * stick a recipient and block Studio retry.
 */
@Repository
public class ContentNotificationMarkerRepository {

    private final JdbcTemplate jdbcTemplate;

    public ContentNotificationMarkerRepository(JdbcTemplate jdbcTemplate) {
        this.jdbcTemplate = jdbcTemplate;
    }

    /** Returns {@code true} when this recipient had not been notified yet and is now claimed. */
    public boolean claim(Long tenantId, String contentType, Long contentId, Long userId) {
        return jdbcTemplate.update("""
                INSERT INTO content_notification_markers (tenant_id, content_type, content_id, user_id)
                VALUES (?, ?, ?, ?)
                ON CONFLICT (tenant_id, content_type, content_id, user_id) DO NOTHING
                """, tenantId, contentType, contentId, userId) > 0;
    }


    /**
     * Claims one article-newsletter recipient address (issue #539).
     *
     * <p>Newsletter recipients are identified by email, not by user id, so they use their own
     * marker table; a retried CONTENT_NOTIFY job skips addresses that were already enqueued.</p>
     *
     * @return {@code true} when this address had not been claimed yet
     */
    public boolean claimNewsletterRecipient(Long tenantId, Long contentId, String recipientEmail) {
        return jdbcTemplate.update("""
                INSERT INTO newsletter_notification_markers (tenant_id, content_id, recipient_email)
                VALUES (?, ?, ?)
                ON CONFLICT (tenant_id, content_id, recipient_email) DO NOTHING
                """, tenantId, contentId, recipientEmail) > 0;
    }
}
