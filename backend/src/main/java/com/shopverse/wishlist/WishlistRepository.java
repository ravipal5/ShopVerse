package com.shopverse.wishlist;

import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface WishlistRepository extends JpaRepository<WishlistEntry, Long> {
    @EntityGraph(attributePaths = "product")
    List<WishlistEntry> findByUser_IdOrderByIdDesc(Long userId);
}
