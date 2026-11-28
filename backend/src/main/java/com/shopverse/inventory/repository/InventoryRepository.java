
package com.shopverse.inventory.repository;

import com.shopverse.inventory.entity.Inventory;
import com.shopverse.product.entity.Product;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.domain.Pageable;

import java.util.List;
import java.util.Optional;
import java.util.Collection;

public interface InventoryRepository
        extends JpaRepository<Inventory, Long> {

    Optional<Inventory> findByProduct_Id(Long productId);
    List<Inventory> findByProduct_IdIn(Collection<Long> productIds);

    boolean existsByProduct_Id(Long productId);

    @Query("select i.product from Inventory i where i.availableQuantity > 0")
    List<Product> findInStockProducts();

    @Query("""
        select p from Inventory i join i.product p
        where i.availableQuantity > 0 and p.category = :category and p.id <> :excludedId
        order by coalesce(p.rating, 0) desc, p.id
        """)
    List<Product> findRelatedProducts(String category, Long excludedId, Pageable pageable);

    List<Inventory> findAllByAvailableQuantityLessThanEqualOrderByAvailableQuantityAsc(
            Integer quantity
    );
}
