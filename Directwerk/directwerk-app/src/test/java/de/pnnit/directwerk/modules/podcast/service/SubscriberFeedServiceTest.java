package de.pnnit.directwerk.modules.podcast.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import de.pnnit.directwerk.modules.core.entity.Tenant;
import de.pnnit.directwerk.modules.core.entity.User;
import de.pnnit.directwerk.modules.core.repository.TenantRepository;
import de.pnnit.directwerk.modules.core.repository.UserRepository;
import de.pnnit.directwerk.modules.podcast.entity.Format;
import de.pnnit.directwerk.modules.podcast.feed.FeedBuilderException;
import de.pnnit.directwerk.modules.podcast.feed.SubscriberFeed;
import de.pnnit.directwerk.modules.podcast.feed.SubscriberFeedNotFoundException;
import de.pnnit.directwerk.modules.podcast.feed.SubscriberFeedRepository;
import de.pnnit.directwerk.modules.podcast.job.RssFeedRefreshJobProducer;
import de.pnnit.directwerk.modules.podcast.repository.FormatRepository;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.SimpleTransactionStatus;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

@ExtendWith(MockitoExtension.class)
@org.mockito.junit.jupiter.MockitoSettings(strictness = org.mockito.quality.Strictness.LENIENT)
class SubscriberFeedServiceTest {

    @BeforeEach
    void stubTokenGeneration() {
        org.mockito.Mockito.lenient().doReturn("tok-default")
                .when(feedTokenGenerator).generate();
        org.mockito.Mockito.lenient().doAnswer(invocation -> "enc:" + invocation.getArgument(0))
                .when(feedTokenProtector).protect(org.mockito.ArgumentMatchers.anyString());
        org.mockito.Mockito.lenient().doAnswer(invocation -> ((String) invocation.getArgument(0)).replaceFirst("^enc:", ""))
                .when(feedTokenProtector).reveal(org.mockito.ArgumentMatchers.anyString());
        org.mockito.Mockito.lenient().when(transactionManager.getTransaction(any()))
                .thenAnswer(invocation -> new SimpleTransactionStatus());
    }

    @Mock
    private SubscriberFeedRepository subscriberFeedRepository;

    @Mock
    private TenantRepository tenantRepository;

    @Mock
    private UserRepository userRepository;

    @Mock
    private FormatRepository formatRepository;

    @Mock
    private de.pnnit.directwerk.modules.podcast.access.SubscriberFeedAccess subscriberFeedAccess;

    @Mock
    private RssFeedSnapshotService rssFeedSnapshotService;

    @Mock
    private RssFeedRefreshJobProducer rssFeedRefreshScheduler;

    @Mock
    private de.pnnit.directwerk.modules.core.util.FeedTokenGenerator feedTokenGenerator;

    @Mock
    private de.pnnit.directwerk.modules.core.service.FeedTokenProtector feedTokenProtector;

    @Mock
    private de.pnnit.directwerk.modules.core.service.ModuleGateService moduleGateService;

    @Mock
    private PlatformTransactionManager transactionManager;

    @InjectMocks
    private SubscriberFeedService subscriberFeedService;

    @Test
    void requireFeedReturnsTenantMatchedFeed() {
        SubscriberFeed feed = feed(10L, 1L);
        when(subscriberFeedRepository.findByIdAndTenantId(1L, 10L)).thenReturn(Optional.of(feed));

        assertThat(subscriberFeedService.requireFeed(10L, 1L)).isSameAs(feed);
    }

    @Test
    void requireFeedRejectsTenantMismatch() {
        when(subscriberFeedRepository.findByIdAndTenantId(1L, 99L)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> subscriberFeedService.requireFeed(99L, 1L))
                .isInstanceOf(SubscriberFeedNotFoundException.class);
    }

