package com.shopverse.recommendation;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

import java.time.Instant;
import java.util.List;

public interface ProductInteractionRepository extends JpaRepository<ProductInteraction, Long> {
    @Query("""
        select product.category as category, interaction.type as type, count(interaction) as quantity
        from ProductInteraction interaction
        join Product product on product.id = interaction.productId
        where interaction.user.email = :email and interaction.occurredAt >= :since
        group by product.category, interaction.type
        """)
    List<CategorySignal> findRecentCategorySignals(String email, Instant since);

    @Query("""
        select interaction.productId as productId, interaction.type as type, count(interaction) as quantity
        from ProductInteraction interaction
        where interaction.user.email = :email and interaction.occurredAt >= :since
        group by interaction.productId, interaction.type
        """)
    List<ProductSignal> findRecentProductSignals(String email, Instant since);

    interface CategorySignal {
        String getCategory();
        ProductInteraction.Type getType();
        long getQuantity();
    }

    interface ProductSignal {
        Long getProductId();
        ProductInteraction.Type getType();
        long getQuantity();
    }
}
