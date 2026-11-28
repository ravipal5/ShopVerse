
package com.shopverse.user.dto;

import java.time.LocalDateTime;

public class RegisterResponse {

    private final Long id;
    private final String fullName;
    private final String email;
    private final LocalDateTime createdAt;

    public RegisterResponse(
            Long id,
            String fullName,
            String email,
            LocalDateTime createdAt) {
        this.id = id;
        this.fullName = fullName;
        this.email = email;
        this.createdAt = createdAt;
    }

    public Long getId() {
        return id;
    }

    public String getFullName() {
        return fullName;
    }

    public String getEmail() {
        return email;
    }

    public LocalDateTime getCreatedAt() {
        return createdAt;
    }
}