    @Test
    void requireFeedByTokenHashesPresentedToken() {
        SubscriberFeed feed = feed(10L, 1L);
        String hashed = de.pnnit.directwerk.modules.core.util.TokenHashUtil.sha256Hex("raw-token");
        when(subscriberFeedRepository.findByFeedTokenHash(hashed)).thenReturn(Optional.of(feed));

        assertThat(subscriberFeedService.requireFeedByToken("raw-token")).isSameAs(feed);
    }

    @Test
    void setFeedEnabledPersistsToggleForTenantScopedFeed() {
        SubscriberFeed feed = feed(10L, 1L);
        when(subscriberFeedRepository.findByIdAndTenantId(1L, 10L)).thenReturn(Optional.of(feed));
        when(subscriberFeedRepository.save(feed)).thenReturn(feed);

        SubscriberFeed updated = subscriberFeedService.setFeedEnabled(10L, 1L, false);

        assertThat(updated.isEnabled()).isFalse();
        ArgumentCaptor<SubscriberFeed> captor = ArgumentCaptor.forClass(SubscriberFeed.class);
        verify(subscriberFeedRepository).save(captor.capture());
        assertThat(captor.getValue().isEnabled()).isFalse();
        assertThat(captor.getValue().getTenant().getId()).isEqualTo(10L);
        verify(rssFeedRefreshScheduler).requestRefreshAfterCommit(10L);
    }

    @Test
    void setFeedEnabledRejectsTenantMismatch() {
        when(subscriberFeedRepository.findByIdAndTenantId(1L, 99L)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> subscriberFeedService.setFeedEnabled(99L, 1L, false))
                .isInstanceOf(SubscriberFeedNotFoundException.class);
        verify(subscriberFeedRepository, never()).save(any());
    }

    @Test
    void setDefaultFeedEnabledUsesEnsureDefaultFeedAndPersists() {
        SubscriberFeed feed = feed(10L, 1L);
        when(subscriberFeedRepository.findByTenantIdAndUserIdAndDefaultFeedTrue(10L, 99L))
                .thenReturn(Optional.of(feed));
        when(subscriberFeedRepository.save(feed)).thenReturn(feed);

        SubscriberFeed updated = subscriberFeedService.setDefaultFeedEnabled(10L, 99L, false);

        assertThat(updated.isEnabled()).isFalse();
        verify(subscriberFeedRepository).findByTenantIdAndUserIdAndDefaultFeedTrue(10L, 99L);
        verify(subscriberFeedRepository).save(feed);
        verify(tenantRepository, never()).getReferenceById(any());
    }

    @Test
    void createDefaultFeedFitsTitleToColumnLimitKeepingSuffix() {
        SubscriberFeed reloaded = feed(10L, 1L);
        Tenant tenant = reloaded.getTenant();
        tenant.setName("x".repeat(255));
        when(subscriberFeedRepository.findByTenantIdAndUserIdAndDefaultFeedTrue(10L, 99L))
                .thenReturn(Optional.empty())
                .thenReturn(Optional.of(reloaded));
        when(tenantRepository.getReferenceById(10L)).thenReturn(tenant);
        when(userRepository.getReferenceById(99L)).thenReturn(reloaded.getUser());
        when(subscriberFeedRepository.saveAndFlush(any(SubscriberFeed.class)))
                .thenAnswer(invocation -> invocation.getArgument(0));

        subscriberFeedService.ensureDefaultFeed(10L, 99L);

        ArgumentCaptor<SubscriberFeed> captor = ArgumentCaptor.forClass(SubscriberFeed.class);
        verify(subscriberFeedRepository).saveAndFlush(captor.capture());
        assertThat(captor.getValue().getTitle())
                .hasSize(255)
                .endsWith(" Private Feed");
    }

