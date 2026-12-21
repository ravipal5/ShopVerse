package com.shopverse.user.controller;

import com.shopverse.user.dto.SavedAddress;
import com.shopverse.user.entity.User;
import com.shopverse.user.repository.AddressRepository;
import com.shopverse.user.repository.UserRepository;
import com.shopverse.user.service.AddressBook;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.security.Principal;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/account")
public class AccountController {
    private final UserRepository users;
    private final AddressRepository addresses;
    private final AddressBook addressBook;

    public AccountController(UserRepository users, AddressRepository addresses, AddressBook addressBook) {
        this.users = users;
        this.addresses = addresses;
        this.addressBook = addressBook;
    }

    @GetMapping
    @Transactional(readOnly = true)
    public Profile view(Principal principal) {
        return profile(findUser(principal));
    }

    @PutMapping
    @Transactional
    public Profile update(Principal principal, @Valid @RequestBody ProfileUpdate request) {
        var user = lockUser(principal);
        user.setFullName(request.name().strip());
        return profile(user);
    }

    @PutMapping("/notifications")
    @Transactional
    public Profile notifications(Principal principal, @Valid @RequestBody NotificationSettings request) {
        var user = lockUser(principal);
        user.setNotificationPreferences(request.orders(), request.recommendations());
        return profile(user);
    }

    @PutMapping("/payment-preference")
    @Transactional
    public Profile payment(Principal principal, @Valid @RequestBody PaymentPreference request) {
        var user = lockUser(principal);
        user.setPreferredPaymentMethod(request.method());
        return profile(user);
    }

    @DeleteMapping("/payment-preference")
    @Transactional
    public Profile clearPaymentPreference(Principal principal) {
        var user = lockUser(principal);
        user.setPreferredPaymentMethod(null);
        return profile(user);
    }

    @GetMapping("/addresses")
    @Transactional(readOnly = true)
    public List<SavedAddress> list(Principal principal) {
        return addresses
                .findAllByUser_IdOrderByDefaultAddressDescCreatedAtDesc(
                        findUser(principal).getId())
                .stream()
                .map(SavedAddress::from)
                .toList();
    }

    @PostMapping("/addresses")
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional
    public SavedAddress add(Principal principal, @Valid @RequestBody AddressInput request) {
        return addressBook.add(lockUser(principal), request);
    }

    @PutMapping("/addresses/{id}")
    @Transactional
    public SavedAddress edit(Principal principal, @PathVariable Long id, @Valid @RequestBody AddressInput request) {
        return addressBook.edit(lockUser(principal), id, request);
    }

    @PutMapping("/addresses/{id}/default")
    @Transactional
    public List<SavedAddress> makeDefault(Principal principal, @PathVariable Long id) {
        return addressBook.makeDefault(lockUser(principal), id);
    }

    @DeleteMapping("/addresses/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Transactional
    public void remove(Principal principal, @PathVariable Long id) {
        addressBook.remove(lockUser(principal), id);
    }

    private User findUser(Principal principal) {
        return users.findByEmailIgnoreCase(principal.getName())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED));
    }

    private User lockUser(Principal principal) {
        return users.findForUpdateByEmailIgnoreCase(principal.getName())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED));
    }

    private Profile profile(User user) {
        return new Profile(
                user.getFullName(),
                user.getEmail(),
                user.isOrderNotifications(),
                user.isRecommendationNotifications(),
                user.getPreferredPaymentMethod());
    }

    public record Profile(
            String name,
            String email,
            boolean orderNotifications,
            boolean recommendationNotifications,
            String preferredPaymentMethod) {}

    public record ProfileUpdate(@NotBlank @Size(max = 100) String name) {}

    public record NotificationSettings(
            @NotNull Boolean orders, @NotNull Boolean recommendations) {}

    public record PaymentPreference(
            @NotNull @Pattern(regexp = "CASH_ON_DELIVERY|RAZORPAY_TEST")
            String method) {}

    public record AddressInput(
            @NotBlank @Size(max = 100) String name,
            @NotBlank @Pattern(regexp = "\\+?[0-9]{10,15}") String phone,
            @NotBlank @Size(max = 200) String address,
            @NotBlank @Size(max = 100) String city,
            @NotBlank @Size(max = 100) String state,
            @NotBlank @Pattern(regexp = "[0-9]{6}") String pincode) {}
}
