
package com.shopverse.user.dto;

import com.shopverse.user.dto.AuthStatusResponse;
import org.springframework.security.authentication.AnonymousAuthenticationToken;

public class AuthStatusResponse {

    private final boolean authenticated;
    private final Long id;
    private final String fullName;
    private final String email;

    public AuthStatusResponse(
            boolean authenticated,
            Long id,
            String fullName,
            String email) {
        this.authenticated = authenticated;
        this.id = id;
        this.fullName = fullName;
        this.email = email;
    }

    public boolean isAuthenticated() {
        return authenticated;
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
}
