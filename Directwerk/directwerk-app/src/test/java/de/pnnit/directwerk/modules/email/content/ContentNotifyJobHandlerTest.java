package de.pnnit.directwerk.modules.email.content;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import de.pnnit.directwerk.config.DirectwerkConfig;
import de.pnnit.directwerk.modules.content.ContentPublishedEvent;
import de.pnnit.directwerk.modules.content.ContentType;
import de.pnnit.directwerk.modules.content.NewsletterNotificationApi;
import de.pnnit.directwerk.modules.core.entity.MembershipStatus;
import de.pnnit.directwerk.modules.core.entity.TenantMembership;
import de.pnnit.directwerk.modules.core.entity.User;
import de.pnnit.directwerk.modules.core.repository.TenantMembershipRepository;
import de.pnnit.directwerk.modules.core.util.PublicContentUrlResolver;
import de.pnnit.directwerk.modules.email.EmailJobProducer;
import de.pnnit.directwerk.modules.email.EmailTemplate;
import de.pnnit.directwerk.modules.email.repository.ContentNotificationMarkerRepository;
import de.pnnit.directwerk.modules.queue.JobStatus;
import de.pnnit.directwerk.modules.queue.QueueJob;
import de.pnnit.directwerk.modules.queue.QueueNames;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.beans.factory.ObjectProvider;
import tools.jackson.databind.ObjectMapper;

@ExtendWith(MockitoExtension.class)
class ContentNotifyJobHandlerTest {

    private static final Long TENANT_ID = 10L;

    @Mock
    private TenantMembershipRepository tenantMembershipRepository;

    @Mock
    private PublicContentUrlResolver publicContentUrlResolver;

    @Mock
    private TenantContentBrandingResolver tenantContentBrandingResolver;

    @Mock
    private EmailJobProducer emailJobProducer;

    @Mock
    private ObjectProvider<NewsletterNotificationApi> newsletterNotificationApi;

    @Mock
    private NewsletterNotificationApi newsletterNotification;

    @Mock
    private ContentNotificationMarkerRepository contentNotificationMarkerRepository;

    @Mock
    private DirectwerkConfig directwerkConfig;

    @Mock
    private org.springframework.beans.factory.ObjectProvider<de.pnnit.directwerk.modules.content.EpisodePublishStateApi> episodePublishStateApi;

    private final ObjectMapper objectMapper = new ObjectMapper();
    private ContentNotifyJobHandler handler;

    @BeforeEach
    void setUp() {
        handler = new ContentNotifyJobHandler(
                objectMapper,
                tenantMembershipRepository,
                publicContentUrlResolver,
                tenantContentBrandingResolver,
                emailJobProducer,
                newsletterNotificationApi,
                episodePublishStateApi,
                contentNotificationMarkerRepository,
                directwerkConfig
        );
    }

    @Test
    void queueNameIsContentNotify() {
        assertThat(handler.queueName()).isEqualTo(QueueNames.CONTENT_NOTIFY);
    }

    @Test
    void delegatesArticleNotificationToNewsletterModule() {
        when(newsletterNotificationApi.getIfAvailable()).thenReturn(newsletterNotification);

        handler.handle(job(ContentNotifyJobPayload.from(
                ContentType.ARTICLE,
                7L,
                "Hello world",
                "An excerpt",
                "hello-world",
                "FREE"
        )));

        verify(newsletterNotification).notifyArticlePublished(new ContentPublishedEvent(
                TENANT_ID,
                ContentType.ARTICLE,
                7L,
                "Hello world",
                "An excerpt",
                "hello-world",
                "FREE"
        ));
        verify(emailJobProducer, never()).enqueueContentNotification(any(), any(), any(), any(), any());
    }

