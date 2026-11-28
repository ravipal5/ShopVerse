package com.shopverse.user.service;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.shopverse.user.entity.AccountOtp;
import com.shopverse.user.entity.AccountOtp.Purpose;
import com.shopverse.user.entity.User;
import com.shopverse.user.repository.AccountOtpRepository;
import com.shopverse.user.repository.UserRepository;
import com.shopverse.user.service.OtpDelivery.Channel;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Instant;
import java.util.HexFormat;
import java.util.Locale;
import java.util.Objects;
import java.util.UUID;

@Service
public class AccountSecurityService {
    private static final SecureRandom RANDOM = new SecureRandom();
    private static final String INVALID_CODE = "The code is incorrect, expired, or already used.";

    private final UserRepository users;
    private final AccountOtpRepository codes;
    private final PasswordEncoder passwords;
    private final OtpDelivery delivery;
    private final ApplicationEventPublisher events;
    private final byte[] secret;

    public AccountSecurityService(UserRepository users, AccountOtpRepository codes, PasswordEncoder passwords,
            OtpDelivery delivery, ApplicationEventPublisher events,
            @Value("${SHOPVERSE_OTP_SECRET:}") String secret) {
        this.users = users;
        this.codes = codes;
        this.passwords = passwords;
        this.delivery = delivery;
        this.events = events;
        this.secret = delivery.isDemoMode() ? RANDOM.generateSeed(32) : secret.getBytes(StandardCharsets.UTF_8);
    }

