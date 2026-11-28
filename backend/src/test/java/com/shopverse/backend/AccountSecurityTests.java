package com.shopverse.backend;

import com.shopverse.user.entity.User;
import com.shopverse.user.repository.UserRepository;
import com.shopverse.user.service.AccountSecurityService;
import com.shopverse.user.service.OtpDelivery;
import com.shopverse.user.service.OtpDelivery.Channel;
import com.jayway.jsonpath.JsonPath;
import jakarta.persistence.EntityManager;
import jakarta.servlet.Filter;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.context.event.ApplicationEvents;
import org.springframework.test.context.event.RecordApplicationEvents;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;

import java.util.UUID;
import java.time.Instant;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest(properties = "SHOPVERSE_OTP_SECRET=local-integration-tests-only-otp-secret")
@Transactional
@RecordApplicationEvents
class AccountSecurityTests {
    private static final String OLD_PASSWORD = "old-local-test-password";
    private static final String NEW_PASSWORD = "new-local-test-password";

    @Autowired private AccountSecurityService security;
    @Autowired private UserRepository users;
    @Autowired private PasswordEncoder passwords;
    @Autowired private ApplicationEvents events;
    @Autowired private EntityManager entityManager;
    @Autowired private WebApplicationContext webContext;
    @Autowired private Filter springSecurityFilterChain;
    @MockitoBean private OtpDelivery delivery;

    @BeforeEach
    void configureFakeDelivery() {
        when(delivery.available(any(Channel.class))).thenReturn(true);
    }

    @Test
    void demoCodesVerifyContactsAndSignInWithoutDispatchingMessages() {
        when(delivery.isDemoMode()).thenReturn(true);
        var user = customer();
        String email = UUID.randomUUID() + "@outlook.com";
        String mobile = "+919000000093";
        var emailChange = security.requestContact(user.getId(), Channel.EMAIL, email);
        assertTrue(emailChange.demoCode().matches("[0-9]{6}"));
        security.confirmContact(user.getId(), Channel.EMAIL, emailChange.challengeId(), emailChange.demoCode());
        var mobileChange = security.requestContact(user.getId(), Channel.SMS, mobile);
        security.confirmContact(user.getId(), Channel.SMS, mobileChange.challengeId(), mobileChange.demoCode());
        assertEquals(email, security.settings(user.getId()).email());
        assertEquals(mobile, security.settings(user.getId()).mobile());
        var login = security.requestMobileLogin(mobile);
        assertEquals(user.getId(), security.confirmMobileLogin(login.challengeId(), login.demoCode()).accountId());
        var reset = security.requestReset(Channel.EMAIL, email);
        security.resetPassword(reset.challengeId(), reset.demoCode(), NEW_PASSWORD, NEW_PASSWORD);
        assertTrue(passwords.matches(NEW_PASSWORD, user.getPasswordHash()));
        assertNull(security.requestReset(Channel.EMAIL, UUID.randomUUID() + "@gmail.com").demoCode());
        assertEquals(0, events.stream(OtpDelivery.Message.class).count());
    }

    @Test
    void contactUpdatesNeedOnlyOtpAndKeepTheCurrentSession() throws Exception {
        var user = customer();
        var mvc = MockMvcBuilders.webAppContextSetup(webContext).addFilters(springSecurityFilterChain).build();
        var csrf = mvc.perform(get("/api/auth/csrf")).andReturn().getResponse();
        var cookie = csrf.getCookie("XSRF-TOKEN");
        String token = JsonPath.read(csrf.getContentAsString(), "$.token");
        String loginBody = """
            {"email":"%s","password":"%s"}
            """.formatted(user.getEmail(), OLD_PASSWORD);
        var login = mvc.perform(post("/api/auth/login").cookie(cookie).header("X-XSRF-TOKEN", token)
                .contentType(MediaType.APPLICATION_JSON).content(loginBody))
            .andExpect(status().isOk()).andReturn();
        var session = (MockHttpSession) login.getRequest().getSession(false);
        String email = UUID.randomUUID() + "@outlook.com";
        String mobile = "9000000094";
        for (String contact : new String[]{"email", "mobile"}) {
            String destination = contact.equals("email") ? email : mobile;
            String path = "/api/account/security/" + contact;
            var issued = mvc.perform(post(path + "/request").session(session).cookie(cookie)
                    .header("X-XSRF-TOKEN", token).contentType(MediaType.APPLICATION_JSON)
                    .content("""
                        {"%s":"%s"}
                        """.formatted(contact, destination)))
                .andExpect(status().isAccepted()).andReturn();
            String challenge = JsonPath.read(issued.getResponse().getContentAsString(), "$.challengeId");
            mvc.perform(post(path + "/confirm").session(session).cookie(cookie).header("X-XSRF-TOKEN", token)
                    .contentType(MediaType.APPLICATION_JSON).content("""
                        {"challengeId":"%s","code":"%s"}
                        """.formatted(challenge, latestMessage().code())))
                .andExpect(status().isNoContent());
            mvc.perform(get("/api/auth/me").session(session))
                .andExpect(status().isOk()).andExpect(jsonPath("$.id").value(user.getId().intValue()))
                .andExpect(jsonPath("$.email").value(email));
        }
        mvc.perform(get("/api/account/security").session(session))
            .andExpect(status().isOk()).andExpect(jsonPath("$.mobile").value("+91" + mobile));
    }

