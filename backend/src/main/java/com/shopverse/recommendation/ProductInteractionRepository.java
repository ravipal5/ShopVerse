package com.shopverse.recommendation;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

import java.time.Instant;
import java.util.List;
import org.springframework.data.domain.Pageable;

public interface ProductInteractionRepository extends JpaRepository<ProductInteraction, Long> {
    @Query("""
        select product.id as productId, product.category as category, interaction.type as type, interaction.occurredAt as occurredAt
        from ProductInteraction interaction
        join Product product on product.id = interaction.productId
        where interaction.user.email = :email and interaction.occurredAt >= :since
        order by interaction.occurredAt desc, interaction.id desc
        """)
    List<CategorySignal> findRecentCategorySignals(String email, Instant since, Pageable page);

    @Query("""
        select entry.product.id as productId, entry.product.category as category, entry.savedAt as occurredAt
        from WishlistEntry entry where entry.user.email = :email
          and (entry.savedAt is null or entry.savedAt >= :since)
        order by entry.savedAt desc nulls last, entry.id desc
        """)
    List<WishlistSignal> findWishlistSignals(String email, Instant since, Pageable page);

    @Query("""
        select interaction.productId as productId, interaction.type as type, count(interaction) as quantity
        from ProductInteraction interaction
        where interaction.user.email = :email and interaction.occurredAt >= :since
        group by interaction.productId, interaction.type
        """)
    List<ProductSignal> findRecentProductSignals(String email, Instant since);

    interface CategorySignal {
        Long getProductId();
        String getCategory();
        ProductInteraction.Type getType();
        Instant getOccurredAt();
    }

    interface WishlistSignal {
        Long getProductId();
        String getCategory();
        Instant getOccurredAt();
    }

    interface ProductSignal {
        Long getProductId();
        ProductInteraction.Type getType();
        long getQuantity();
    }
}