    @Transactional(readOnly = true)
    public SecuritySettings settings(Long userId) {
        var user = users.findById(userId).orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED));
        return new SecuritySettings(user.getEmail(), user.getMobile(), available(Channel.EMAIL), available(Channel.SMS));
    }

    @Transactional
    public Challenge requestContact(Long userId, Channel channel, String destination) {
        if (!available(channel)) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "This verification channel is unavailable.");
        }
        var user = lockUser(userId);
        var current = channel == Channel.EMAIL ? user.getEmail() : user.getMobile();
        if (Objects.equals(current, destination)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Enter a different contact.");
        }
        Challenge challenge = issue(user, contactPurpose(channel), channel, destination, destination);
        if (challenge == null) {
            throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS, "Wait before requesting another code.");
        }
        return challenge;
    }

    @Transactional(noRollbackFor = InvalidCode.class)
    public AccountPrincipal confirmContact(Long userId, Channel channel, UUID challenge, String code) {
        var user = lockUser(userId);
        var otp = verify(user, contactPurpose(channel), challenge, code);
        String contact = otp.getNewContact();
        if (channel == Channel.EMAIL ? users.existsByEmailIgnoreCase(contact) : users.existsByMobile(contact)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "This contact is already in use.");
        }
        if (channel == Channel.EMAIL) user.setEmail(contact);
        else user.setMobile(contact);
        otp.consume();
        user.rotateCredentialStamp();
        try {
            users.flush();
        } catch (DataIntegrityViolationException exception) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "This contact is already in use.");
        }
        var principal = new AccountPrincipal(user);
        principal.eraseCredentials();
        return principal;
    }

    @Transactional
    public void changePassword(Long userId, String oldPassword, String newPassword, String confirmation) {
        validateNewPassword(newPassword, confirmation);
        var user = lockUser(userId);
        checkPassword(user, oldPassword);
        updatePassword(user, newPassword);
    }

    @Transactional
    public Challenge requestReset(Channel channel, String identifier) {
        if (!available(channel)) return fallbackChallenge();
        String normalized = identifier.strip();
        var account = channel == Channel.EMAIL
            ? users.findForUpdateByEmailIgnoreCase(normalized.toLowerCase(Locale.ROOT))
            : users.findForUpdateByMobile(normalized);
        if (account.isEmpty()) return fallbackChallenge();
        var user = account.get();
        if (user.isAdministrator() && delivery.isDemoMode()) return fallbackChallenge();
        String destination = channel == Channel.EMAIL ? user.getEmail() : user.getMobile();
        Challenge challenge = issue(user, Purpose.PASSWORD_RESET, channel, destination, null);
        return challenge == null ? fallbackChallenge() : challenge;
    }

    @Transactional
    public Challenge requestMobileLogin(String mobile) {
        if (!available(Channel.SMS)) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Mobile sign-in is unavailable.");
        }
        return users.findForUpdateByMobile(mobile)
            .filter(user -> !user.isAdministrator() || !delivery.isDemoMode())
            .map(user -> issue(user, Purpose.MOBILE_LOGIN, Channel.SMS, user.getMobile(), null))
            .orElseGet(this::fallbackChallenge);
    }

    @Transactional(noRollbackFor = InvalidCode.class)
    public AccountPrincipal confirmMobileLogin(UUID challenge, String code) {
        var user = codes.findAccountId(challenge.toString(), Purpose.MOBILE_LOGIN)
            .flatMap(users::findForUpdateById).orElseThrow(InvalidCode::new);
        verify(user, Purpose.MOBILE_LOGIN, challenge, code).consume();
        return new AccountPrincipal(user);
    }

    @Transactional(noRollbackFor = InvalidCode.class)
    public void resetPassword(UUID challenge, String code, String newPassword, String confirmation) {
        validateNewPassword(newPassword, confirmation);
        var user = codes.findAccountId(challenge.toString(), Purpose.PASSWORD_RESET)
            .flatMap(users::findForUpdateById).orElseThrow(InvalidCode::new);
        var otp = verify(user, Purpose.PASSWORD_RESET, challenge, code);
        updatePassword(user, newPassword);
        otp.consume();
    }

    private Challenge issue(User user, Purpose purpose, Channel channel, String recipient, String newContact) {
        Instant now = Instant.now();
        var otp = codes.findByUser_IdAndPurpose(user.getId(), purpose).orElseGet(() -> new AccountOtp(user, purpose));
        if (!otp.canSend(now)) return null;
        UUID challenge = UUID.randomUUID();
        String code = generateCode();
        otp.issue(challenge, digest(challenge, code), newContact, now);
        codes.save(otp);
        if (delivery.isDemoMode()) return new Challenge(challenge, code);
        events.publishEvent(new OtpDelivery.Message(channel, recipient, code));
        return new Challenge(challenge, null);
    }

    private Challenge fallbackChallenge() {
        return new Challenge(UUID.randomUUID(), null);
    }

    private String generateCode() {
        return String.format(Locale.ROOT, "%06d", RANDOM.nextInt(1_000_000));
    }

    @JsonInclude(JsonInclude.Include.NON_NULL)
    public record Challenge(UUID challengeId, String demoCode) {
        @Override
        public String toString() { return "OTP challenge " + challengeId; }
    }

    private AccountOtp verify(User user, Purpose purpose, UUID challenge, String code) {
        var otp = codes.findByUser_IdAndPurpose(user.getId(), purpose)
            .filter(value -> challenge.toString().equals(value.getChallengeId()) && value.isActive(Instant.now()))
            .orElseThrow(InvalidCode::new);
        if (secret.length < 32 || !MessageDigest.isEqual(
                digest(challenge, code).getBytes(StandardCharsets.US_ASCII),
                otp.getCodeDigest().getBytes(StandardCharsets.US_ASCII))) {
            otp.recordFailure();
            throw new InvalidCode();
        }
        return otp;
    }

    private void validateNewPassword(String password, String confirmation) {
        if (!password.equals(confirmation)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "The new passwords do not match.");
        }
        if (password.getBytes(StandardCharsets.UTF_8).length > 72) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "The password exceeds the 72-byte limit.");
        }
    }

    private void updatePassword(User user, String password) {
        user.setPasswordHash(passwords.encode(password));
        user.rotateCredentialStamp();
    }

    private void checkPassword(User user, String password) {
        if (password.getBytes(StandardCharsets.UTF_8).length > 72 || !passwords.matches(password, user.getPasswordHash())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Current password is incorrect.");
        }
    }

    private User lockUser(Long id) {
        return users.findForUpdateById(id).orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED));
    }

    private boolean available(Channel channel) {
        return secret.length >= 32 && delivery.available(channel);
    }

    private Purpose contactPurpose(Channel channel) {
        return channel == Channel.EMAIL ? Purpose.EMAIL_CHANGE : Purpose.MOBILE_CHANGE;
    }

    private String digest(UUID challenge, String code) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(secret, "HmacSHA256"));
            return HexFormat.of().formatHex(mac.doFinal((challenge + ":" + code).getBytes(StandardCharsets.US_ASCII)));
        } catch (GeneralSecurityException exception) {
            throw new IllegalStateException("OTP signing is unavailable", exception);
        }
    }

    public record SecuritySettings(String email, String mobile, boolean emailOtpAvailable, boolean smsOtpAvailable) {}

    public static final class InvalidCode extends ResponseStatusException {
        InvalidCode() { super(HttpStatus.BAD_REQUEST, INVALID_CODE); }
    }
}
