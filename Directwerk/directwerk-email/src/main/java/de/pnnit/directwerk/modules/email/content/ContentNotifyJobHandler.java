package de.pnnit.directwerk.modules.email.content;

import de.pnnit.directwerk.config.DirectwerkConfig;
import de.pnnit.directwerk.modules.content.ContentPublishedEvent;
import de.pnnit.directwerk.modules.content.EpisodePublishStateApi;
import de.pnnit.directwerk.modules.content.ContentType;
import de.pnnit.directwerk.modules.content.NewsletterNotificationApi;
import de.pnnit.directwerk.modules.core.entity.MembershipStatus;
import de.pnnit.directwerk.modules.core.entity.TenantMembership;
import de.pnnit.directwerk.modules.core.repository.TenantMembershipRepository;
import de.pnnit.directwerk.modules.core.util.PublicContentUrlResolver;
import de.pnnit.directwerk.modules.email.EmailJobProducer;
import de.pnnit.directwerk.modules.email.EmailTemplate;
import de.pnnit.directwerk.modules.email.repository.ContentNotificationMarkerRepository;
import de.pnnit.directwerk.modules.queue.JobHandler;
import de.pnnit.directwerk.modules.queue.QueueJob;
import de.pnnit.directwerk.modules.queue.QueueNames;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.context.annotation.Lazy;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;
import tools.jackson.databind.ObjectMapper;

@Component
public class ContentNotifyJobHandler implements JobHandler {

    private final ObjectMapper objectMapper;
    private final TenantMembershipRepository tenantMembershipRepository;
    private final PublicContentUrlResolver publicContentUrlResolver;
    private final TenantContentBrandingResolver tenantContentBrandingResolver;
    private final EmailJobProducer emailJobProducer;
    private final ObjectProvider<NewsletterNotificationApi> newsletterNotificationApi;
    private final ObjectProvider<EpisodePublishStateApi> episodePublishStateApi;
    private final ContentNotificationMarkerRepository contentNotificationMarkerRepository;
    private final DirectwerkConfig directwerkConfig;

    public ContentNotifyJobHandler(
            ObjectMapper objectMapper,
            TenantMembershipRepository tenantMembershipRepository,
            PublicContentUrlResolver publicContentUrlResolver,
            TenantContentBrandingResolver tenantContentBrandingResolver,
            @Lazy EmailJobProducer emailJobProducer,
            ObjectProvider<NewsletterNotificationApi> newsletterNotificationApi,
            ObjectProvider<EpisodePublishStateApi> episodePublishStateApi,
            ContentNotificationMarkerRepository contentNotificationMarkerRepository,
            DirectwerkConfig directwerkConfig
    ) {
        this.objectMapper = objectMapper;
        this.tenantMembershipRepository = tenantMembershipRepository;
        this.publicContentUrlResolver = publicContentUrlResolver;
        this.tenantContentBrandingResolver = tenantContentBrandingResolver;
        this.emailJobProducer = emailJobProducer;
        this.newsletterNotificationApi = newsletterNotificationApi;
        this.episodePublishStateApi = episodePublishStateApi;
        this.contentNotificationMarkerRepository = contentNotificationMarkerRepository;
        this.directwerkConfig = directwerkConfig;
    }

    @Override
    public String queueName() {
        return QueueNames.CONTENT_NOTIFY;
    }

    @Override
    @Transactional
    public void handle(QueueJob job) {
        ContentNotifyJobPayload payload = objectMapper.convertValue(job.payload(), ContentNotifyJobPayload.class);
        if (payload == null || !StringUtils.hasText(payload.contentType()) || payload.contentId() == null) {
            throw new IllegalArgumentException("Invalid content notify job payload");
        }

        ContentType contentType = ContentType.valueOf(payload.contentType());
        if (contentType == ContentType.ARTICLE) {
            notifyArticleLists(job.tenantId(), payload);
            return;
        }

        notifyEpisodeMembers(job.tenantId(), payload, contentType);
    }

