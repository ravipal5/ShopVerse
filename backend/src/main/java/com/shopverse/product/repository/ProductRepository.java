package com.shopverse.product.repository;

import com.shopverse.product.entity.Product;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;
import org.springframework.data.jpa.repository.Query;

public interface ProductRepository extends JpaRepository<Product, Long> {
    List<Product> findAllByCategoryIgnoreCaseAndIdNot(String category, Long id);
    @Query("select distinct product.category from Product product where lower(product.category) = lower(:category)")
    List<String> findMatchingCategories(String category);
}
