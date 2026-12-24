package com.shopverse.user.controller;

import com.shopverse.user.dto.AuthStatusResponse;
import com.shopverse.user.dto.ContactRules;
import com.shopverse.user.dto.LoginRequest;
import com.shopverse.user.dto.LoginResponse;
import com.shopverse.user.dto.RegisterRequest;
import com.shopverse.user.entity.User;
import com.shopverse.user.repository.UserRepository;
import com.shopverse.user.service.AccountPresence;
import com.shopverse.user.service.AccountPrincipal;
import com.shopverse.user.service.AccountSecurityService;
import com.shopverse.user.service.AccountSecurityService.Challenge;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.authentication.AnonymousAuthenticationToken;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.authentication.DisabledException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContext;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;
import org.springframework.security.web.context.SecurityContextRepository;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/auth")
public class AuthController {

    private final UserRepository userRepository;
    private final AuthenticationManager authenticationManager;
    private final AccountSecurityService accountSecurity;
    private final AccountPresence presence;

    private static final SecurityContextRepository SECURITY_CONTEXT_REPOSITORY =
            new HttpSessionSecurityContextRepository();

    public AuthController(
            UserRepository userRepository,
            AuthenticationManager authenticationManager,
            AccountSecurityService accountSecurity,
            AccountPresence presence) {
        this.userRepository = userRepository;
        this.authenticationManager = authenticationManager;
        this.accountSecurity = accountSecurity;
        this.presence = presence;
    }

    public static class SignupRequest extends RegisterRequest {
        @NotBlank
        @Pattern(regexp = ContactRules.MOBILE, message = ContactRules.MOBILE_MESSAGE)
        private String mobile;

        public String getMobile() {
            return mobile;
        }

        public void setMobile(String mobile) {
            this.mobile = mobile;
        }
    }

    @PostMapping("/register/request")
    @ResponseStatus(HttpStatus.ACCEPTED)
    public Challenge startRegistration(@Valid @RequestBody SignupRequest request) {
        return accountSecurity.requestRegistration(request, ContactRules.indianNumber(request.getMobile()));
    }

    @PostMapping("/register")
    @ResponseStatus(HttpStatus.CREATED)
    public LoginResponse register(
            @Valid @RequestBody MobileLoginConfirmation confirmation,
            HttpServletRequest request,
            HttpServletResponse response) {
        var principal = accountSecurity.confirmRegistration(confirmation.challengeId(), confirmation.code());
        principal.eraseCredentials();
        var authentication =
                UsernamePasswordAuthenticationToken.authenticated(principal, null, principal.getAuthorities());
        return openSession(authentication, request, response);
    }

    @PostMapping("/login")
    public ResponseEntity<?> login(
            @Valid @RequestBody LoginRequest request,
            HttpServletRequest httpRequest,
            HttpServletResponse httpResponse) {

        try {
            boolean byMobile =
                    request.getMobile() != null && !request.getMobile().isBlank();
            String identifier = byMobile
                    ? ContactRules.indianNumber(request.getMobile())
                    : request.getEmail().trim().toLowerCase(Locale.ROOT);

            if ((byMobile ? userRepository.findByMobile(identifier) : userRepository.findByEmailIgnoreCase(identifier))
                    .filter(user -> !user.isAccountDeleted())
                    .isEmpty()) {
                return ResponseEntity.status(HttpStatus.NOT_FOUND)
                        .body(Map.of(
                                "message",
                                "No account found. Please create your account.",
                                "code",
                                "ACCOUNT_NOT_FOUND"));
            }

            Authentication authentication = authenticationManager.authenticate(
                    new UsernamePasswordAuthenticationToken(identifier, request.getPassword()));

            return ResponseEntity.ok(openSession(authentication, httpRequest, httpResponse));

        } catch (DisabledException exception) {
            SecurityContextHolder.clearContext();
            return ResponseEntity.status(HttpStatus.FORBIDDEN)
                    .body(Map.of("message", "Your account is suspended. Contact ShopVerse support."));
        } catch (BadCredentialsException exception) {
            SecurityContextHolder.clearContext();

            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body(Map.of("message", "Invalid login credentials"));
        }
    }

    @PostMapping("/mobile-login/request")
    @ResponseStatus(HttpStatus.ACCEPTED)
    public Challenge requestMobileLogin(@Valid @RequestBody MobileLoginRequest request) {
        return accountSecurity.requestMobileLogin(
                ContactRules.indianNumber(request.mobile()),
                request.channel() == null ? com.shopverse.user.service.OtpDelivery.Channel.SMS : request.channel());
    }

    @PostMapping("/email-login/request")
    @ResponseStatus(HttpStatus.ACCEPTED)
    public Challenge requestEmailLogin(@Valid @RequestBody EmailLoginRequest request) {
        return accountSecurity.requestEmailLogin(request.email());
    }

