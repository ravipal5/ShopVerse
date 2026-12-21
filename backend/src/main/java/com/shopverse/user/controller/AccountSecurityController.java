package com.shopverse.user.controller;

import com.shopverse.user.dto.ContactRules;
import com.shopverse.user.service.AccountPrincipal;
import com.shopverse.user.service.AccountSecurityService;
import com.shopverse.user.service.AccountSecurityService.Challenge;
import com.shopverse.user.service.OtpDelivery.Channel;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.util.Locale;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.http.ResponseEntity;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
public class AccountSecurityController {
    private final AccountSecurityService security;

    public AccountSecurityController(AccountSecurityService security) {
        this.security = security;
    }

    @GetMapping("/api/account/security")
    public AccountSecurityService.SecuritySettings settings(@AuthenticationPrincipal AccountPrincipal principal) {
        return security.settings(principal.accountId());
    }

    @PostMapping("/api/account/security/contact-authorization/request")
    @ResponseStatus(HttpStatus.ACCEPTED)
    public Challenge contactAuthorization(
            @AuthenticationPrincipal AccountPrincipal principal, @Valid @RequestBody ContactAuthorization request) {
        return security.requestContactAuthorization(principal.accountId(), request.channel());
    }

    @PostMapping("/api/account/security/email/request")
    @ResponseStatus(HttpStatus.ACCEPTED)
    public Challenge email(
            @AuthenticationPrincipal AccountPrincipal principal, @Valid @RequestBody EmailChange request) {
        return security.requestContact(
                principal.accountId(),
                Channel.EMAIL,
                request.email().strip().toLowerCase(Locale.ROOT),
                request.password(),
                request.recoveryChallengeId(),
                request.recoveryCode());
    }

    @PostMapping("/api/account/security/mobile/request")
    @ResponseStatus(HttpStatus.ACCEPTED)
    public Challenge mobile(
            @AuthenticationPrincipal AccountPrincipal principal, @Valid @RequestBody MobileChange request) {
        return security.requestContact(
                principal.accountId(),
                Channel.SMS,
                ContactRules.indianNumber(request.mobile()),
                request.password(),
                request.recoveryChallengeId(),
                request.recoveryCode());
    }

    @PostMapping("/api/account/security/{contact}/confirm")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void confirm(
            @AuthenticationPrincipal AccountPrincipal principal,
            @PathVariable String contact,
            @Valid @RequestBody OtpConfirmation request,
            HttpServletRequest servletRequest,
            HttpServletResponse servletResponse) {
        Channel channel = switch (contact) {
            case "email" -> Channel.EMAIL;
            case "mobile" -> Channel.SMS;
            default -> throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        };
        var updated = security.confirmContact(principal.accountId(), channel, request.challengeId(), request.code());
        var authentication = UsernamePasswordAuthenticationToken.authenticated(updated, null, updated.getAuthorities());
        AuthController.saveSession(authentication, servletRequest, servletResponse);
    }

    @PutMapping("/api/account/security/password")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void password(
            @AuthenticationPrincipal AccountPrincipal principal, @Valid @RequestBody PasswordChange request) {
        security.changePassword(
                principal.accountId(), request.oldPassword(), request.newPassword(), request.confirmation());
    }

    @PostMapping("/api/auth/password-reset/request")
    @ResponseStatus(HttpStatus.ACCEPTED)
    public Challenge resetRequest(@Valid @RequestBody ResetRequest request) {
        boolean email = request.channel() == Channel.EMAIL;
        String value = request.identifier();
        if (!value.matches(email ? ContactRules.EMAIL : ContactRules.MOBILE)) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST, email ? ContactRules.EMAIL_MESSAGE : ContactRules.MOBILE_MESSAGE);
        }
        return security.requestReset(request.channel(), email ? value : ContactRules.indianNumber(value));
    }

    @PostMapping("/api/auth/password-reset/confirm")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void resetConfirm(@Valid @RequestBody ResetConfirmation request) {
        security.resetPassword(request.challengeId(), request.code(), request.newPassword(), request.confirmation());
    }

    @ExceptionHandler(ResponseStatusException.class)
    public ResponseEntity<ProblemDetail> error(ResponseStatusException exception) {
        return ResponseEntity.status(exception.getStatusCode()).body(exception.getBody());
    }

    public record ContactAuthorization(@NotNull Channel channel) {}

    public record EmailChange(
            @NotBlank
            @Email
            @Size(max = 255)
            @Pattern(regexp = ContactRules.EMAIL, message = ContactRules.EMAIL_MESSAGE)
            String email,

            @Size(max = 72) String password,
            UUID recoveryChallengeId,
            @Pattern(regexp = "[0-9]{6}") String recoveryCode) {}

    public record MobileChange(
            @NotBlank @Pattern(regexp = ContactRules.MOBILE, message = ContactRules.MOBILE_MESSAGE)
            String mobile,

            @Size(max = 72) String password,
            UUID recoveryChallengeId,
            @Pattern(regexp = "[0-9]{6}") String recoveryCode) {}

    public record OtpConfirmation(
            @NotNull UUID challengeId,
            @NotBlank @Pattern(regexp = "[0-9]{6}") String code) {}

    public record PasswordChange(
            @NotBlank @Size(max = 72) String oldPassword,
            @NotBlank @Size(min = 8, max = 72) String newPassword,
            @NotBlank @Size(max = 72) String confirmation) {}

    public record ResetRequest(
            @NotNull Channel channel,
            @NotBlank @Size(max = 255) String identifier) {}

    public record ResetConfirmation(
            @NotNull UUID challengeId,
            @NotBlank @Pattern(regexp = "[0-9]{6}") String code,
            @NotBlank @Size(min = 8, max = 72) String newPassword,
            @NotBlank @Size(max = 72) String confirmation) {}
}