    @Test
    void contactChangesRequireTheCodeForTheNewContactAndCannotBeReplayed() {
        var user = customer();
        String oldEmail = user.getEmail();
        String newEmail = UUID.randomUUID() + "@outlook.com";
        UUID challenge = security.requestContact(user.getId(), Channel.EMAIL, newEmail).challengeId();
        var issued = latestMessage();
        assertEquals(newEmail, issued.recipient());
        assertEquals(oldEmail, user.getEmail());
        assertThrows(AccountSecurityService.InvalidCode.class, () ->
            security.confirmContact(user.getId(), Channel.SMS, challenge, issued.code()));
        security.confirmContact(user.getId(), Channel.EMAIL, challenge, issued.code());
        assertEquals(newEmail, user.getEmail());
        assertNotNull(user.getCredentialStamp());
        assertThrows(AccountSecurityService.InvalidCode.class, () ->
            security.confirmContact(user.getId(), Channel.EMAIL, challenge, issued.code()));
    }

    @Test
    void verifiedMobileCanResetPasswordAndAnUnknownContactGetsNoMessage() {
        var user = customer();
        var mobile = "+919000000091";
        security.requestReset(Channel.SMS, mobile);
        assertEquals(0, events.stream(OtpDelivery.Message.class).count());
        var challenge = security.requestContact(user.getId(), Channel.SMS, mobile).challengeId();
        security.confirmContact(user.getId(), Channel.SMS, challenge, latestMessage().code());
        assertEquals(mobile, user.getMobile());
        String previousStamp = user.getCredentialStamp();
        var reset = security.requestReset(Channel.SMS, mobile).challengeId();
        var issued = latestMessage();
        assertEquals(mobile, issued.recipient());
        security.resetPassword(reset, issued.code(), NEW_PASSWORD, NEW_PASSWORD);
        assertTrue(passwords.matches(NEW_PASSWORD, user.getPasswordHash()));
        assertNotEquals(previousStamp, user.getCredentialStamp());
        assertThrows(AccountSecurityService.InvalidCode.class, () ->
            security.resetPassword(reset, issued.code(), OLD_PASSWORD, OLD_PASSWORD));
    }

    @Test
    void fiveIncorrectAttemptsDisableAnEmailResetCode() {
        var user = customer();
        var challenge = security.requestReset(Channel.EMAIL, user.getEmail()).challengeId();
        String valid = latestMessage().code();
        String wrong = "000000".equals(valid) ? "000001" : "000000";
        for (int attempt = 0; attempt < 5; attempt++) {
            assertThrows(AccountSecurityService.InvalidCode.class, () ->
                security.resetPassword(challenge, wrong, NEW_PASSWORD, NEW_PASSWORD));
        }
        assertThrows(AccountSecurityService.InvalidCode.class, () ->
            security.resetPassword(challenge, valid, NEW_PASSWORD, NEW_PASSWORD));
        assertTrue(passwords.matches(OLD_PASSWORD, user.getPasswordHash()));
    }

    @Test
    void expiredCodeCannotResetPassword() {
        var user = customer();
        var challenge = security.requestReset(Channel.EMAIL, user.getEmail()).challengeId();
        String code = latestMessage().code();
        entityManager.flush();
        entityManager.createQuery("update AccountOtp otp set otp.expiresAt = :past where otp.challengeId = :challenge")
            .setParameter("past", Instant.EPOCH)
            .setParameter("challenge", challenge.toString())
            .executeUpdate();
        entityManager.clear();

        assertThrows(AccountSecurityService.InvalidCode.class, () ->
            security.resetPassword(challenge, code, NEW_PASSWORD, NEW_PASSWORD));
        assertTrue(passwords.matches(OLD_PASSWORD, users.findById(user.getId()).orElseThrow().getPasswordHash()));
    }

