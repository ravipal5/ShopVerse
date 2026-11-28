package com.shopverse.wishlist;

import com.shopverse.product.dto.ProductView;
import com.shopverse.product.repository.ProductRepository;
import com.shopverse.user.repository.UserRepository;
import com.shopverse.user.service.AccountPrincipal;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.util.HashSet;
import java.util.List;

@RestController
@RequestMapping("/api/account/wishlist")
public class WishlistController {
    private final WishlistRepository wishlist;
    private final ProductRepository products;
    private final UserRepository users;

    public WishlistController(WishlistRepository wishlist, ProductRepository products, UserRepository users) {
        this.wishlist = wishlist;
        this.products = products;
        this.users = users;
    }

    @GetMapping
    @Transactional(readOnly = true)
    public View view(@AuthenticationPrincipal AccountPrincipal principal) {
        return list(principal.accountId());
    }

    @PostMapping
    @Transactional
    public View change(@AuthenticationPrincipal AccountPrincipal principal, @Valid @RequestBody Change request) {
        var userId = principal.accountId();
        if (!userId.equals(request.accountId())) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Your sign-in session changed. Reload the wishlist.");
        }
        var user = users.findForUpdateById(userId).orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED));
        var existing = new HashSet<Long>();
        var removals = new HashSet<>(request.removes());
        for (var entry : wishlist.findByUser_IdOrderByIdDesc(userId)) {
            var productId = entry.getProduct().getId();
            if (removals.contains(productId)) wishlist.delete(entry);
            else existing.add(productId);
        }
        var additions = request.adds().stream().distinct()
            .filter(id -> !removals.contains(id) && !existing.contains(id)).toList();
        wishlist.saveAll(products.findAllById(additions).stream().map(product -> new WishlistEntry(user, product)).toList());
        wishlist.flush();
        return list(userId);
    }

    private View list(Long userId) {
        return new View(userId, wishlist.findByUser_IdOrderByIdDesc(userId).stream()
            .map(entry -> ProductView.from(entry.getProduct())).toList());
    }

    public record Change(@NotNull Long accountId, @NotNull @Size(max = 1000) List<@NotNull @Positive Long> adds,
                         @NotNull @Size(max = 1000) List<@NotNull @Positive Long> removes) {}
    public record View(Long accountId, List<ProductView> products) {}
}
