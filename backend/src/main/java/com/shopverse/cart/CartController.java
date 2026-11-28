package com.shopverse.cart;

import com.shopverse.cart.CartService.Addition;
import com.shopverse.user.service.AccountPrincipal;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/account/cart")
public class CartController {
    private final CartService carts;

    public CartController(CartService carts) {
        this.carts = carts;
    }

    @GetMapping
    public CartService.CartView view(@AuthenticationPrincipal AccountPrincipal principal) {
        return carts.view(principal.accountId());
    }

    @PostMapping
    public CartService.CartView change(@AuthenticationPrincipal AccountPrincipal principal, @Valid @RequestBody Change request) {
        if (!principal.accountId().equals(request.accountId())) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Your sign-in session changed. Reload the cart.");
        }
        return carts.change(principal.accountId(), request.adds(), request.removes());
    }

    public record Change(@NotNull Long accountId,
                         @NotNull @Size(max = 1000) List<@NotNull @Valid Addition> adds,
                         @NotNull @Size(max = 1000) List<@NotNull UUID> removes) {}
}
