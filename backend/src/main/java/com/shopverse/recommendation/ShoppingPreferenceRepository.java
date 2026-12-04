package com.shopverse.recommendation;

import org.springframework.data.jpa.repository.JpaRepository;

import java.time.Instant;
import java.util.List;
import java.util.Optional;

interface ShoppingPreferenceRepository extends JpaRepository<ShoppingPreference, Long> {
    List<ShoppingPreference> findTop200ByUser_EmailAndTypeAndOccurredAtAfterOrderByOccurredAtDescIdDesc(
        String email, ShoppingPreference.Type type, Instant since);
    List<ShoppingPreference> findByUser_EmailAndType(String email, ShoppingPreference.Type type);
    Optional<ShoppingPreference> findFirstByUser_IdAndTypeAndCategoryAndOccurredAtAfterOrderByOccurredAtDescIdDesc(
        Long userId, ShoppingPreference.Type type, String category, Instant since);
    Optional<ShoppingPreference> findByUser_IdAndTypeAndProductId(Long userId, ShoppingPreference.Type type, Long productId);
}
