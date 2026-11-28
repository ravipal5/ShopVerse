package com.shopverse.user.config;


import com.shopverse.user.entity.User;
import com.shopverse.user.repository.UserRepository;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.CommandLineRunner;
import org.springframework.context.annotation.Profile;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;
import org.springframework.core.annotation.Order;

import java.util.ArrayList;
import java.util.List;


@Component
@Profile("dev")
@Order(1)
public class DemoCustomerSeeder implements CommandLineRunner {

    private static final Logger log =
            LoggerFactory.getLogger(DemoCustomerSeeder.class);

    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;

    public DemoCustomerSeeder(
            UserRepository userRepository,
            PasswordEncoder passwordEncoder) {
        this.userRepository = userRepository;
        this.passwordEncoder = passwordEncoder;
    }

    @Override
    public void run(String... args) {
        String demoPassword = System.getenv("SHOPVERSE_DEMO_PASSWORD");
        if (demoPassword == null || demoPassword.isBlank()) {
            log.info("Skipping demo customer seeding because SHOPVERSE_DEMO_PASSWORD is unset.");
            return;
        }

        List<User> customersToInsert = new ArrayList<>();

        for (CustomerSeed seed : customerSeeds()) {

            // Do not create an account if its email already exists.
            if (userRepository.existsByEmailIgnoreCase(seed.email())) {
                continue;
            }

            User user = new User();
            user.setFullName(seed.fullName());
            user.setEmail(seed.email());
            user.setPasswordHash(
                    passwordEncoder.encode(demoPassword)
            );

            customersToInsert.add(user);
        }

        if (customersToInsert.isEmpty()) {
            log.info("Demo customers already exist. No new users inserted.");
            return;
        }

        userRepository.saveAll(customersToInsert);

        log.info("Successfully inserted {} demo customers.",
                customersToInsert.size());
    }

    private List<CustomerSeed> customerSeeds() {

        return List.of(
            new CustomerSeed("Rahul Sharma", "rahul.demo@shopverse.test"),
            new CustomerSeed("Priya Verma", "priya.demo@shopverse.test"),
            new CustomerSeed("Amit Kumar", "amit.demo@shopverse.test"),
            new CustomerSeed("Sneha Gupta", "sneha.demo@shopverse.test"),
            new CustomerSeed("Arjun Singh", "arjun.demo@shopverse.test"),
            new CustomerSeed("Neha Agarwal", "neha.demo@shopverse.test"),
            new CustomerSeed("Vikash Yadav", "vikash.demo@shopverse.test"),
            new CustomerSeed("Anjali Mehta", "anjali.demo@shopverse.test"),
            new CustomerSeed("Karan Malhotra", "karan.demo@shopverse.test"),
            new CustomerSeed("Pooja Mishra", "pooja.demo@shopverse.test")
        );
    }

    private record CustomerSeed(
            String fullName,
            String email
    ) {
    }
}

