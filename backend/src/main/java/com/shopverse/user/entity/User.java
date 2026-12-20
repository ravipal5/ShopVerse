package com.shopverse.user.entity;

import jakarta.persistence.*;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.time.LocalDateTime;

@Entity
@Table(
        name = "app_users",
        uniqueConstraints = {@UniqueConstraint(name = "uk_app_users_email", columnNames = "email")})
public class User {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @NotBlank
    @Size(max = 100)
    @Column(nullable = false, length = 100)
    private String fullName;

    @NotBlank
    @Email
    @Size(max = 255)
    @Column(nullable = false, length = 255)
    private String email;

    @Column(length = 16, unique = true)
    private String mobile;

    private Boolean mobileVerified;

    @Column(length = 36)
    private String credentialStamp;

    private Boolean administrator;
    private Boolean accountDeleted;
    private Boolean suspended;

    public String getMobile() {
        return mobile;
    }

    public void setMobile(String mobile) {
        if (!java.util.Objects.equals(this.mobile, mobile)) mobileVerified = false;
        this.mobile = mobile;
    }

    public boolean isMobileVerified() {
        return mobile != null && (mobileVerified == null || mobileVerified);
    }

    public void markMobileVerified() {
        if (mobile != null) mobileVerified = true;
    }

    public String getCredentialStamp() {
        return credentialStamp;
    }

    public void rotateCredentialStamp() {
        credentialStamp = java.util.UUID.randomUUID().toString();
    }

    public boolean isAdministrator() {
        return Boolean.TRUE.equals(administrator);
    }

    public boolean isAccountDeleted() {
        return Boolean.TRUE.equals(accountDeleted);
    }

    public boolean isSuspended() {
        return Boolean.TRUE.equals(suspended);
    }

    public boolean isActive() {
        return !isAccountDeleted() && !isSuspended();
    }

    public void setAdministrator(boolean administrator) {
        if (administrator != isAdministrator()) {
            this.administrator = administrator;
            rotateCredentialStamp();
        }
    }

    public void setSuspended(boolean suspended) {
        if (suspended != isSuspended()) {
            this.suspended = suspended;
            rotateCredentialStamp();
        }
    }

    public void grantAdministratorAccess() {
        setAdministrator(true);
    }

    public void deleteAccount(String replacementPasswordHash) {
        accountDeleted = true;
        fullName = "Deleted account";
        email = "deleted-" + java.util.UUID.randomUUID() + "@shopverse.invalid";
        mobile = null;
        mobileVerified = false;
        passwordHash = replacementPasswordHash;
        setNotificationPreferences(false, false);
        preferredPaymentMethod = null;
        rotateCredentialStamp();
    }

    @Column(nullable = false)
    private String passwordHash;

    @Column(nullable = false, updatable = false)
    private LocalDateTime createdAt;

    private Boolean orderNotifications;
    private Boolean recommendationNotifications;

    @Column(length = 24)
    private String preferredPaymentMethod;

    public boolean isOrderNotifications() {
        return orderNotifications == null || orderNotifications;
    }

    public boolean isRecommendationNotifications() {
        return Boolean.TRUE.equals(recommendationNotifications);
    }

    public String getPreferredPaymentMethod() {
        return preferredPaymentMethod == null ? "CASH_ON_DELIVERY" : preferredPaymentMethod;
    }

    public void setNotificationPreferences(boolean orders, boolean recommendations) {
        orderNotifications = orders;
        recommendationNotifications = recommendations;
    }

    public void setPreferredPaymentMethod(String method) {
        preferredPaymentMethod = method;
    }

    public User() {}

    @PrePersist
    protected void onCreate() {
        createdAt = LocalDateTime.now();
    }

    public Long getId() {
        return id;
    }

    public String getFullName() {
        return fullName;
    }

    public void setFullName(String fullName) {
        this.fullName = fullName;
    }

    public String getEmail() {
        return email;
    }

    public void setEmail(String email) {
        this.email = email;
    }

    public String getPasswordHash() {
        return passwordHash;
    }

    public void setPasswordHash(String passwordHash) {
        this.passwordHash = passwordHash;
    }

    public LocalDateTime getCreatedAt() {
        return createdAt;
    }
}
