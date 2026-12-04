package com.shopverse.product.controller;

import com.shopverse.inventory.repository.InventoryRepository;
import com.shopverse.order.entity.OrderStatus;
import com.shopverse.order.repository.OrderRepository;
import com.shopverse.product.entity.Product;
import com.shopverse.product.dto.ProductView;
import com.shopverse.recommendation.RecommendationService;
import com.shopverse.product.entity.ProductReview;
import com.shopverse.product.repository.ProductRepository;
import com.shopverse.product.repository.ProductReviewRepository;
import com.shopverse.user.repository.UserRepository;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import org.springframework.http.HttpStatus;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.security.Principal;
import java.time.Instant;
import java.util.List;

@RestController
@RequestMapping("/api/products/{id}")
public class ProductDetailController {
    private final ProductRepository products;
    private final InventoryRepository inventory;
    private final ProductReviewRepository reviews;
    private final UserRepository users;
    private final OrderRepository orders;
    private final RecommendationService recommendations;

    public ProductDetailController(ProductRepository products, InventoryRepository inventory,
            ProductReviewRepository reviews, UserRepository users, OrderRepository orders, RecommendationService recommendations) {
        this.products = products;
        this.inventory = inventory;
        this.reviews = reviews;
        this.users = users;
        this.orders = orders;
        this.recommendations = recommendations;
    }

    @GetMapping("/related")
    @Transactional(readOnly = true)
    public List<ProductView> related(@PathVariable Long id, Principal principal,
            @RequestParam(defaultValue = "false") boolean includeUnavailable) {
        return recommendations.related(findProduct(id), principal == null ? null : principal.getName(), includeUnavailable);
    }

    @GetMapping("/availability")
    @Transactional(readOnly = true)
    public boolean available(@PathVariable Long id) {
        return inventory.findByProduct_Id(id).map(stock -> stock.getAvailableQuantity() > 0).orElse(false);
    }

    @GetMapping("/reviews")
    @Transactional(readOnly = true)
    public ReviewFeed reviews(@PathVariable Long id, Principal principal) {
        findProduct(id);
        var summary = reviews.summarize(id);
        var viewer = principal == null ? null : users.findByEmailIgnoreCase(principal.getName()).orElse(null);
        boolean canReview = viewer != null && hasPurchased(viewer.getId(), id);
        var ownReview = viewer == null ? null : reviews.findByProduct_IdAndUser_Id(id, viewer.getId())
            .map(this::view).orElse(null);
        return new ReviewFeed(summary.getTotal(), summary.getAverage(), canReview,
            reviews.findTop20ByProduct_IdOrderByUpdatedAtDescIdDesc(id).stream().map(this::view).toList(), ownReview);
    }

    @PutMapping("/reviews")
    @Transactional
    public ReviewView review(@PathVariable Long id, Principal principal, @Valid @RequestBody ReviewRequest request) {
        var user = users.findForUpdateByEmailIgnoreCase(principal.getName())
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED));
        var product = findProduct(id);
        if (!hasPurchased(user.getId(), id)) throw new ResponseStatusException(HttpStatus.FORBIDDEN);
        var review = reviews.findByProduct_IdAndUser_Id(id, user.getId())
            .orElseGet(() -> new ProductReview(product, user));
        review.update(request.rating(), request.comment().strip());
        return view(reviews.save(review));
    }

    private Product findProduct(Long id) {
        return products.findById(id).orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
    }

    private boolean hasPurchased(Long userId, Long productId) {
        return orders.hasPurchasedProduct(userId, productId, List.of(OrderStatus.CANCELLED, OrderStatus.PENDING_PAYMENT));
    }

    private ReviewView view(ProductReview review) {
        String name = review.getUser().getFullName().strip().split("\\s+", 2)[0];
        return new ReviewView(review.getId(), name, review.getRating(), review.getComment(), review.getUpdatedAt());
    }

    public record ReviewRequest(@NotNull @Min(1) @Max(5) Integer rating, @NotBlank @Size(max = 1000) String comment) {}
    public record ReviewView(Long id, String name, int rating, String comment, Instant updatedAt) {}
    public record ReviewFeed(long total, Double average, boolean canReview, List<ReviewView> reviews, ReviewView ownReview) {}
}
