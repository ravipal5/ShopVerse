package com.shopverse.user.service;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.shopverse.user.dto.RegisterRequest;
import com.shopverse.user.entity.AccountOtp;
import com.shopverse.user.entity.AccountOtp.Purpose;
import com.shopverse.user.entity.User;
import com.shopverse.user.repository.AccountOtpRepository;
import com.shopverse.user.repository.UserRepository;
import com.shopverse.user.service.OtpDelivery.Channel;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Instant;
import java.util.HexFormat;
import java.util.Locale;
import java.util.Objects;
import java.util.UUID;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@Service
public class AccountSecurityService {
    private static final SecureRandom RANDOM = new SecureRandom();
    private static final String INVALID_CODE = "The code is incorrect, expired, or already used.";

    private final JdbcTemplate db;
    private final UserRepository users;
    private final AccountOtpRepository codes;
    private final PasswordEncoder passwords;
    private final OtpDelivery delivery;
    private final ApplicationEventPublisher events;
    private final byte[] secret;

    public AccountSecurityService(
            JdbcTemplate db,
            UserRepository users,
            AccountOtpRepository codes,
            PasswordEncoder passwords,
            OtpDelivery delivery,
            ApplicationEventPublisher events,
            @Value("${SHOPVERSE_OTP_SECRET:}") String secret) {
        this.db = db;
        this.users = users;
        this.codes = codes;
        this.passwords = passwords;
        this.delivery = delivery;
        this.events = events;
        this.secret = delivery.isDemoMode() ? RANDOM.generateSeed(32) : secret.getBytes(StandardCharsets.UTF_8);
    }