    @PostMapping({"/mobile-login/confirm", "/email-login/confirm"})
    public LoginResponse confirmMobileLogin(
            @Valid @RequestBody MobileLoginConfirmation confirmation,
            HttpServletRequest request,
            HttpServletResponse response) {
        var principal = accountSecurity.confirmMobileLogin(confirmation.challengeId(), confirmation.code());
        principal.eraseCredentials();
        var authentication =
                UsernamePasswordAuthenticationToken.authenticated(principal, null, principal.getAuthorities());
        return openSession(authentication, request, response);
    }

    @ExceptionHandler(ResponseStatusException.class)
    public ResponseEntity<org.springframework.http.ProblemDetail> mobileLoginError(ResponseStatusException exception) {
        return ResponseEntity.status(exception.getStatusCode()).body(exception.getBody());
    }

    @ExceptionHandler(MethodArgumentNotValidException.class)
    public ResponseEntity<Map<String, String>> invalidAuthInput(MethodArgumentNotValidException exception) {
        String message = exception.getBindingResult().getAllErrors().stream()
                .map(org.springframework.validation.ObjectError::getDefaultMessage)
                .filter(Objects::nonNull)
                .findFirst()
                .orElse("Check the sign-in details and try again.");
        return ResponseEntity.badRequest().body(Map.of("message", message));
    }

    private LoginResponse openSession(
            Authentication authentication, HttpServletRequest request, HttpServletResponse response) {
        var principal = (AccountPrincipal) authentication.getPrincipal();
        User user = userRepository
                .findById(principal.accountId())
                .filter(account -> account.isActive()
                        && Objects.equals(account.getCredentialStamp(), principal.credentialStamp())
                        && account.getEmail().equals(principal.getUsername()))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED));
        var previousSession = request.getSession(false);
        if (previousSession != null) presence.end(previousSession.getId());
        saveSession(authentication, request, response);
        presence.mark(request.getSession().getId(), user.getId());
        return new LoginResponse(user.getId(), user.getFullName(), user.getEmail());
    }

    public static void saveSession(
            Authentication authentication, HttpServletRequest request, HttpServletResponse response) {
        if (request.getSession(false) == null) request.getSession(true);
        else request.changeSessionId();

        SecurityContext context = SecurityContextHolder.createEmptyContext();
        context.setAuthentication(authentication);
        SecurityContextHolder.setContext(context);
        SECURITY_CONTEXT_REPOSITORY.saveContext(context, request, response);
    }

    public record MobileLoginRequest(
            @NotBlank @Pattern(regexp = ContactRules.MOBILE, message = ContactRules.MOBILE_MESSAGE)
            String mobile,

            com.shopverse.user.service.OtpDelivery.Channel channel) {}

    public record MobileLoginConfirmation(
            @NotNull UUID challengeId,
            @NotBlank @Pattern(regexp = "[0-9]{6}") String code) {}

    public record EmailLoginRequest(
            @NotBlank @Pattern(regexp = ContactRules.EMAIL, message = ContactRules.EMAIL_MESSAGE)
            String email) {}

    @GetMapping("/me")
    public ResponseEntity<AuthStatusResponse> getCurrentUser(HttpServletRequest request) {

        var authentication = SecurityContextHolder.getContext().getAuthentication();

        if (authentication == null
                || !authentication.isAuthenticated()
                || authentication instanceof AnonymousAuthenticationToken) {

            return ResponseEntity.ok(new AuthStatusResponse(false, null, null, null, false));
        }

        return userRepository
                .findByEmailIgnoreCase(authentication.getName())
                .map(user -> {
                    var session = request.getSession(false);
                    if (session != null) presence.mark(session.getId(), user.getId());
                    return ResponseEntity.ok(new AuthStatusResponse(
                            true,
                            user.getId(),
                            user.getFullName(),
                            user.getEmail(),
                            user.isAdministrator(),
                            user.getMobile(),
                            user.isMobileVerified()));
                })
                .orElseGet(() -> ResponseEntity.ok(new AuthStatusResponse(false, null, null, null, false)));
    }

    @PostMapping("/logout")
    public ResponseEntity<?> logout(HttpServletRequest request, HttpServletResponse response) {

        SecurityContextHolder.clearContext();

        var session = request.getSession(false);
        if (session != null) {
            presence.end(session.getId());
            session.invalidate();
        }

        // Clear the CSRF cookie so the next session obtains a fresh token.
        response.addHeader("Set-Cookie", "XSRF-TOKEN=; Path=/; Max-Age=0; SameSite=Lax");

        return ResponseEntity.ok(Map.of("message", "Logged out successfully"));
    }
}
