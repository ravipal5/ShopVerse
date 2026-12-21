package com.shopverse.user.entity;

import jakarta.persistence.*;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(
        name = "account_otps",
        uniqueConstraints =
                @UniqueConstraint(
                        name = "uk_account_otp_purpose",
                        columnNames = {"user_id", "purpose"}))
public class AccountOtp {
    public enum Purpose {
        EMAIL_CHANGE,
        MOBILE_CHANGE,
        PASSWORD_RESET,
        MOBILE_LOGIN,
        CONTACT_AUTHORIZATION
    }

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "user_id", nullable = false)
    private User user;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 24)
    private Purpose purpose;

    @Column(unique = true, length = 36)
    private String challengeId;

    @Column(length = 64)
    private String codeDigest;

    @Column(unique = true, length = 128)
    private String messageCentralVerificationId;

    @Column(length = 255)
    private String newContact;

    @Column(length = 8)
    private String deliveryChannel;

    @Column(length = 36)
    private String credentialStamp;

    private Instant issuedAt;
    private Instant expiresAt;
    private Instant sendWindowStartedAt;
    private int sendsInWindow;
    private int remainingAttempts;

    protected AccountOtp() {}

    public AccountOtp(User user, Purpose purpose) {
        this.user = user;
        this.purpose = purpose;
    }

    public boolean canSend(Instant now) {
        return (issuedAt == null || !issuedAt.plusSeconds(60).isAfter(now))
                && (sendWindowStartedAt == null
                        || !sendWindowStartedAt.plusSeconds(3600).isAfter(now)
                        || sendsInWindow < 3);
    }

    public void issue(UUID challenge, String digest, String contact, String channel, Instant now) {
        if (sendWindowStartedAt == null
                || !sendWindowStartedAt.plusSeconds(3600).isAfter(now)) {
            sendWindowStartedAt = now;
            sendsInWindow = 0;
        }
        sendsInWindow++;
        challengeId = challenge.toString();
        codeDigest = digest;
        messageCentralVerificationId = null;
        newContact = contact;
        deliveryChannel = channel;
        credentialStamp = user.getCredentialStamp();
        issuedAt = now;
        expiresAt = now.plusSeconds(600);
        remainingAttempts = 5;
    }

    public boolean isActive(Instant now) {
        return (codeDigest != null || messageCentralVerificationId != null)
                && remainingAttempts > 0
                && expiresAt.isAfter(now)
                && java.util.Objects.equals(credentialStamp, user.getCredentialStamp());
    }

    public void recordFailure() {
        if (--remainingAttempts == 0) consume();
    }

    public void consume() {
        codeDigest = null;
        messageCentralVerificationId = null;
        newContact = null;
        remainingAttempts = 0;
    }

    public String getChallengeId() {
        return challengeId;
    }

    public String getCodeDigest() {
        return codeDigest;
    }

    public void useMessageCentralVerification(String verificationId) {
        codeDigest = null;
        messageCentralVerificationId = verificationId;
    }

    public String getMessageCentralVerificationId() {
        return messageCentralVerificationId;
    }

    public String getNewContact() {
        return newContact;
    }

    public String getDeliveryChannel() {
        return deliveryChannel;
    }
}
