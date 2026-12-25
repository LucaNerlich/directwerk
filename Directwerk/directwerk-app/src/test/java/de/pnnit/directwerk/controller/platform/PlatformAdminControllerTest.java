package de.pnnit.directwerk.controller.platform;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import de.pnnit.directwerk.modules.core.entity.PlatformAdmin;
import de.pnnit.directwerk.modules.core.entity.User;
import de.pnnit.directwerk.modules.core.entity.UserStatus;
import de.pnnit.directwerk.modules.core.repository.PlatformAdminRepository;
import de.pnnit.directwerk.modules.core.repository.UserRepository;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.security.oauth2.jose.jws.SignatureAlgorithm;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwsHeader;
import org.springframework.security.oauth2.jwt.JwtClaimsSet;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.security.oauth2.jwt.JwtEncoderParameters;
import org.springframework.security.test.context.support.WithMockUser;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

/**
 * Platform-admin grant management. Because {@code PlatformAdminGuardFilter} re-checks the grant
 * against the DB, the platform-admin cases here authenticate with a real signed JWT for a seeded
 * admin (not {@code @WithMockUser}) — the same pattern as {@code MembershipDeactivationFullStackIT}.
 * This class keeps its own seeding (rather than extending the shared support) so its admin-set
 * assertions stay deterministic.
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class PlatformAdminControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private PlatformAdminRepository platformAdminRepository;

    @Autowired
    private JwtEncoder jwtEncoder;

    private Long firstAdminUserId;
    private Long secondAdminUserId;

    @BeforeEach
    void seedAdmins() {
        // Isolate each test from admins left behind by previous tests in this shared-context class
        // (the H2 schema is create-drop per Spring context, not per test method), so count-based
        // assertions (e.g. "only one admin remains") are deterministic.
        platformAdminRepository.deleteAll();
        firstAdminUserId = createAdmin("first-admin-" + UUID.randomUUID() + "@example.com", "First Admin");
        secondAdminUserId = createAdmin("second-admin-" + UUID.randomUUID() + "@example.com", "Second Admin");
    }

    private Long createAdmin(String email, String name) {
        User user = new User();
        user.setEmail(email);
        user.setName(name);
        user.setStatus(UserStatus.ACTIVE);
        user = userRepository.save(user);

        PlatformAdmin admin = new PlatformAdmin();
        admin.setUser(user);
        platformAdminRepository.save(admin);

        return user.getId();
    }

    @Test
    void revokeAdminReturnsRevokedAdmin() throws Exception {
        mockMvc.perform(delete("/api/v1/platform/admins/{userId}", secondAdminUserId)
                        .header("Authorization", "Bearer " + mintPlatformAdminToken(firstAdminUserId)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.userId").value(secondAdminUserId));
    }

    @Test
    void revokeAdminProtectsSoleRemainingAdmin() throws Exception {
        String callerToken = mintPlatformAdminToken(firstAdminUserId);

        // Revoking the only other admin leaves the caller as the sole platform admin.
        mockMvc.perform(delete("/api/v1/platform/admins/{userId}", secondAdminUserId)
                        .header("Authorization", "Bearer " + callerToken))
                .andExpect(status().isOk());

        // The caller is now the sole admin. Over HTTP the last-admin invariant is enforced by the
        // self-guard (checked before the last-admin guard), so a zero-admin state is impossible:
        // the caller cannot remove themselves. Direct CANNOT_REVOKE_LAST_ADMIN coverage lives in
        // PlatformAdminManagementServiceTest; its 409 mapping in GlobalExceptionHandlerTest.
        mockMvc.perform(delete("/api/v1/platform/admins/{userId}", firstAdminUserId)
                        .header("Authorization", "Bearer " + callerToken))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.errors[0].code").value("CANNOT_REVOKE_SELF"));
    }

    @Test
    void revokeAdminReturnsNotFoundForUnknownUser() throws Exception {
        mockMvc.perform(delete("/api/v1/platform/admins/{userId}", 999_999L)
                        .header("Authorization", "Bearer " + mintPlatformAdminToken(firstAdminUserId)))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.errors[0].code").value("PLATFORM_ADMIN_NOT_FOUND"));
    }

    @Test
    @WithMockUser(roles = "TENANT_ADMIN")
    void revokeAdminRejectsNonPlatformUser() throws Exception {
        mockMvc.perform(delete("/api/v1/platform/admins/{userId}", secondAdminUserId))
                .andExpect(status().isForbidden());
    }

    @Test
    void revokeAdminRejectsAnonymous() throws Exception {
        mockMvc.perform(delete("/api/v1/platform/admins/{userId}", secondAdminUserId))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void revokeAdminRejectsSelfRevocation() throws Exception {
        mockMvc.perform(delete("/api/v1/platform/admins/{userId}", firstAdminUserId)
                        .header("Authorization", "Bearer " + mintPlatformAdminToken(firstAdminUserId)))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.errors[0].code").value("CANNOT_REVOKE_SELF"));
    }

    @Test
    void inviteAdminRejectsOverlongName() throws Exception {
        mockMvc.perform(post("/api/v1/platform/admins/invite")
                        .header("Authorization", "Bearer " + mintPlatformAdminToken(firstAdminUserId))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"new-admin@example.com\",\"name\":\"" + "a".repeat(256) + "\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errors[0].code").value("VALIDATION_ERROR"))
                .andExpect(jsonPath("$.errors[0].field").value("name"));
    }

    @Test
    void listAdminsReturnsOnePageWithMetadata() throws Exception {
        // #438: the list was unbounded — every admin in a single response.
        mockMvc.perform(get("/api/v1/platform/admins")
                        .param("page", "0")
                        .param("size", "1")
                        .header("Authorization", "Bearer " + mintPlatformAdminToken(firstAdminUserId)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.length()").value(1))
                .andExpect(jsonPath("$.metadata.page").value(0))
                .andExpect(jsonPath("$.metadata.size").value(1))
                .andExpect(jsonPath("$.metadata.totalElements").value(2));
    }

    @Test
    void listAdminsWalksToTheSecondPage() throws Exception {
        String firstPage = mockMvc.perform(get("/api/v1/platform/admins")
                        .param("page", "0")
                        .param("size", "1")
                        .header("Authorization", "Bearer " + mintPlatformAdminToken(firstAdminUserId)))
                .andExpect(status().isOk())
                .andReturn()
                .getResponse()
                .getContentAsString();
        String secondPage = mockMvc.perform(get("/api/v1/platform/admins")
                        .param("page", "1")
                        .param("size", "1")
                        .header("Authorization", "Bearer " + mintPlatformAdminToken(firstAdminUserId)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.metadata.page").value(1))
                .andReturn()
                .getResponse()
                .getContentAsString();

        assertThat(secondPage).isNotEqualTo(firstPage);
    }

    @Test
    void listAdminsRejectsAPageSizeAboveTheMaximum() throws Exception {
        mockMvc.perform(get("/api/v1/platform/admins")
                        .param("size", "101")
                        .header("Authorization", "Bearer " + mintPlatformAdminToken(firstAdminUserId)))
                .andExpect(status().isBadRequest());
    }

    private String mintPlatformAdminToken(long userId) {
        Instant now = Instant.now();
        JwtClaimsSet claims = JwtClaimsSet.builder()
                .issuer("http://localhost:8080")
                .audience(List.of("directwerk-api"))
                .subject(String.valueOf(userId))
                .issuedAt(now)
                .expiresAt(now.plusSeconds(300))
                .claim("roles", List.of("PLATFORM_ADMIN"))
                .claim("email", "platform-admin-" + userId + "@example.test")
                .build();
        Jwt jwt = jwtEncoder.encode(
                JwtEncoderParameters.from(JwsHeader.with(SignatureAlgorithm.RS256).build(), claims));
        return jwt.getTokenValue();
    }
}
