package com.shopverse.product.repository;

import com.shopverse.product.entity.Product;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;

public interface ProductRepository extends JpaRepository<Product, Long> {
    List<Product> findAllByCategoryIgnoreCaseAndIdNot(String category, Long id);
}