    @Test
    void createCustomFeedPersistsFormatsAndEnqueuesRefresh() {
        SubscriberFeed defaultFeed = feed(10L, 1L);
        when(subscriberFeedRepository.findByTenantIdAndUserIdAndDefaultFeedTrue(10L, 99L))
                .thenReturn(Optional.of(defaultFeed));
        when(subscriberFeedRepository.findWithLockByTenantIdAndUserIdAndDefaultFeedTrue(10L, 99L))
                .thenReturn(Optional.of(defaultFeed));
        when(subscriberFeedRepository.countByTenantIdAndUserIdAndDefaultFeedFalse(10L, 99L)).thenReturn(0L);
        when(subscriberFeedRepository.existsByTenantIdAndUserIdAndDefaultFeedFalseAndTitleIgnoreCase(
                10L, 99L, "Nur Interviews"
        )).thenReturn(false);
        when(tenantRepository.getReferenceById(10L)).thenReturn(defaultFeed.getTenant());
        when(userRepository.getReferenceById(99L)).thenReturn(defaultFeed.getUser());
        when(formatRepository.findByIdAndTenantId(3L, 10L)).thenReturn(Optional.of(format(3L, true)));
        when(subscriberFeedRepository.existsByFeedTokenHash(org.mockito.ArgumentMatchers.anyString())).thenReturn(false);
        when(subscriberFeedRepository.save(any(SubscriberFeed.class))).thenAnswer(invocation -> {
            SubscriberFeed saved = invocation.getArgument(0);
            saved.setId(12L);
            return saved;
        });

        SubscriberFeed created = subscriberFeedService.createCustomFeed(10L, 99L, "  Nur Interviews  ", List.of(3L));

        assertThat(created.isDefaultFeed()).isFalse();
        assertThat(created.getTitle()).isEqualTo("Nur Interviews");
        assertThat(created.getFormats()).extracting(Format::getId).containsExactly(3L);
        // Token encrypted at rest; blind index holds the hash of the raw token.
        assertThat(created.getFeedToken()).isEqualTo("enc:tok-default");
        assertThat(created.getFeedTokenHash())
                .isEqualTo(de.pnnit.directwerk.modules.core.util.TokenHashUtil.sha256Hex("tok-default"));
        assertThat(subscriberFeedService.revealToken(created)).isEqualTo("tok-default");
        verify(rssFeedRefreshScheduler).requestRefreshAfterCommit(10L);
    }

    @Test
    void createCustomFeedRejectsWhenLimitReached() {
        SubscriberFeed defaultFeed = feed(10L, 1L);
        when(subscriberFeedRepository.findByTenantIdAndUserIdAndDefaultFeedTrue(10L, 99L))
                .thenReturn(Optional.of(defaultFeed));
        when(subscriberFeedRepository.findWithLockByTenantIdAndUserIdAndDefaultFeedTrue(10L, 99L))
                .thenReturn(Optional.of(defaultFeed));
        when(subscriberFeedRepository.countByTenantIdAndUserIdAndDefaultFeedFalse(10L, 99L)).thenReturn(25L);

        assertThatThrownBy(() -> subscriberFeedService.createCustomFeed(10L, 99L, "Extra", List.of(3L)))
                .isInstanceOf(FeedBuilderException.class)
                .extracting(ex -> ((FeedBuilderException) ex).getCode())
                .isEqualTo("FEED_LIMIT_REACHED");
        verify(subscriberFeedRepository, never()).save(any());
    }

    @Test
    void updateCustomFeedTranslatesCustomTitleConstraintRaceToDuplicateError() {
        SubscriberFeed custom = feed(10L, 12L);
        custom.setDefaultFeed(false);
        when(subscriberFeedRepository.findByIdAndTenantIdAndUserId(12L, 10L, 99L))
                .thenReturn(Optional.of(custom));
        when(subscriberFeedRepository.existsByTenantIdAndUserIdAndDefaultFeedFalseAndIdNotAndTitleIgnoreCase(
                10L, 99L, 12L, "Nur Bonus"
        )).thenReturn(false);
        when(subscriberFeedRepository.saveAndFlush(custom)).thenThrow(
                new DataIntegrityViolationException(
                        "duplicate title",
                        new org.hibernate.exception.ConstraintViolationException(
                                "duplicate key value violates unique constraint",
                                new java.sql.SQLException("duplicate key"),
                                "uq_subscriber_feeds_custom_title"
                        )
                )
        );

        assertThatThrownBy(() -> subscriberFeedService.updateCustomFeed(10L, 99L, 12L, "Nur Bonus", null))
                .isInstanceOf(FeedBuilderException.class)
                .extracting(ex -> ((FeedBuilderException) ex).getCode())
                .isEqualTo("FEED_TITLE_DUPLICATE");
        verify(rssFeedRefreshScheduler, never()).requestRefreshAfterCommit(any());
    }