    @Test
    void notifiesEpisodeMembersWithLocalePrefixedDeepLinks() {
        when(directwerkConfig.isEmailEnabled()).thenReturn(true);
        when(publicContentUrlResolver.contentPageUrl(TENANT_ID, ContentType.EPISODE, "ep-3"))
                .thenReturn("https://tenant.example/de/episodes/ep-3");
        when(publicContentUrlResolver.notificationPreferencesUrl(TENANT_ID))
                .thenReturn("https://tenant.example/de/account/notifications");
        when(tenantContentBrandingResolver.resolve(TENANT_ID))
                .thenReturn(new TenantContentBrandingResolver.BrandingContext("Acme", "Acme", "#000000"));
        when(tenantMembershipRepository.findNotificationOptedInMembers(TENANT_ID, MembershipStatus.ACTIVE))
                .thenReturn(List.of(membership(2L, "grace@example.com", null)));
        when(contentNotificationMarkerRepository.claim(TENANT_ID, ContentType.EPISODE.name(), 3L, 2L))
                .thenReturn(true);
        when(emailJobProducer.enqueueContentNotification(any(), any(), any(), any(), any()))
                .thenReturn(org.mockito.Mockito.mock(QueueJob.class));

        handler.handle(job(ContentNotifyJobPayload.from(
                ContentType.EPISODE, 3L, "New episode", null, "ep-3", "FREE"
        )));

        ArgumentCaptor<Map<String, String>> variablesCaptor = ArgumentCaptor.forClass(Map.class);
        verify(emailJobProducer).enqueueContentNotification(
                eq(TENANT_ID), eq("grace@example.com"), eq(EmailTemplate.CONTENT_EPISODE_PUBLISHED), variablesCaptor.capture(), any()
        );
        verify(contentNotificationMarkerRepository).claim(TENANT_ID, ContentType.EPISODE.name(), 3L, 2L);
        assertThat(variablesCaptor.getValue().get("recipientName")).isEqualTo("there");
        assertThat(variablesCaptor.getValue().get("contentUrl")).isEqualTo("https://tenant.example/de/episodes/ep-3");
        assertThat(variablesCaptor.getValue().get("preferencesUrl"))
                .isEqualTo("https://tenant.example/de/account/notifications");
    }

    @Test
    void skipsEpisodeFanOutWhenTheEpisodeIsNoLongerPublished() {
        when(directwerkConfig.isEmailEnabled()).thenReturn(true);
        de.pnnit.directwerk.modules.content.EpisodePublishStateApi publishState =
                org.mockito.Mockito.mock(de.pnnit.directwerk.modules.content.EpisodePublishStateApi.class);
        when(episodePublishStateApi.getIfAvailable()).thenReturn(publishState);
        when(publishState.isPublished(TENANT_ID, 3L)).thenReturn(false);
        org.mockito.Mockito.lenient()
                .when(tenantMembershipRepository.findNotificationOptedInMembers(TENANT_ID, MembershipStatus.ACTIVE))
                .thenReturn(List.of(membership(2L, "grace@example.com", null)));

        handler.handle(job(ContentNotifyJobPayload.from(
                ContentType.EPISODE, 3L, "New episode", null, "ep-3", "FREE"
        )));

        verify(publishState).clearEmailNotificationClaim(TENANT_ID, 3L);
        verify(emailJobProducer, never()).enqueueContentNotification(any(), any(), any(), any(), any());
        verify(contentNotificationMarkerRepository, never()).claim(any(), any(), any(), any());
    }

    @Test
    void stopsEpisodeFanOutWhenTheEpisodeIsUnpublishedMidLoop() {
        when(directwerkConfig.isEmailEnabled()).thenReturn(true);
        when(publicContentUrlResolver.contentPageUrl(TENANT_ID, ContentType.EPISODE, "ep-3"))
                .thenReturn("https://tenant.example/de/episodes/ep-3");
        when(publicContentUrlResolver.notificationPreferencesUrl(TENANT_ID))
                .thenReturn("https://tenant.example/de/account/notifications");
        when(tenantContentBrandingResolver.resolve(TENANT_ID))
                .thenReturn(new TenantContentBrandingResolver.BrandingContext("Acme", "Acme", "#000000"));
        when(tenantMembershipRepository.findNotificationOptedInMembers(TENANT_ID, MembershipStatus.ACTIVE))
                .thenReturn(List.of(
                        membership(2L, "grace@example.com", null),
                        membership(4L, "ada@example.com", null)
                ));
        de.pnnit.directwerk.modules.content.EpisodePublishStateApi publishState =
                org.mockito.Mockito.mock(de.pnnit.directwerk.modules.content.EpisodePublishStateApi.class);
        when(episodePublishStateApi.getIfAvailable()).thenReturn(publishState);
        // Initial check and first recipient are published; the episode is withdrawn before the second.
        when(publishState.isPublished(TENANT_ID, 3L)).thenReturn(true, true, false);
        when(contentNotificationMarkerRepository.claim(TENANT_ID, ContentType.EPISODE.name(), 3L, 2L))
                .thenReturn(true);
        when(emailJobProducer.enqueueContentNotification(any(), any(), any(), any(), any()))
                .thenReturn(org.mockito.Mockito.mock(QueueJob.class));

        handler.handle(job(ContentNotifyJobPayload.from(
                ContentType.EPISODE, 3L, "New episode", null, "ep-3", "FREE"
        )));

        verify(publishState, org.mockito.Mockito.times(3)).isPublished(TENANT_ID, 3L);
        verify(publishState).clearEmailNotificationClaim(TENANT_ID, 3L);
        verify(emailJobProducer, org.mockito.Mockito.times(1)).enqueueContentNotification(
                eq(TENANT_ID), eq("grace@example.com"), // first recipient only
                eq(EmailTemplate.CONTENT_EPISODE_PUBLISHED), any(), any()
        );
        verify(contentNotificationMarkerRepository, never()).claim(TENANT_ID, ContentType.EPISODE.name(), 3L, 4L);
    }

