package com.shopverse.product.entity;

import com.shopverse.user.entity.User;
import jakarta.persistence.*;

import java.time.Instant;

@Entity
@Table(name = "product_reviews", uniqueConstraints =
    @UniqueConstraint(name = "uk_review_product_user", columnNames = {"product_id", "user_id"}))
public class ProductReview {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "product_id", nullable = false)
    private Product product;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "user_id", nullable = false)
    private User user;

    @Column(nullable = false)
    private int rating;

    @Column(nullable = false, length = 1000)
    private String comment;

    @Column(nullable = false)
    private Instant updatedAt;

    protected ProductReview() {}

    public ProductReview(Product product, User user) {
        this.product = product;
        this.user = user;
    }

    public void update(int rating, String comment) {
        this.rating = rating;
        this.comment = comment;
        this.updatedAt = Instant.now();
    }

    public Long getId() { return id; }
    public User getUser() { return user; }
    public int getRating() { return rating; }
    public String getComment() { return comment; }
    public Instant getUpdatedAt() { return updatedAt; }
}