    @Test
    void mobileSignInOpensTheSameProfileAsEmailAndRejectsCodeReplay() throws Exception {
        var user = customer();
        String mobile = "+919000000092";
        var mobileChange = security.requestContact(user.getId(), Channel.SMS, mobile).challengeId();
        security.confirmContact(user.getId(), Channel.SMS, mobileChange, latestMessage().code());
        var mvc = MockMvcBuilders.webAppContextSetup(webContext).addFilters(springSecurityFilterChain).build();
        var csrf = mvc.perform(get("/api/auth/csrf")).andReturn().getResponse();
        var cookie = csrf.getCookie("XSRF-TOKEN");
        assertNotNull(cookie);
        String token = JsonPath.read(csrf.getContentAsString(), "$.token");
        for (String invalid : new String[]{"900000009", "+919000000092", "9000a00092", "90000000921"}) {
            mvc.perform(post("/api/auth/mobile-login/request").cookie(cookie).header("X-XSRF-TOKEN", token)
                    .contentType(MediaType.APPLICATION_JSON).content("""
                        {"mobile":"%s"}
                        """.formatted(invalid)))
                .andExpect(status().isBadRequest());
        }
        mvc.perform(post("/api/auth/password-reset/request").cookie(cookie).header("X-XSRF-TOKEN", token)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"channel\":\"EMAIL\",\"identifier\":\"someone@example.com\"}"))
            .andExpect(status().isBadRequest());
        mvc.perform(post("/api/auth/register").cookie(cookie).header("X-XSRF-TOKEN", token)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"fullName\":\"Validation Test\",\"email\":\"someone@gmail.com.example\",\"password\":\"test-password\"}"))
            .andExpect(status().isBadRequest());
        var issued = mvc.perform(post("/api/auth/mobile-login/request").cookie(cookie).header("X-XSRF-TOKEN", token)
                .contentType(MediaType.APPLICATION_JSON).content("""
                    {"mobile":"%s"}
                    """.formatted(mobile.substring(3))))
            .andExpect(status().isAccepted())
            .andExpect(jsonPath("$.code").doesNotExist())
            .andExpect(jsonPath("$.demoCode").doesNotExist()).andReturn();
        String challenge = JsonPath.read(issued.getResponse().getContentAsString(), "$.challengeId");
        String body = """
            {"challengeId":"%s","code":"%s"}
            """.formatted(challenge, latestMessage().code());
        var mobileLogin = mvc.perform(post("/api/auth/mobile-login/confirm").cookie(cookie).header("X-XSRF-TOKEN", token)
                .contentType(MediaType.APPLICATION_JSON).content(body))
            .andExpect(status().isOk()).andExpect(jsonPath("$.id").value(user.getId().intValue()))
            .andReturn();
        var session = (MockHttpSession) mobileLogin.getRequest().getSession(false);
        assertNotNull(session);
        mvc.perform(get("/api/auth/me").session(session))
            .andExpect(status().isOk()).andExpect(jsonPath("$.id").value(user.getId().intValue()))
            .andExpect(jsonPath("$.email").value(user.getEmail()));
        mvc.perform(post("/api/auth/login").cookie(cookie).header("X-XSRF-TOKEN", token)
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"email":"%s","password":"%s"}
                    """.formatted(user.getEmail(), OLD_PASSWORD)))
            .andExpect(status().isOk()).andExpect(jsonPath("$.id").value(user.getId().intValue()));
        mvc.perform(post("/api/auth/mobile-login/confirm").cookie(cookie).header("X-XSRF-TOKEN", token)
                .contentType(MediaType.APPLICATION_JSON).content(body))
            .andExpect(status().isBadRequest());
    }

    private OtpDelivery.Message latestMessage() {
        return events.stream(OtpDelivery.Message.class).reduce((previous, next) -> next).orElseThrow();
    }

    private User customer() {
        var user = new User();
        user.setFullName("Security Test");
        user.setEmail(UUID.randomUUID() + "@gmail.com");
        user.setPasswordHash(passwords.encode(OLD_PASSWORD));
        return users.save(user);
    }
}
