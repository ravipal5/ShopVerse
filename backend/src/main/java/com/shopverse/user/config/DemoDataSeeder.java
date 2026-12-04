package com.shopverse.user.config;

import com.shopverse.inventory.entity.Inventory;
import com.shopverse.inventory.repository.InventoryRepository;
import com.shopverse.product.entity.Product;
import com.shopverse.product.repository.ProductRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.CommandLineRunner;
import org.springframework.context.annotation.Profile;
import org.springframework.core.annotation.Order;
import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.ObjectMapper;

import java.math.BigDecimal;
import java.util.List;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.function.Function;
import java.util.stream.Collectors;

@Component
@Profile({"dev", "catalog-seed"})
@Order(1)
public class DemoDataSeeder implements CommandLineRunner {
    private static final Logger log = LoggerFactory.getLogger(DemoDataSeeder.class);
    private final ProductRepository products;
    private final InventoryRepository inventory;
    private final ObjectMapper json;

    public DemoDataSeeder(ProductRepository products, InventoryRepository inventory, ObjectMapper json) {
        this.products = products;
        this.inventory = inventory;
        this.json = json;
    }

    @Override
    @Transactional
    public void run(String... args) throws Exception {
        var existing = products.findAll().stream().collect(Collectors.toMap(
            product -> product.getName().toLowerCase(Locale.ROOT), Function.identity(), (first, second) -> first));
        int inserted = seed("demo-catalog.json", existing) + seed("demo-catalog-expansion.json", existing);
        log.info("Added {} demo catalog products with inventory.", inserted);
    }

    private int seed(String resource, Map<String, Product> existing) throws Exception {
        CatalogEntry[] entries;
        try (var stream = new ClassPathResource(resource).getInputStream()) {
            entries = json.readValue(stream, CatalogEntry[].class);
        }
        int inserted = 0;
        for (var entry : entries) {
            var key = entry.name().toLowerCase(Locale.ROOT);
            var original = existing.get(key);
            if (original != null) {
                if (entry.specifications() != null
                    && Objects.equals(original.getImage(), entry.imageUrls().getFirst())
                    && Objects.equals(original.getCategory(), entry.category())) {
                    var merged = new HashMap<>(entry.specifications());
                    if (entry.rating() != null) {
                        if (original.getRating() == null) original.setRating(entry.rating());
                        if (original.getRating().compareTo(entry.rating()) != 0) merged.remove("Rating basis");
                    }
                    merged.putAll(original.getSpecifications());
                    if (!merged.equals(original.getSpecifications())) original.setSpecifications(merged);
                }
                continue;
            }
            var product = new Product();
            product.setName(entry.name());
            product.setCategory(entry.category());
            product.setDescription(entry.description());
            product.setColor(entry.color());
            product.setPrice(entry.price());
            product.setRating(entry.rating());
            product.setSpecifications(entry.specifications());
            product.setImage(entry.imageUrls().getFirst());
            product.setGalleryImages(entry.imageUrls().subList(1, entry.imageUrls().size()));
            inventory.save(new Inventory(products.save(product), entry.stock(), 0));
            existing.put(key, product);
            inserted++;
        }
        return inserted;
    }

    private record CatalogEntry(String name, String category, String description, String color, BigDecimal price,
                                List<String> imageUrls, int stock, BigDecimal rating, Map<String, String> specifications) {}
}
