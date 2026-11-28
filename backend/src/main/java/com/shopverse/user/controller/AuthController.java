
package com.shopverse.user.controller;

import com.shopverse.user.dto.AuthStatusResponse;
import com.shopverse.user.dto.ContactRules;
import com.shopverse.user.dto.LoginRequest;
import com.shopverse.user.dto.LoginResponse;
import com.shopverse.user.dto.RegisterRequest;
import com.shopverse.user.dto.RegisterResponse;
import com.shopverse.user.entity.User;
import com.shopverse.user.repository.UserRepository;
import com.shopverse.user.service.UserService;
import com.shopverse.user.service.AccountPrincipal;
import com.shopverse.user.service.AccountPresence;
import com.shopverse.user.service.AccountSecurityService;
import com.shopverse.user.service.AccountSecurityService.Challenge;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.authentication.AnonymousAuthenticationToken;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContext;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;
import org.springframework.security.web.context.SecurityContextRepository;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;

@RestController
@RequestMapping("/api/auth")
public class AuthController {

    private final UserService userService;
    private final UserRepository userRepository;
    private final AuthenticationManager authenticationManager;
    private final AccountSecurityService accountSecurity;
    private final AccountPresence presence;

    private static final SecurityContextRepository SECURITY_CONTEXT_REPOSITORY =
            new HttpSessionSecurityContextRepository();

    public AuthController(
            UserService userService,
            UserRepository userRepository,
            AuthenticationManager authenticationManager,
            AccountSecurityService accountSecurity, AccountPresence presence) {
        this.userService = userService;
        this.userRepository = userRepository;
        this.authenticationManager = authenticationManager;
        this.accountSecurity = accountSecurity;
        this.presence = presence;
    }

    @PostMapping("/register")
    public ResponseEntity<?> register(
            @Valid @RequestBody RegisterRequest request) {
        try {
            User user = userService.registerUser(request);

            RegisterResponse response = new RegisterResponse(
                    user.getId(),
                    user.getFullName(),
                    user.getEmail(),
                    user.getCreatedAt()
            );

            return ResponseEntity.status(HttpStatus.CREATED).body(response);

        } catch (IllegalArgumentException exception) {
            return ResponseEntity.status(HttpStatus.CONFLICT)
                    .body(Map.of("message", exception.getMessage()));
        }
    }

    @PostMapping("/login")
    public ResponseEntity<?> login(
            @Valid @RequestBody LoginRequest request,
            HttpServletRequest httpRequest,
            HttpServletResponse httpResponse) {

        try {
            String email = request.getEmail()
                    .trim()
                    .toLowerCase(Locale.ROOT);

            Authentication authentication =
                    authenticationManager.authenticate(
                            new UsernamePasswordAuthenticationToken(
                                    email,
                                    request.getPassword()
                            )
                    );

            return ResponseEntity.ok(openSession(authentication, httpRequest, httpResponse));

        } catch (BadCredentialsException exception) {
            SecurityContextHolder.clearContext();

            return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                    .body(Map.of("message", "Invalid email or password"));
        }
    }

    @PostMapping("/mobile-login/request")
    @ResponseStatus(HttpStatus.ACCEPTED)
    public Challenge requestMobileLogin(@Valid @RequestBody MobileLoginRequest request) {
        return accountSecurity.requestMobileLogin(ContactRules.indianNumber(request.mobile()));
    }

    @PostMapping("/mobile-login/confirm")
    public LoginResponse confirmMobileLogin(@Valid @RequestBody MobileLoginConfirmation confirmation,
            HttpServletRequest request, HttpServletResponse response) {
        var principal = accountSecurity.confirmMobileLogin(confirmation.challengeId(), confirmation.code());
        principal.eraseCredentials();
        var authentication = UsernamePasswordAuthenticationToken.authenticated(principal, null, principal.getAuthorities());
        return openSession(authentication, request, response);
    }

    @ExceptionHandler(ResponseStatusException.class)
    public ResponseEntity<org.springframework.http.ProblemDetail> mobileLoginError(ResponseStatusException exception) {
        return ResponseEntity.status(exception.getStatusCode()).body(exception.getBody());
    }

    private LoginResponse openSession(Authentication authentication, HttpServletRequest request, HttpServletResponse response) {
        var principal = (AccountPrincipal) authentication.getPrincipal();
        User user = userRepository.findById(principal.accountId())
            .filter(account -> Objects.equals(account.getCredentialStamp(), principal.credentialStamp())
                && account.getEmail().equals(principal.getUsername()))
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED));
        var previousSession = request.getSession(false);
        if (previousSession != null) presence.end(previousSession.getId());
        saveSession(authentication, request, response);
        presence.mark(request.getSession().getId(), user.getId());
        return new LoginResponse(user.getId(), user.getFullName(), user.getEmail());
    }

    static void saveSession(Authentication authentication, HttpServletRequest request, HttpServletResponse response) {
        if (request.getSession(false) == null) request.getSession(true);
        else request.changeSessionId();

        SecurityContext context = SecurityContextHolder.createEmptyContext();
        context.setAuthentication(authentication);
        SecurityContextHolder.setContext(context);
        SECURITY_CONTEXT_REPOSITORY.saveContext(context, request, response);
    }

    public record MobileLoginRequest(@NotBlank
        @Pattern(regexp = ContactRules.MOBILE, message = ContactRules.MOBILE_MESSAGE) String mobile) {}
    public record MobileLoginConfirmation(
        @NotNull UUID challengeId, @NotBlank @Pattern(regexp = "[0-9]{6}") String code) {}


@GetMapping("/me")
public ResponseEntity<AuthStatusResponse> getCurrentUser(HttpServletRequest request) {

    var authentication =
            SecurityContextHolder.getContext().getAuthentication();

    if (authentication == null
            || !authentication.isAuthenticated()
            || authentication instanceof AnonymousAuthenticationToken) {

        return ResponseEntity.ok(
                new AuthStatusResponse(false, null, null, null, false)
        );
    }

    return userRepository.findByEmailIgnoreCase(authentication.getName())
            .map(user -> {
                var session = request.getSession(false);
                if (session != null) presence.mark(session.getId(), user.getId());
                return ResponseEntity.ok(
                    new AuthStatusResponse(
                            true,
                            user.getId(),
                            user.getFullName(),
                            user.getEmail(),
                            user.isAdministrator()
                    )
            ); })
            .orElseGet(() -> ResponseEntity.ok(
                    new AuthStatusResponse(false, null, null, null, false)
            ));
}


@PostMapping("/logout")
public ResponseEntity<?> logout(
        HttpServletRequest request,
        HttpServletResponse response) {

    SecurityContextHolder.clearContext();

    var session = request.getSession(false);
    if (session != null) {
        presence.end(session.getId());
        session.invalidate();
    }

    // Clear the CSRF cookie so the next session obtains a fresh token.
    response.addHeader(
            "Set-Cookie",
            "XSRF-TOKEN=; Path=/; Max-Age=0; SameSite=Lax"
    );

    return ResponseEntity.ok(
            Map.of("message", "Logged out successfully")
    );
}


}
