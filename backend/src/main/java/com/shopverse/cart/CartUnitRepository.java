package com.shopverse.cart;

import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Collection;
import java.util.List;
import java.util.UUID;

public interface CartUnitRepository extends JpaRepository<CartUnit, UUID> {
    @EntityGraph(attributePaths = "product")
    List<CartUnit> findByUser_IdAndRemovedFalseOrderByCreatedAtAscIdAsc(Long userId);

    List<CartUnit> findByUser_IdAndIdInAndRemovedFalse(Long userId, Collection<UUID> ids);

    List<CartUnit> findByPendingOrder_IdAndRemovedFalse(Long orderId);
}
