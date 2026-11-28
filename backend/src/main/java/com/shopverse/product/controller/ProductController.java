
package com.shopverse.product.controller;

import com.shopverse.product.entity.Product;
import com.shopverse.product.repository.ProductRepository;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.CrossOrigin;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;



@CrossOrigin(origins = "http://localhost:5173")
@RestController
@RequestMapping("/api/products")
public class ProductController {

    private final ProductRepository productRepository;

    public ProductController(ProductRepository productRepository) {
        this.productRepository = productRepository;
    }

    @GetMapping
    public List<Product> getAllProducts() {
        return productRepository.findAll();
    }
    @PutMapping("/{id}")
public ResponseEntity<Product> updateProduct(
        @PathVariable Long id,
        @Valid @RequestBody Product updatedProduct) {

    return productRepository.findById(id)
            .map(existingProduct -> {
                existingProduct.setName(updatedProduct.getName());
                existingProduct.setCategory(updatedProduct.getCategory());
                existingProduct.setPrice(updatedProduct.getPrice());
                existingProduct.setOriginalPrice(updatedProduct.getOriginalPrice());
                existingProduct.setRating(updatedProduct.getRating());
                existingProduct.setImage(updatedProduct.getImage());
                    existingProduct.setDescription(updatedProduct.getDescription());
                    existingProduct.setColor(updatedProduct.getColor());
                    existingProduct.setGalleryImages(updatedProduct.getGalleryImages());

                Product savedProduct = productRepository.save(existingProduct);
                return ResponseEntity.ok(savedProduct);
            })
            .orElseGet(() -> ResponseEntity.notFound().build());
}
   @PostMapping
@ResponseStatus(HttpStatus.CREATED)
public Product createProduct(@Valid @RequestBody Product product) {
    return productRepository.save(product);
}
@GetMapping("/{id}")
public ResponseEntity<Product> getProductById(@PathVariable Long id) {
    return productRepository.findById(id)
            .map(ResponseEntity::ok)
            .orElseGet(() -> ResponseEntity.notFound().build());
}
@DeleteMapping("/{id}")
@ResponseStatus(HttpStatus.NO_CONTENT)
public void deleteProduct(@PathVariable Long id) {
    if (!productRepository.existsById(id)) {
        throw new org.springframework.web.server.ResponseStatusException(
                HttpStatus.NOT_FOUND, "Product not found");
    }

    productRepository.deleteById(id);
}
}