    private void notifyArticleLists(Long tenantId, ContentNotifyJobPayload payload) {
        NewsletterNotificationApi api = newsletterNotificationApi.getIfAvailable();
        if (api == null) {
            return;
        }
        api.notifyArticlePublished(new ContentPublishedEvent(
                tenantId,
                ContentType.ARTICLE,
                payload.contentId(),
                payload.title(),
                payload.excerpt(),
                payload.slug(),
                payload.accessPolicy()
        ));
    }

    private void notifyEpisodeMembers(Long tenantId, ContentNotifyJobPayload payload, ContentType contentType) {
        if (!directwerkConfig.isEmailEnabled()) {
            // Fail the content-notify job so Studio can retry once email is re-enabled;
            // do not leave per-recipient markers from a no-op fan-out.
            throw new IllegalStateException("Email delivery is disabled");
        }
        EpisodePublishStateApi publishState = episodePublishStateApi.getIfAvailable();
        if (publishState != null && !publishState.isPublished(tenantId, payload.contentId())) {
            // The job is async: the episode may have been unpublished or archived since it was
            // queued. Never email a link to withdrawn content, and clear the pre-enqueue claim so
            // a later republish or Studio retry can notify (#1409 review).
            publishState.clearEmailNotificationClaim(tenantId, payload.contentId());
            return;
        }
        TenantContentBrandingResolver.BrandingContext branding = tenantContentBrandingResolver.resolve(tenantId);
        String contentUrl = publicContentUrlResolver.contentPageUrl(tenantId, ContentType.EPISODE, payload.slug());
        String preferencesUrl = publicContentUrlResolver.notificationPreferencesUrl(tenantId);
        List<TenantMembership> recipients = tenantMembershipRepository.findNotificationOptedInMembers(
                tenantId,
                MembershipStatus.ACTIVE
        );
        for (TenantMembership membership : recipients) {
            // Re-check per recipient: the fan-out can be long, and an unpublish committing
            // mid-loop must stop the remaining sends (#1409 review).
            if (publishState != null && !publishState.isPublished(tenantId, payload.contentId())) {
                publishState.clearEmailNotificationClaim(tenantId, payload.contentId());
                return;
            }
            Long userId = membership.getUser().getId();
            // Claim first: exists-then-enqueue-then-claim raced a second fan-out, and the
            // enclosing transaction rolls the claim back if the enqueue throws (#1035 review).
            if (!contentNotificationMarkerRepository.claim(
                    tenantId, contentType.name(), payload.contentId(), userId)) {
                continue;
            }
            Map<String, String> variables = episodeVariables(payload, branding, contentUrl, preferencesUrl, membership);
            String correlationId = "content-notify-episode-%d-user-%d".formatted(
                    payload.contentId(),
                    userId
            );
            var job = emailJobProducer.enqueueContentNotification(
                    tenantId,
                    membership.getUser().getEmail(),
                    EmailTemplate.CONTENT_EPISODE_PUBLISHED,
                    variables,
                    correlationId
            );
            if (job == null) {
                throw new IllegalStateException("Email delivery is disabled");
            }
        }
    }

    private static Map<String, String> episodeVariables(
            ContentNotifyJobPayload payload,
            TenantContentBrandingResolver.BrandingContext branding,
            String contentUrl,
            String preferencesUrl,
            TenantMembership membership
    ) {
        Map<String, String> variables = new LinkedHashMap<>();
        variables.put("recipientName", defaultName(membership.getUser().getName()));
        variables.put("tenantName", branding.tenantName());
        variables.put("siteTitle", branding.siteTitle());
        variables.put("title", payload.title());
        variables.put("excerpt", payload.excerpt() == null ? "" : payload.excerpt());
        variables.put("contentUrl", contentUrl);
        variables.put("preferencesUrl", preferencesUrl);
        variables.put("primaryColor", branding.primaryColor());
        return variables;
    }

    private static String defaultName(String name) {
        return StringUtils.hasText(name) ? name : "there";
    }
}
