
package com.shopverse.inventory.repository;

import com.shopverse.inventory.entity.Inventory;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface InventoryRepository
        extends JpaRepository<Inventory, Long> {

    Optional<Inventory> findByProduct_Id(Long productId);

    boolean existsByProduct_Id(Long productId);

    List<Inventory> findAllByAvailableQuantityLessThanEqualOrderByAvailableQuantityAsc(
            Integer quantity
    );
}
