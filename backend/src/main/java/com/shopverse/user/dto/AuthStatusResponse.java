
package com.shopverse.user.dto;

public class AuthStatusResponse {

    private final boolean authenticated;
    private final Long id;
    private final String fullName;
    private final String email;
    private final boolean admin;

    public AuthStatusResponse(
            boolean authenticated,
            Long id,
            String fullName,
            String email, boolean admin) {
        this.authenticated = authenticated;
        this.id = id;
        this.fullName = fullName;
        this.email = email;
        this.admin = admin;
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

    public boolean isAdmin() { return admin; }
}
