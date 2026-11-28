package com.shopverse.product.dto;

import com.shopverse.product.entity.Product;

import java.math.BigDecimal;
import java.util.List;

public record ProductView(Long id, String name, String category, BigDecimal price, BigDecimal originalPrice,
                          BigDecimal rating, String image, String description, String color,
                          int availableQuantity, List<String> galleryImages) {
    public static ProductView from(Product product) {
        return new ProductView(product.getId(), product.getName(), product.getCategory(), product.getPrice(),
            product.getOriginalPrice(), product.getRating(), product.getImage(), product.getDescription(),
            product.getColor(), product.getAvailableQuantity(), List.copyOf(product.getGalleryImages()));
    }
}
