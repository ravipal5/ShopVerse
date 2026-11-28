package com.shopverse.cart;

import com.shopverse.order.entity.Order;
import com.shopverse.product.entity.Product;
import com.shopverse.user.entity.User;
import jakarta.persistence.*;
import org.hibernate.annotations.DynamicUpdate;
import org.hibernate.annotations.OnDelete;
import org.hibernate.annotations.OnDeleteAction;

import java.time.Instant;
import java.util.UUID;

@Entity
@DynamicUpdate
@Table(name = "cart_units", indexes = {
    @Index(columnList = "user_id, removed"),
    @Index(columnList = "pending_order_id")
})
public class CartUnit {
    @Id
    private UUID id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @OnDelete(action = OnDeleteAction.CASCADE)
    private User user;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @OnDelete(action = OnDeleteAction.CASCADE)
    private Product product;

    @ManyToOne(fetch = FetchType.LAZY)
    @OnDelete(action = OnDeleteAction.SET_NULL)
    private Order pendingOrder;

    @Column(nullable = false)
    private boolean removed;

    @Column(nullable = false, updatable = false)
    private Instant createdAt = Instant.now();

    protected CartUnit() {}

    CartUnit(UUID id, User user, Product product, boolean removed) {
        this.id = id;
        this.user = user;
        this.product = product;
        this.removed = removed;
    }

    public UUID getId() { return id; }
    public Product getProduct() { return product; }
    public Order getPendingOrder() { return pendingOrder; }
    public boolean isRemoved() { return removed; }

    void reserve(Order order) { pendingOrder = order; }
    void release() { pendingOrder = null; }
    void remove() {
        removed = true;
        release();
    }
}