    // A signup challenge has no user or session until the SMS code succeeds.
    @Transactional(noRollbackFor = ResponseStatusException.class)
    public Challenge requestRegistration(RegisterRequest request, String mobile) {
        String email = request.getEmail().strip().toLowerCase(Locale.ROOT);
        if (request.getPassword().getBytes(StandardCharsets.UTF_8).length > 72) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Password exceeds 72 bytes.");
        }
        if (users.existsByEmailIgnoreCase(email) || users.existsByMobile(mobile)) {
            throw new ResponseStatusException(
                    HttpStatus.CONFLICT, "Email or mobile already registered. Please sign in.");
        }
        if (!available(Channel.SMS)) {
            throw new ResponseStatusException(
                    HttpStatus.SERVICE_UNAVAILABLE, "SMS verification is unavailable. Please try again later.");
        }
        UUID id = UUID.randomUUID();
        String code = generateCode();
        int accepted = db.update(
                """
                INSERT INTO registration_otps AS prior
                    (mobile, challenge, code_digest, full_name, email, password_hash, issued, window_start, sends, attempts)
                VALUES (?, ?, ?, ?, ?, ?, now(), now(), 1, 5)
                ON CONFLICT (mobile) DO UPDATE SET
                    challenge = excluded.challenge, code_digest = excluded.code_digest, remote_id = null,
                    full_name = excluded.full_name, email = excluded.email, password_hash = excluded.password_hash,
                    issued = now(), attempts = 5,
                    window_start = CASE WHEN prior.window_start <= now() - interval '1 hour' THEN now() ELSE prior.window_start END,
                    sends = CASE WHEN prior.window_start <= now() - interval '1 hour' THEN 1 ELSE prior.sends + 1 END
                WHERE prior.issued <= now() - interval '60 seconds'
                    AND (prior.sends < 3 OR prior.window_start <= now() - interval '1 hour')
                """,
                mobile,
                id,
                digest(id, code),
                request.getFullName().strip(),
                email,
                passwords.encode(request.getPassword()));
        if (accepted == 0) {
            throw new ResponseStatusException(
                    HttpStatus.TOO_MANY_REQUESTS,
                    "Please wait before requesting another SMS. Limit: three codes per hour.");
        }
        if (delivery.isDemoMode()) return new Challenge(id, code, Channel.SMS);
        try {
            if (delivery.usesMessageCentral(Channel.SMS)) {
                String remoteId = delivery.startMessageCentralVerification(mobile);
                db.update(
                        "UPDATE registration_otps SET remote_id = ?, code_digest = NULL WHERE challenge = ?",
                        remoteId,
                        id);
            } else {
                delivery.deliver(new OtpDelivery.Message(Channel.SMS, mobile, code));
            }
        } catch (ResponseStatusException failure) {
            db.update("UPDATE registration_otps SET attempts = 0, code_digest = NULL WHERE challenge = ?", id);
            throw failure;
        }
        return new Challenge(id, null, Channel.SMS);
    }

    @Transactional(noRollbackFor = InvalidCode.class)
    public AccountPrincipal confirmRegistration(UUID id, String code) {
        var pending = db.queryForList("""
                UPDATE registration_otps SET attempts = attempts - 1
                WHERE challenge = ? AND attempts > 0 AND issued > now() - interval '10 minutes'
                RETURNING mobile, full_name, email, password_hash, code_digest, remote_id
                """, id);
        if (pending.isEmpty() || !available(Channel.SMS)) throw new InvalidCode();
        var row = pending.getFirst();
        String remoteId = (String) row.get("remote_id");
        boolean valid = remoteId != null
                ? delivery.verifyMessageCentralCode(remoteId, code)
                : row.get("code_digest") instanceof String expected
                        && MessageDigest.isEqual(
                                digest(id, code).getBytes(StandardCharsets.US_ASCII),
                                expected.getBytes(StandardCharsets.US_ASCII));
        if (!valid) throw new InvalidCode();
        var user = new User();
        user.setEmail((String) row.get("email"));
        user.setFullName((String) row.get("full_name"));
        user.setPasswordHash((String) row.get("password_hash"));
        user.setMobile((String) row.get("mobile"));
        user.markMobileVerified();
        try {
            users.saveAndFlush(user);
        } catch (DataIntegrityViolationException conflict) {
            throw new ResponseStatusException(
                    HttpStatus.CONFLICT, "Email or mobile already registered. Please sign in.");
        }
        db.update("DELETE FROM registration_otps WHERE challenge = ?", id);
        return new AccountPrincipal(user);
    }

    @Scheduled(fixedDelay = 600000)
    public void clearExpiredRegistrations() {
        db.update("DELETE FROM registration_otps WHERE issued < now() - interval '1 hour'");
    }

    @Transactional(readOnly = true)
    public SecuritySettings settings(Long userId) {
        var user = users.findById(userId)
                .filter(User::isActive)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED));
        return new SecuritySettings(
                user.getEmail(),
                user.getMobile(),
                user.isMobileVerified(),
                available(Channel.EMAIL),
                available(Channel.SMS));
    }

    @Transactional
    public Challenge requestContactAuthorization(Long userId, Channel channel) {
        var user = lockUser(userId);
        if (channel == Channel.SMS && !user.isMobileVerified()) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST, "Your current mobile number is not verified. Use email instead.");
        }
        if (!available(channel)) {
            throw new ResponseStatusException(
                    HttpStatus.SERVICE_UNAVAILABLE, "This verification channel is unavailable.");
        }
        if (user.isAdministrator() && delivery.isDemoMode()) {
            throw new ResponseStatusException(
                    HttpStatus.SERVICE_UNAVAILABLE, "Use your current password or a configured verification provider.");
        }
        var challenge = issue(
                user,
                Purpose.CONTACT_AUTHORIZATION,
                channel,
                channel == Channel.EMAIL ? user.getEmail() : user.getMobile(),
                null);
        if (challenge == null)
            throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS, "Wait before requesting another code.");
        return challenge;
    }

    @Transactional(noRollbackFor = InvalidCode.class)
    public Challenge requestContact(
            Long userId,
            Channel channel,
            String destination,
            String password,
            UUID recoveryChallengeId,
            String recoveryCode) {
        var user = lockUser(userId);
        Channel deliveryChannel = channel == Channel.SMS && !available(Channel.SMS) ? Channel.EMAIL : channel;
        if (!available(deliveryChannel)) {
            throw new ResponseStatusException(
                    HttpStatus.SERVICE_UNAVAILABLE, "No available verification channel. Please try again later.");
        }
        var current = channel == Channel.EMAIL ? user.getEmail() : user.getMobile();
        if (Objects.equals(current, destination)
                && channel == Channel.SMS
                && deliveryChannel == Channel.EMAIL
                && !user.isMobileVerified()) {
            throw new ResponseStatusException(
                    HttpStatus.SERVICE_UNAVAILABLE, "SMS delivery is required to verify your existing mobile number.");
        }
        if (Objects.equals(current, destination) && (channel == Channel.EMAIL || user.isMobileVerified())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Enter a different contact.");
        }
        if (!Objects.equals(current, destination)
                && (channel == Channel.EMAIL
                        ? users.existsByEmailIgnoreCase(destination)
                        : users.existsByMobile(destination))) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "This contact is already in use.");
        }
        AccountOtp authorization = null;
        if (password != null && !password.isBlank()) {
            checkPassword(user, password);
        } else if (recoveryChallengeId != null && recoveryCode != null && recoveryCode.matches("[0-9]{6}")) {
            authorization = verify(user, Purpose.CONTACT_AUTHORIZATION, recoveryChallengeId, recoveryCode);
        } else {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "Enter your current password or verify a code sent to your existing contact.");
        }
        Challenge challenge = issue(
                user,
                contactPurpose(channel),
                deliveryChannel,
                channel == Channel.SMS && deliveryChannel == Channel.EMAIL ? user.getEmail() : destination,
                destination);
        if (challenge == null) {
            throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS, "Wait before requesting another code.");
        }
        if (authorization != null) authorization.consume();
        return challenge;
    }

    @Transactional(noRollbackFor = InvalidCode.class)
    public AccountPrincipal confirmContact(Long userId, Channel channel, UUID challenge, String code) {
        var user = lockUser(userId);
        var otp = verify(user, contactPurpose(channel), challenge, code);
        if (otp.getDeliveryChannel() == null) throw new InvalidCode();
        String contact = otp.getNewContact();
        var current = channel == Channel.EMAIL ? user.getEmail() : user.getMobile();
        if (!Objects.equals(current, contact)
                && (channel == Channel.EMAIL
                        ? users.existsByEmailIgnoreCase(contact)
                        : users.existsByMobile(contact))) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "This contact is already in use.");
        }
        if (channel == Channel.EMAIL) user.setEmail(contact);
        else {
            user.setMobile(contact);
            if (Channel.SMS.name().equals(otp.getDeliveryChannel())) user.markMobileVerified();
        }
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
        String normalized = identifier.strip();
        var account = channel == Channel.EMAIL
                ? users.findForUpdateByEmailIgnoreCase(normalized.toLowerCase(Locale.ROOT))
                : users.findForUpdateByMobile(normalized);
        if (account.isEmpty() || !account.get().isActive()) return fallbackChallenge();
        var user = account.get();
        Channel deliveryChannel = channel == Channel.SMS && (!available(Channel.SMS) || !user.isMobileVerified())
                ? Channel.EMAIL
                : channel;
        if (!available(deliveryChannel)) return fallbackChallenge();
        if (user.isAdministrator() && delivery.isDemoMode()) return fallbackChallenge();
        String destination = deliveryChannel == Channel.EMAIL ? user.getEmail() : user.getMobile();
        Challenge challenge = issue(user, Purpose.PASSWORD_RESET, deliveryChannel, destination, null);
        return challenge == null ? fallbackChallenge() : challenge;
    }

    @Transactional
    public Challenge requestMobileLogin(String mobile, Channel channel) {
        return requestSignIn(users.findForUpdateByMobile(mobile), channel);
    }

    @Transactional
    public Challenge requestEmailLogin(String email) {
        return requestSignIn(
                users.findForUpdateByEmailIgnoreCase(email.strip().toLowerCase(Locale.ROOT)), Channel.EMAIL);
    }

    private Challenge requestSignIn(java.util.Optional<User> account, Channel channel) {
        var user = account.filter(candidate -> !candidate.isAccountDeleted())
                .orElseThrow(() -> new ResponseStatusException(
                        HttpStatus.NOT_FOUND, "No account found. Please create your account."));
        if (user.isSuspended()) {
            throw new ResponseStatusException(
                    HttpStatus.FORBIDDEN, "Your account is suspended. Contact ShopVerse support.");
        }
        Channel deliveryChannel = channel == Channel.SMS && (!available(Channel.SMS) || !user.isMobileVerified())
                ? Channel.EMAIL
                : channel;
        if (!available(deliveryChannel)) {
            throw new ResponseStatusException(
                    HttpStatus.SERVICE_UNAVAILABLE,
                    channel == Channel.SMS
                            ? "SMS sign-in is unavailable. Try the email code option."
                            : "Email code delivery is unavailable.");
        }
        if (user.isAdministrator() && delivery.isDemoMode()) return fallbackChallenge();
        var challenge = issue(
                user,
                Purpose.MOBILE_LOGIN,
                deliveryChannel,
                deliveryChannel == Channel.SMS ? user.getMobile() : user.getEmail(),
                null);
        if (challenge == null)
            throw new ResponseStatusException(
                    HttpStatus.TOO_MANY_REQUESTS,
                    "Too many sign-in codes requested. Please wait before trying again or sign in with your password.");
        return challenge;
    }

    @Transactional(noRollbackFor = InvalidCode.class)
    public AccountPrincipal confirmMobileLogin(UUID challenge, String code) {
        var user = codes.findAccountId(challenge.toString(), Purpose.MOBILE_LOGIN)
                .flatMap(users::findForUpdateById)
                .orElseThrow(InvalidCode::new);
        verify(user, Purpose.MOBILE_LOGIN, challenge, code).consume();
        return new AccountPrincipal(user);
    }

    @Transactional(noRollbackFor = InvalidCode.class)
    public void resetPassword(UUID challenge, String code, String newPassword, String confirmation) {
        validateNewPassword(newPassword, confirmation);
        var user = codes.findAccountId(challenge.toString(), Purpose.PASSWORD_RESET)
                .flatMap(users::findForUpdateById)
                .orElseThrow(InvalidCode::new);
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
        otp.issue(challenge, digest(challenge, code), newContact, channel.name(), now);
        if (delivery.usesMessageCentral(channel)) {
            otp.useMessageCentralVerification(delivery.startMessageCentralVerification(recipient));
            codes.save(otp);
            return new Challenge(challenge, null, channel);
        }
        codes.save(otp);
        if (delivery.isDemoMode()) return new Challenge(challenge, code, channel);
        events.publishEvent(new OtpDelivery.Message(channel, recipient, code));
        return new Challenge(challenge, null, channel);
    }

    private Challenge fallbackChallenge() {
        return new Challenge(UUID.randomUUID(), null, null);
    }

    private String generateCode() {
        return String.format(Locale.ROOT, "%06d", RANDOM.nextInt(1_000_000));
    }

    @JsonInclude(JsonInclude.Include.NON_NULL)
    public record Challenge(UUID challengeId, String demoCode, Channel deliveryChannel) {
        @Override
        public String toString() {
            return "OTP challenge " + challengeId;
        }
    }

    private AccountOtp verify(User user, Purpose purpose, UUID challenge, String code) {
        if (!user.isActive()) throw new InvalidCode();
        var otp = codes.findByUser_IdAndPurpose(user.getId(), purpose)
                .filter(value -> challenge.toString().equals(value.getChallengeId()) && value.isActive(Instant.now()))
                .orElseThrow(InvalidCode::new);
        String remoteId = otp.getMessageCentralVerificationId();
        boolean valid = secret.length >= 32
                && (remoteId != null
                        ? delivery.verifyMessageCentralCode(remoteId, code)
                        : MessageDigest.isEqual(
                                digest(challenge, code).getBytes(StandardCharsets.US_ASCII),
                                otp.getCodeDigest().getBytes(StandardCharsets.US_ASCII)));
        if (!valid) {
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
        if (password.getBytes(StandardCharsets.UTF_8).length > 72
                || !passwords.matches(password, user.getPasswordHash())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Current password is incorrect.");
        }
    }

    private User lockUser(Long id) {
        return users.findForUpdateById(id)
                .filter(User::isActive)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED));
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

    public record SecuritySettings(
            String email, String mobile, boolean mobileVerified, boolean emailOtpAvailable, boolean smsOtpAvailable) {}

    public static final class InvalidCode extends ResponseStatusException {
        InvalidCode() {
            super(HttpStatus.BAD_REQUEST, INVALID_CODE);
        }
    }
}