    @Test
    void updateCustomFeedPersistsTitleAndRequestsRefresh() {
        SubscriberFeed custom = feed(10L, 12L);
        custom.setDefaultFeed(false);
        when(subscriberFeedRepository.findByIdAndTenantIdAndUserId(12L, 10L, 99L))
                .thenReturn(Optional.of(custom));
        when(subscriberFeedRepository.existsByTenantIdAndUserIdAndDefaultFeedFalseAndIdNotAndTitleIgnoreCase(
                10L, 99L, 12L, "Nur Bonus"
        )).thenReturn(false);
        when(subscriberFeedRepository.saveAndFlush(custom)).thenReturn(custom);

        SubscriberFeed updated = subscriberFeedService.updateCustomFeed(10L, 99L, 12L, "  Nur Bonus  ", null);

        assertThat(updated.getTitle()).isEqualTo("Nur Bonus");
        verify(rssFeedRefreshScheduler).requestRefreshAfterCommit(10L);
    }

    @Test
    void deleteCustomFeedRejectsDefaultFeed() {
        SubscriberFeed defaultFeed = feed(10L, 1L);
        when(subscriberFeedRepository.findByIdAndTenantIdAndUserId(1L, 10L, 99L))
                .thenReturn(Optional.of(defaultFeed));

        assertThatThrownBy(() -> subscriberFeedService.deleteCustomFeed(10L, 99L, 1L))
                .isInstanceOf(FeedBuilderException.class)
                .extracting(ex -> ((FeedBuilderException) ex).getCode())
                .isEqualTo("DEFAULT_FEED_NOT_DELETABLE");
        verify(subscriberFeedRepository, never()).delete(any());
    }

    @Test
    void deleteCustomFeedDefersSnapshotWithdrawalUntilAfterCommit() {
        SubscriberFeed custom = feed(10L, 12L);
        custom.setDefaultFeed(false);
        when(subscriberFeedRepository.findByIdAndTenantIdAndUserId(12L, 10L, 99L))
                .thenReturn(Optional.of(custom));

        TransactionSynchronizationManager.initSynchronization();
        try {
            subscriberFeedService.deleteCustomFeed(10L, 99L, 12L);

            verify(rssFeedSnapshotService, never()).withdrawPrivateFeed(any(), any());
            verify(subscriberFeedRepository).delete(custom);
            verify(rssFeedRefreshScheduler).requestRefreshAfterCommit(10L);

            TransactionSynchronizationManager.getSynchronizations()
                    .forEach(TransactionSynchronization::afterCommit);
            verify(rssFeedSnapshotService).withdrawPrivateFeed(custom.getTenant(), 12L);
        } finally {
            TransactionSynchronizationManager.clearSynchronization();
        }
    }

    @Test
    void deleteCustomFeedLeavesSnapshotUntouchedOnRollback() {
        SubscriberFeed custom = feed(10L, 12L);
        custom.setDefaultFeed(false);
        when(subscriberFeedRepository.findByIdAndTenantIdAndUserId(12L, 10L, 99L))
                .thenReturn(Optional.of(custom));

        TransactionSynchronizationManager.initSynchronization();
        try {
            subscriberFeedService.deleteCustomFeed(10L, 99L, 12L);
            TransactionSynchronizationManager.getSynchronizations()
                    .forEach(sync -> sync.afterCompletion(TransactionSynchronization.STATUS_ROLLED_BACK));

            verify(rssFeedSnapshotService, never()).withdrawPrivateFeed(any(), any());
        } finally {
            TransactionSynchronizationManager.clearSynchronization();
        }
    }

