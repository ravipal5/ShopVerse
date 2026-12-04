package com.shopverse.recommendation;

import com.shopverse.user.entity.User;
import jakarta.persistence.*;
import org.hibernate.annotations.OnDelete;
import org.hibernate.annotations.OnDeleteAction;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.Map;

@Entity
@Table(name = "shopping_preferences", indexes =
    @Index(name = "idx_shopping_preferences_user_time", columnList = "user_id, occurred_at"))
class ShoppingPreference {
    enum Type { SEARCH, DISMISSAL }

    @Id @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;
    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @OnDelete(action = OnDeleteAction.CASCADE)
    private User user;
    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private Type type;
    @Column(nullable = false)
    private String category;
    @Column(length = 160)
    private String query;
    @Column(precision = 10, scale = 2)
    private BigDecimal budget;
    @Column(precision = 10, scale = 2)
    private BigDecimal minimumPrice;
    @JdbcTypeCode(SqlTypes.JSON)
    private Map<String, List<String>> filters;
    private Long productId;
    @Column(nullable = false)
    private Instant occurredAt;

    protected ShoppingPreference() {}

    private ShoppingPreference(User user, Type type, String category) {
        this.user = user;
        this.type = type;
        this.category = category;
        this.occurredAt = Instant.now();
    }

    static ShoppingPreference search(User user, String category, String query, BigDecimal budget,
                                     BigDecimal minimumPrice, Map<String, List<String>> filters) {
        var signal = new ShoppingPreference(user, Type.SEARCH, category);
        signal.query = query;
        signal.budget = budget;
        signal.minimumPrice = minimumPrice;
        signal.filters = filters;
        return signal;
    }

    static ShoppingPreference dismissal(User user, String category, Long productId) {
        var signal = new ShoppingPreference(user, Type.DISMISSAL, category);
        signal.productId = productId;
        return signal;
    }

    String getCategory() { return category; }
    String getQuery() { return query; }
    BigDecimal getBudget() { return budget; }
    BigDecimal getMinimumPrice() { return minimumPrice; }
    void updatePriceRange(BigDecimal minimumPrice, BigDecimal budget) {
        this.minimumPrice = minimumPrice;
        this.budget = budget;
    }
    Map<String, List<String>> getFilters() { return filters == null ? Map.of() : filters; }
    Long getProductId() { return productId; }
    Instant getOccurredAt() { return occurredAt; }
}
