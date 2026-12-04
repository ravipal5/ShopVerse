package com.shopverse.product.entity;

import jakarta.persistence.*;
import java.math.BigDecimal;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import org.hibernate.annotations.Fetch;
import org.hibernate.annotations.FetchMode;
import org.hibernate.annotations.Formula;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

@Entity
@Table(name = "products")
public class Product {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;
    
    @NotBlank(message = "Product name is required")
    @Column(nullable = false)
    private String name;

    @NotBlank(message = "Product category is required")
    private String category;

    @NotNull(message = "Product price is required")
    @DecimalMin(value = "0.01", message = "Price must be greater than zero")
    @Column(nullable = false, precision = 10, scale = 2)
    private BigDecimal price;

    @Column(name = "original_price", precision = 10, scale = 2)
    private BigDecimal originalPrice;

    private BigDecimal rating;

    @Column(name = "image_url")
    private String image;

    @Column(length = 3000)
    @Size(max = 3000)
    private String description;

    @Column(length = 40)
    @Size(max = 40)
    private String color;

    @JdbcTypeCode(SqlTypes.JSON)
    private Map<String, String> specifications;

    @Formula("(select coalesce(max(stock.available_quantity), 0) from inventory stock where stock.product_id = id)")
    private int availableQuantity;

    @ElementCollection(fetch = FetchType.EAGER)
    @Fetch(FetchMode.SUBSELECT)
    @CollectionTable(name = "product_gallery", joinColumns = @JoinColumn(name = "product_id"))
    @OrderColumn(name = "image_position")
    @Column(name = "image_url", length = 1000)
    @Size(max = 12)
    private List<@NotBlank @Size(max = 1000) String> galleryImages = new ArrayList<>();

    public String getDescription() { return description; }
    public void setDescription(String description) { this.description = description; }
    public String getColor() { return color; }
    public int getAvailableQuantity() { return availableQuantity; }
    public void setColor(String color) { this.color = color == null || color.isBlank() ? null : color.strip(); }
    public Map<String, String> getSpecifications() { return specifications == null ? Map.of() : Map.copyOf(specifications); }
    public void setSpecifications(Map<String, String> specifications) {
        this.specifications = specifications == null || specifications.isEmpty() ? null : Map.copyOf(specifications);
    }
    public List<String> getGalleryImages() { return galleryImages; }
    public void setGalleryImages(List<String> images) {
        galleryImages.clear();
        if (images != null) galleryImages.addAll(images);
    }

    public Product() {
    }

    public Long getId() {
        return id;
    }

    public void setId(Long id) {
        this.id = id;
    }

    public String getName() {
        return name;
    }

    public void setName(String name) {
        this.name = name;
    }

    public String getCategory() {
        return category;
    }

    public void setCategory(String category) {
        this.category = category;
    }

    public BigDecimal getPrice() {
        return price;
    }

    public void setPrice(BigDecimal price) {
        this.price = price;
    }

    public BigDecimal getOriginalPrice() {
        return originalPrice;
    }

    public void setOriginalPrice(BigDecimal originalPrice) {
        this.originalPrice = originalPrice;
    }

    public BigDecimal getRating() {
        return rating;
    }

    public void setRating(BigDecimal rating) {
        if (this.rating != null && (rating == null || this.rating.compareTo(rating) != 0)
            && getSpecifications().containsKey("Rating basis")) {
            var updated = new java.util.HashMap<>(getSpecifications());
            updated.remove("Rating basis");
            setSpecifications(updated);
        }
        this.rating = rating;
    }

    public String getImage() {
        return image;
    }

    public void setImage(String image) {
        this.image = image;
    }
}
