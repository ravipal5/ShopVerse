package com.shopverse.recommendation;

import com.shopverse.inventory.repository.InventoryRepository;
import com.shopverse.order.entity.OrderStatus;
import com.shopverse.order.repository.OrderRepository;
import com.shopverse.product.entity.Product;
import com.shopverse.product.repository.ProductRepository;
import com.shopverse.user.repository.UserRepository;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;

@Service
public class RecommendationService {
    private static final int LIMIT = 4;

    private final InventoryRepository inventory;
    private final OrderRepository orders;
    private final ProductInteractionRepository interactions;
    private final ProductRepository products;
    private final UserRepository users;

    public RecommendationService(InventoryRepository inventory, OrderRepository orders,
            ProductInteractionRepository interactions, ProductRepository products, UserRepository users) {
        this.inventory = inventory;
        this.orders = orders;
        this.interactions = interactions;
        this.products = products;
        this.users = users;
    }

    @Transactional
    public void recordInteraction(String email, Long productId, ProductInteraction.Type type) {
        var user = users.findByEmailIgnoreCase(email)
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED));
        if (!products.existsById(productId)) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Product not found");
        }
        interactions.save(new ProductInteraction(user, productId, type));
    }

    @Transactional(readOnly = true)
    public Recommendations recommend(String email) {
        var categoryQuantities = new HashMap<String, Long>();
        var orderedIds = new HashSet<Long>();
        if (email != null) {
            for (var order : orders.findOrderedProducts(email, List.of(OrderStatus.CANCELLED, OrderStatus.PENDING_PAYMENT))) {
                categoryQuantities.merge(order.getCategory(), 5 * order.getQuantity(), Long::sum);
                orderedIds.add(order.getProductId());
            }
            for (var signal : interactions.findRecentCategorySignals(email, Instant.now().minus(30, ChronoUnit.DAYS))) {
                long weight = signal.getType() == ProductInteraction.Type.CART_ADD ? 3 : 1;
                categoryQuantities.merge(signal.getCategory(), weight * Math.min(signal.getQuantity(), 10), Long::sum);
            }
        }

        long maxQuantity = categoryQuantities.values().stream().mapToLong(Long::longValue).max().orElse(1L);
        var candidates = inventory.findInStockProducts().stream()
            .filter(product -> !orderedIds.contains(product.getId()))
            .toList();
        boolean personalized = candidates.stream()
            .anyMatch(product -> categoryQuantities.containsKey(product.getCategory()));
        var ranked = candidates.stream()
            .sorted(Comparator.<Product>comparingDouble(
                product -> score(product, categoryQuantities, maxQuantity)).reversed()
                .thenComparing(Product::getId))
            .limit(LIMIT)
            .toList();
        return new Recommendations(personalized, ranked);
    }

    private double score(Product product, Map<String, Long> categoryQuantities, long maxQuantity) {
        double affinity = (double) categoryQuantities.getOrDefault(product.getCategory(), 0L) / maxQuantity;
        double rating = product.getRating() == null ? 0 : product.getRating().doubleValue();
        return 0.7 * affinity + 0.3 * Math.clamp(rating / 5, 0, 1);
    }

    public record Recommendations(boolean personalized, List<Product> products) {}
}
