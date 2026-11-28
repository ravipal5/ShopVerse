
package com.shopverse.user.controller;

import com.shopverse.user.dto.AuthStatusResponse;
import com.shopverse.user.dto.LoginRequest;
import com.shopverse.user.dto.LoginResponse;
import com.shopverse.user.dto.RegisterRequest;
import com.shopverse.user.dto.RegisterResponse;
import com.shopverse.user.entity.User;
import com.shopverse.user.repository.UserRepository;
import com.shopverse.user.service.UserService;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;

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

import java.util.Locale;
import java.util.Map;

@RestController
@RequestMapping("/api/auth")
public class AuthController {

    private final UserService userService;
    private final UserRepository userRepository;
    private final AuthenticationManager authenticationManager;

    private final SecurityContextRepository securityContextRepository =
            new HttpSessionSecurityContextRepository();

    public AuthController(
            UserService userService,
            UserRepository userRepository,
            AuthenticationManager authenticationManager) {
        this.userService = userService;
        this.userRepository = userRepository;
        this.authenticationManager = authenticationManager;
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

            // Prevent reuse of an existing session ID after login.
            if (httpRequest.getSession(false) != null) {
                httpRequest.changeSessionId();
            } else {
                httpRequest.getSession(true);
            }

            SecurityContext context =
                    SecurityContextHolder.createEmptyContext();

            context.setAuthentication(authentication);
            SecurityContextHolder.setContext(context);

            securityContextRepository.saveContext(
                    context, httpRequest, httpResponse);

            User user = userRepository.findByEmailIgnoreCase(email)
                    .orElseThrow(() ->
                            new IllegalStateException(
                                    "Authenticated user was not found"));

            LoginResponse response = new LoginResponse(
                    user.getId(),
                    user.getFullName(),
                    user.getEmail()
            );

            return ResponseEntity.ok(response);

        } catch (BadCredentialsException exception) {
            SecurityContextHolder.clearContext();

            return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                    .body(Map.of("message", "Invalid email or password"));
        }
    }


@GetMapping("/me")
public ResponseEntity<AuthStatusResponse> getCurrentUser() {

    var authentication =
            SecurityContextHolder.getContext().getAuthentication();

    if (authentication == null
            || !authentication.isAuthenticated()
            || authentication instanceof AnonymousAuthenticationToken) {

        return ResponseEntity.ok(
                new AuthStatusResponse(false, null, null, null)
        );
    }

    return userRepository.findByEmailIgnoreCase(authentication.getName())
            .map(user -> ResponseEntity.ok(
                    new AuthStatusResponse(
                            true,
                            user.getId(),
                            user.getFullName(),
                            user.getEmail()
                    )
            ))
            .orElseGet(() -> ResponseEntity.ok(
                    new AuthStatusResponse(false, null, null, null)
            ));
}


@PostMapping("/logout")
public ResponseEntity<?> logout(
        HttpServletRequest request,
        HttpServletResponse response) {

    SecurityContextHolder.clearContext();

    var session = request.getSession(false);
    if (session != null) {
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