    @Test
    void deleteCustomFeedWithdrawalFailureDoesNotPropagateOrSkipLaterAfterCommitCallbacks() {
        SubscriberFeed custom = feed(10L, 12L);
        custom.setDefaultFeed(false);
        when(subscriberFeedRepository.findByIdAndTenantIdAndUserId(12L, 10L, 99L))
                .thenReturn(Optional.of(custom));
        doThrow(new RuntimeException("transient S3 failure"))
                .when(rssFeedSnapshotService).withdrawPrivateFeed(any(), any());
        boolean[] refreshCallbackRan = {false};
        doAnswer(invocation -> {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    refreshCallbackRan[0] = true;
                }
            });
            return null;
        }).when(rssFeedRefreshScheduler).requestRefreshAfterCommit(10L);

        TransactionSynchronizationManager.initSynchronization();
        try {
            subscriberFeedService.deleteCustomFeed(10L, 99L, 12L);

            assertThatCode(() -> TransactionSynchronizationManager.getSynchronizations()
                    .forEach(TransactionSynchronization::afterCommit))
                    .doesNotThrowAnyException();
            assertThat(refreshCallbackRan[0]).isTrue();
        } finally {
            TransactionSynchronizationManager.clearSynchronization();
        }
    }

    @Test
    void deleteCustomFeedAfterCommitWithdrawalRunsInNewTransaction() {
        SubscriberFeed custom = feed(10L, 12L);
        custom.setDefaultFeed(false);
        when(subscriberFeedRepository.findByIdAndTenantIdAndUserId(12L, 10L, 99L))
                .thenReturn(Optional.of(custom));

        TransactionSynchronizationManager.initSynchronization();
        try {
            subscriberFeedService.deleteCustomFeed(10L, 99L, 12L);

            TransactionSynchronizationManager.getSynchronizations()
                    .forEach(TransactionSynchronization::afterCommit);

            verify(transactionManager).getTransaction(org.mockito.ArgumentMatchers.argThat(
                    definition -> definition.getPropagationBehavior() == TransactionDefinition.PROPAGATION_REQUIRES_NEW));
            verify(transactionManager).commit(any());
        } finally {
            TransactionSynchronizationManager.clearSynchronization();
        }
    }

    @Test
    void rotatingAFeedTokenInvalidatesItsSnapshotAndRequestsARefresh() {
        SubscriberFeed custom = feed(10L, 12L);
        custom.setDefaultFeed(false);
        when(subscriberFeedRepository.findByIdAndTenantIdAndUserId(12L, 10L, 99L))
                .thenReturn(Optional.of(custom));
        when(subscriberFeedRepository.save(custom)).thenReturn(custom);

        subscriberFeedService.rotateOwnedFeedToken(10L, 99L, 12L);

        verify(rssFeedSnapshotService).invalidatePrivateFeed(custom.getTenant(), 12L);
        verify(rssFeedRefreshScheduler).requestRefreshAfterCommit(10L);
    }

    @Test
    void aFailedRotationLeavesNoRefreshQueued() {
        SubscriberFeed custom = feed(10L, 12L);
        custom.setDefaultFeed(false);
        when(subscriberFeedRepository.findByIdAndTenantIdAndUserId(12L, 10L, 99L))
                .thenReturn(Optional.of(custom));
        org.mockito.Mockito.doThrow(new IllegalStateException("token generation failed"))
                .when(feedTokenGenerator).generate();

        assertThatThrownBy(() -> subscriberFeedService.rotateOwnedFeedToken(10L, 99L, 12L))
                .isInstanceOf(IllegalStateException.class);

        verify(rssFeedRefreshScheduler, never()).requestRefreshAfterCommit(any());
    }

    private static Format format(Long id, boolean active) {
        Format format = new Format();
        format.setId(id);
        format.setSlug("interview");
        format.setName("Interview");
        format.setActive(active);
        format.setSortOrder(10);
        return format;
    }

    private static SubscriberFeed feed(Long tenantId, Long feedId) {
        Tenant tenant = new Tenant();
        tenant.setId(tenantId);
        tenant.setSlug("alpha");
        tenant.setName("Alpha");

        User user = new User();
        user.setId(99L);

        SubscriberFeed feed = new SubscriberFeed();
        feed.setId(feedId);
        feed.setTenant(tenant);
        feed.setUser(user);
        feed.setTitle("Private");
        feed.setFeedToken("tok");
        feed.setDefaultFeed(true);
        feed.setEnabled(true);
        return feed;
    }

    @Test
    void ensureDefaultFeedReloadsTheNewlyCreatedFeedInTheOuterTransaction() {
        SubscriberFeed created = feed(10L, 1L);
        SubscriberFeed reloaded = feed(10L, 1L);
        when(subscriberFeedRepository.findByTenantIdAndUserIdAndDefaultFeedTrue(10L, 99L))
                .thenReturn(Optional.empty())
                .thenReturn(Optional.of(reloaded));
        when(tenantRepository.getReferenceById(10L)).thenReturn(created.getTenant());
        when(userRepository.getReferenceById(99L)).thenReturn(created.getUser());
        when(subscriberFeedRepository.saveAndFlush(any(SubscriberFeed.class))).thenReturn(created);

        SubscriberFeed result = subscriberFeedService.ensureDefaultFeed(10L, 99L);

        assertThat(result).isSameAs(reloaded);
        verify(subscriberFeedRepository).saveAndFlush(any(SubscriberFeed.class));
        verify(rssFeedRefreshScheduler).requestRefreshAfterCommit(10L);
    }

    @Test
    void ensureDefaultFeedRecoversWhenAConcurrentCallAlreadyInsertedTheDefaultFeed() {
        SubscriberFeed winner = feed(10L, 1L);
        when(subscriberFeedRepository.findByTenantIdAndUserIdAndDefaultFeedTrue(10L, 99L))
                .thenReturn(Optional.empty())
                .thenReturn(Optional.of(winner));
        when(tenantRepository.getReferenceById(10L)).thenReturn(winner.getTenant());
        when(userRepository.getReferenceById(99L)).thenReturn(winner.getUser());
        when(subscriberFeedRepository.saveAndFlush(any(SubscriberFeed.class))).thenThrow(
                new org.springframework.dao.DataIntegrityViolationException(
                        "duplicate default feed",
                        new org.hibernate.exception.ConstraintViolationException(
                                "duplicate key value violates unique constraint",
                                new java.sql.SQLException("duplicate key"),
                                "uq_subscriber_feeds_default"
                        )
                )
        );

        SubscriberFeed result = subscriberFeedService.ensureDefaultFeed(10L, 99L);

        assertThat(result).isSameAs(winner);
        verify(rssFeedRefreshScheduler, never()).requestRefreshAfterCommit(any());
        verify(transactionManager, times(2)).getTransaction(any());
    }

    @Test
    void ensureDefaultFeedPropagatesNonDefaultFeedConstraintViolations() {
        when(subscriberFeedRepository.findByTenantIdAndUserIdAndDefaultFeedTrue(10L, 99L))
                .thenReturn(Optional.empty());
        Tenant tenant = feed(10L, 1L).getTenant();
        when(tenantRepository.getReferenceById(10L)).thenReturn(tenant);
        when(userRepository.getReferenceById(99L)).thenReturn(feed(10L, 1L).getUser());
        DataIntegrityViolationException failure = new DataIntegrityViolationException(
                "duplicate token",
                new org.hibernate.exception.ConstraintViolationException(
                        "duplicate key value violates unique constraint",
                        new java.sql.SQLException("duplicate key"),
                        "uq_subscriber_feeds_token_hash"
                )
        );
        when(subscriberFeedRepository.saveAndFlush(any(SubscriberFeed.class))).thenThrow(failure);

        assertThatThrownBy(() -> subscriberFeedService.ensureDefaultFeed(10L, 99L))
                .isSameAs(failure);

        verify(transactionManager, times(1)).getTransaction(any());
    }
}
