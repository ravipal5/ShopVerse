package com.shopverse.user.config;

import com.shopverse.user.dto.ContactRules;
import com.shopverse.user.entity.User;
import com.shopverse.user.repository.UserRepository;
import java.nio.charset.StandardCharsets;
import java.util.Locale;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.CommandLineRunner;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

@Component
public class AdminBootstrap implements CommandLineRunner {
    private final UserRepository users;
    private final PasswordEncoder passwords;
    private final String email;
    private final String password;

    public AdminBootstrap(
            UserRepository users,
            PasswordEncoder passwords,
            @Value("${SHOPVERSE_ADMIN_EMAIL:}") String email,
            @Value("${SHOPVERSE_ADMIN_PASSWORD:}") String password) {
        this.users = users;
        this.passwords = passwords;
        this.email = email.strip().toLowerCase(Locale.ROOT);
        this.password = password;
    }

    @Override
    @Transactional
    public void run(String... args) {
        if (email.isEmpty() && password.isEmpty()) return;
        if (!users.lockActiveAdministrators().isEmpty()) return;
        if (!email.matches(ContactRules.EMAIL)
                || password.length() < 12
                || password.getBytes(StandardCharsets.UTF_8).length > 72) {
            throw new IllegalStateException("Set an admin Gmail or Outlook address and a password of 12 to 72 bytes.");
        }
        var user = users.findForUpdateByEmailIgnoreCase(email).orElse(null);
        if (user == null) {
            user = new User();
            user.setEmail(email);
            user.setFullName("ShopVerse Admin");
            user.setPasswordHash(passwords.encode(password));
        } else if (user.isAdministrator()) {
            return;
        } else if (!passwords.matches(password, user.getPasswordHash())) {
            throw new IllegalStateException("Admin bootstrap requires the existing account password.");
        }
        user.grantAdministratorAccess();
        users.save(user);
    }
}
