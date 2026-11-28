package com.shopverse.recommendation;

import com.shopverse.user.entity.User;
import jakarta.persistence.*;

import java.time.Instant;

@Entity
@Table(name = "product_interactions", indexes =
    @Index(name = "idx_interactions_user_time", columnList = "user_id, occurred_at"))
public class ProductInteraction {
    public enum Type { PRODUCT_VIEW, CART_ADD }

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "user_id", nullable = false)
    private User user;

    @Column(nullable = false)
    private Long productId;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private Type type;

    @Column(name = "occurred_at", nullable = false, updatable = false)
    private Instant occurredAt;

    protected ProductInteraction() {}

    public ProductInteraction(User user, Long productId, Type type) {
        this.user = user;
        this.productId = productId;
        this.type = type;
        this.occurredAt = Instant.now();
    }
}
