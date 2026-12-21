package com.shopverse.user.dto;

import jakarta.validation.constraints.AssertTrue;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

public class LoginRequest {

    @Email(message = "Please provide a valid email address")
    @Pattern(regexp = ContactRules.EMAIL, message = ContactRules.EMAIL_MESSAGE)
    @Size(max = 255, message = "Email cannot exceed 255 characters")
    private String email;

    @Pattern(regexp = ContactRules.MOBILE, message = ContactRules.MOBILE_MESSAGE)
    private String mobile;

    @AssertTrue(message = "Provide either an email address or a mobile number.")
    public boolean isSingleContact() {
        return (email != null && !email.isBlank()) ^ (mobile != null && !mobile.isBlank());
    }

    @NotBlank(message = "Password is required")
    @Size(max = 72, message = "Password cannot exceed 72 characters")
    private String password;

    public LoginRequest() {}

    public String getEmail() {
        return email;
    }

    public void setEmail(String email) {
        this.email = email;
    }

    public String getMobile() {
        return mobile;
    }

    public void setMobile(String mobile) {
        this.mobile = mobile;
    }

    public String getPassword() {
        return password;
    }

    public void setPassword(String password) {
        this.password = password;
    }
}
