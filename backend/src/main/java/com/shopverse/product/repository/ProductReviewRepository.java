package com.shopverse.product.repository;

import com.shopverse.product.entity.ProductReview;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

import java.util.List;
import java.util.Optional;

public interface ProductReviewRepository extends JpaRepository<ProductReview, Long> {
    List<ProductReview> findTop20ByProduct_IdOrderByUpdatedAtDescIdDesc(Long productId);

    Optional<ProductReview> findByProduct_IdAndUser_Id(Long productId, Long userId);

    @Query("select count(r) as total, avg(r.rating) as average from ProductReview r where r.product.id = :productId")
    RatingSummary summarize(Long productId);

    interface RatingSummary {
        long getTotal();
        Double getAverage();
    }
}
