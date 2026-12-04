package com.shopverse.wishlist;

import com.shopverse.product.entity.Product;
import com.shopverse.user.entity.User;
import jakarta.persistence.*;
import org.hibernate.annotations.OnDelete;
import org.hibernate.annotations.OnDeleteAction;
import java.time.Instant;

@Entity
@Table(name = "wishlist_entries", uniqueConstraints = @UniqueConstraint(columnNames = {"user_id", "product_id"}))
public class WishlistEntry {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @OnDelete(action = OnDeleteAction.CASCADE)
    private User user;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @OnDelete(action = OnDeleteAction.CASCADE)
    private Product product;

    private Instant savedAt;

    protected WishlistEntry() {}

    WishlistEntry(User user, Product product) {
        this.user = user;
        this.product = product;
        this.savedAt = Instant.now();
    }

    public Product getProduct() { return product; }
}