    @Test
    void skipsRecipientsAlreadyNotifiedOnRetry() {
        when(directwerkConfig.isEmailEnabled()).thenReturn(true);
        when(tenantMembershipRepository.findNotificationOptedInMembers(TENANT_ID, MembershipStatus.ACTIVE))
                .thenReturn(List.of(membership(2L, "grace@example.com", null)));
        // Marker already claimed by the previous successful enqueue.
        when(contentNotificationMarkerRepository.claim(TENANT_ID, ContentType.EPISODE.name(), 3L, 2L))
                .thenReturn(false);

        handler.handle(job(ContentNotifyJobPayload.from(
                ContentType.EPISODE, 3L, "New episode", null, "ep-3", "FREE"
        )));

        verify(emailJobProducer, never()).enqueueContentNotification(any(), any(), any(), any(), any());
        verify(contentNotificationMarkerRepository).claim(any(), any(), any(), any());
    }

    @Test
    void failsEpisodeNotificationWhenEmailDeliveryDisabled() {
        when(directwerkConfig.isEmailEnabled()).thenReturn(false);

        assertThatThrownBy(() -> handler.handle(job(ContentNotifyJobPayload.from(
                ContentType.EPISODE, 3L, "New episode", null, "ep-3", "FREE"
        )))).isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("Email delivery is disabled");

        verify(emailJobProducer, never()).enqueueContentNotification(any(), any(), any(), any(), any());
        verify(contentNotificationMarkerRepository, never()).claim(any(), any(), any(), any());
    }

    @Test
    void nullEnqueueLeavesNoMarker() {
        when(directwerkConfig.isEmailEnabled()).thenReturn(true);
        when(publicContentUrlResolver.contentPageUrl(any(), any(), any()))
                .thenReturn("https://tenant.example/de/episodes/ep-3");
        when(publicContentUrlResolver.notificationPreferencesUrl(any()))
                .thenReturn("https://tenant.example/de/account/notifications");
        when(tenantContentBrandingResolver.resolve(TENANT_ID))
                .thenReturn(new TenantContentBrandingResolver.BrandingContext("Acme", "Acme", "#000000"));
        when(tenantMembershipRepository.findNotificationOptedInMembers(TENANT_ID, MembershipStatus.ACTIVE))
                .thenReturn(List.of(membership(2L, "grace@example.com", null)));
        when(contentNotificationMarkerRepository.claim(TENANT_ID, ContentType.EPISODE.name(), 3L, 2L))
                .thenReturn(true);
        when(emailJobProducer.enqueueContentNotification(any(), any(), any(), any(), any()))
                .thenReturn(null);

        assertThatThrownBy(() -> handler.handle(job(ContentNotifyJobPayload.from(
                ContentType.EPISODE, 3L, "New episode", null, "ep-3", "FREE"
        )))).isInstanceOf(IllegalStateException.class);

        verify(contentNotificationMarkerRepository).claim(any(), any(), any(), any());
    }

    @Test
    void skipsArticleNotificationWhenNewsletterModuleAbsent() {
        when(newsletterNotificationApi.getIfAvailable()).thenReturn(null);

        handler.handle(job(ContentNotifyJobPayload.from(ContentType.ARTICLE, 7L, "Hello", null, "hello", "FREE")));

        verify(emailJobProducer, never()).enqueueContentNotification(any(), any(), any(), any(), any());
    }

    @Test
    void rejectsPayloadMissingContentId() {
        QueueJob invalidJob = job(new ContentNotifyJobPayload(ContentType.ARTICLE.name(), null, "t", null, "s", "FREE"));

        assertThatThrownBy(() -> handler.handle(invalidJob)).isInstanceOf(IllegalArgumentException.class);
        verify(emailJobProducer, never()).enqueueContentNotification(any(), any(), any(), any(), any());
    }

    private QueueJob job(ContentNotifyJobPayload payload) {
        Instant now = Instant.parse("2026-07-18T10:00:00Z");
        return new QueueJob(
                UUID.randomUUID(),
                QueueNames.CONTENT_NOTIFY,
                objectMapper.valueToTree(payload),
                0,
                JobStatus.PROCESSING,
                now,
                0,
                5,
                null,
                null,
                null,
                TENANT_ID,
                null,
                null,
                now,
                now
        );
    }

    private static TenantMembership membership(Long userId, String email, String name) {
        User user = new User();
        user.setId(userId);
        user.setEmail(email);
        user.setName(name);

        TenantMembership membership = new TenantMembership();
        membership.setUser(user);
        return membership;
    }
}
