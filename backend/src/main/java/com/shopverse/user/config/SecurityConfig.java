
package com.shopverse.user.config;

import com.shopverse.order.controller.RazorpayWebhookController;
import com.shopverse.order.controller.QrPaymentController;
import com.shopverse.user.repository.UserRepository;
import com.shopverse.user.service.AccountPrincipal;
import com.shopverse.user.service.AccountPresence;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.List;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.csrf.CookieCsrfTokenRepository;
import org.springframework.security.web.servlet.util.matcher.PathPatternRequestMatcher;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.authentication.AnonymousAuthenticationToken;
import org.springframework.security.web.access.intercept.AuthorizationFilter;
import org.springframework.web.filter.OncePerRequestFilter;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.config.annotation.authentication.configuration.AuthenticationConfiguration;

@Configuration
public class SecurityConfig {

    @Bean
    public PasswordEncoder passwordEncoder() {
        return new BCryptPasswordEncoder();
    }

    @Bean
    public CorsConfigurationSource corsConfigurationSource() {
        CorsConfiguration configuration = new CorsConfiguration();

        configuration.setAllowedOrigins(
                List.of("http://localhost:5173")
        );

        configuration.setAllowedMethods(
                List.of("GET", "POST", "PUT", "DELETE", "OPTIONS")
        );

        configuration.setAllowedHeaders(
                List.of("Content-Type", "Authorization", "X-XSRF-TOKEN")
        );

        configuration.setAllowCredentials(true);

        UrlBasedCorsConfigurationSource source =
                new UrlBasedCorsConfigurationSource();

        source.registerCorsConfiguration("/**", configuration);

        return source;
    }

    @Bean
    public SecurityFilterChain securityFilterChain(
            HttpSecurity http, UserRepository users, AccountPresence presence) throws Exception {

        var razorpayWebhook = PathPatternRequestMatcher.withDefaults()
            .matcher(HttpMethod.POST, RazorpayWebhookController.PATH);
        var qrDecision = PathPatternRequestMatcher.withDefaults().matcher(HttpMethod.POST, QrPaymentController.PATH);
        http
            .addFilterBefore(new OncePerRequestFilter() {
                @Override
                protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response,
                        FilterChain chain) throws ServletException, IOException {
                    var authentication = SecurityContextHolder.getContext().getAuthentication();
                    if (authentication != null && authentication.isAuthenticated()
                            && !(authentication instanceof AnonymousAuthenticationToken)
                            && (!(authentication.getPrincipal() instanceof AccountPrincipal principal)
                                || !users.existsByIdAndEmailAndCredentialStamp(principal.accountId(),
                                    principal.getUsername(), principal.credentialStamp()))) {
                        SecurityContextHolder.clearContext();
                        var session = request.getSession(false);
                        if (session != null) {
                            presence.end(session.getId());
                            session.invalidate();
                        }
                    }
                    chain.doFilter(request, response);
                }
            }, AuthorizationFilter.class)
            .cors(cors -> cors.configurationSource(
                    corsConfigurationSource()
            ))
            .csrf(csrf -> csrf
                .ignoringRequestMatchers(razorpayWebhook, qrDecision)
                .csrfTokenRepository(
                    CookieCsrfTokenRepository.withHttpOnlyFalse()
                )
            )
            .authorizeHttpRequests(auth -> auth
                .requestMatchers("/api/admin/**").hasRole("ADMIN")
                .requestMatchers(HttpMethod.POST, "/api/products").hasRole("ADMIN")
                .requestMatchers(HttpMethod.PUT, "/api/products/*").hasRole("ADMIN")
                .requestMatchers(HttpMethod.DELETE, "/api/products/*").hasRole("ADMIN")
                .requestMatchers(razorpayWebhook, qrDecision).permitAll()
                .requestMatchers(HttpMethod.GET, QrPaymentController.PATH).permitAll()
                .requestMatchers(HttpMethod.GET, HostedStorefront.ROUTES).permitAll()
                .requestMatchers(HttpMethod.GET, "/", "/index.html", "/assets/**", "/favicon.svg",
                    "/icons.svg", "/shopverse-mark.png").permitAll()
                .requestMatchers(HttpMethod.POST, "/api/recommendations/homepage-activity").permitAll()
                .requestMatchers(HttpMethod.GET, "/api/products/*/reviews", "/api/products/*/related",
                    "/api/products/*/availability").permitAll()
                .requestMatchers(
                    "/api/health",
                    "/api/recommendations",
                    "/api/product-finder",
                    "/api/products",
                    "/api/products/*",
                    "/api/auth/**",
                    "/swagger-ui/**",
                    "/v3/api-docs/**"
                ).permitAll()
                .anyRequest().authenticated()
            )
            .sessionManagement(session -> session
                .sessionCreationPolicy(SessionCreationPolicy.IF_REQUIRED)
            )
            .httpBasic(basic -> basic.disable())
            .formLogin(form -> form.disable());

        return http.build();
    }
    @Bean
public AuthenticationManager authenticationManager(
        AuthenticationConfiguration configuration) throws Exception {
    return configuration.getAuthenticationManager();
}
}
