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
import java.util.Locale;
import java.util.stream.Collectors;

@Component
@Profile("dev")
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
        CatalogEntry[] entries;
        try (var stream = new ClassPathResource("demo-catalog.json").getInputStream()) {
            entries = json.readValue(stream, CatalogEntry[].class);
        }
        var existingNames = products.findAll().stream()
            .map(product -> product.getName().toLowerCase(Locale.ROOT))
            .collect(Collectors.toSet());
        int inserted = 0;
        for (var entry : entries) {
            if (!existingNames.add(entry.name().toLowerCase(Locale.ROOT))) continue;
            var product = new Product();
            product.setName(entry.name());
            product.setCategory(entry.category());
            product.setDescription(entry.description());
            product.setColor(entry.color());
            product.setPrice(entry.price());
            product.setImage(entry.imageUrls().getFirst());
            product.setGalleryImages(entry.imageUrls().subList(1, entry.imageUrls().size()));
            inventory.save(new Inventory(products.save(product), entry.stock(), 0));
            inserted++;
        }
        log.info("Added {} demo catalog products with inventory.", inserted);
    }

    private record CatalogEntry(String name, String category, String description, String color, BigDecimal price,
                                List<String> imageUrls, int stock) {}
}
