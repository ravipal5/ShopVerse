
package com.shopverse.user.config;

import com.shopverse.product.entity.Product;
import com.shopverse.product.repository.ProductRepository;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.CommandLineRunner;
import org.springframework.context.annotation.Profile;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;

import java.math.BigDecimal;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.stream.Collectors;

@Component
@Profile("dev")
@Order(0)
public class DemoDataSeeder implements CommandLineRunner {

    private static final Logger log =
            LoggerFactory.getLogger(DemoDataSeeder.class);

    private final ProductRepository productRepository;

    public DemoDataSeeder(ProductRepository productRepository) {
        this.productRepository = productRepository;
    }

    @Override
    public void run(String... args) {

        Set<String> existingNames = productRepository.findAll()
                .stream()
                .map(Product::getName)
                .filter(name -> name != null)
                .map(name -> name.trim().toLowerCase(Locale.ROOT))
                .collect(Collectors.toSet());

        List<Product> productsToInsert = productSeeds().stream()
                .filter(seed -> existingNames.add(
                        seed.name().trim().toLowerCase(Locale.ROOT)))
                .map(this::createProduct)
                .toList();

        if (productsToInsert.isEmpty()) {
            log.info("Demo products already exist. No new products inserted.");
            return;
        }

        productRepository.saveAll(productsToInsert);

        log.info("Successfully inserted {} demo products.",
                productsToInsert.size());
    }

    
private Product createProduct(ProductSeed seed) {

    Product product = new Product();

    product.setName(seed.name());
    product.setCategory(seed.category());
    product.setPrice(new BigDecimal(seed.price()));
    product.setOriginalPrice(new BigDecimal(seed.originalPrice()));
    product.setRating(new BigDecimal(seed.rating()));

    product.setImage(imageForCategory(seed.category()));

    return product;
}

private String imageForCategory(String category) {

    return switch (category) {

        case "Electronics" ->
            "https://images.unsplash.com/photo-1505740420928-5e560c06d30e?auto=format&fit=crop&w=600&q=80";

        case "Fashion" ->
            "https://images.unsplash.com/photo-1521572163474-6864f9cf17ab?auto=format&fit=crop&w=600&q=80";

        case "Home & Kitchen" ->
            "https://images.unsplash.com/photo-1556911220-bff31c812dba?auto=format&fit=crop&w=600&q=80";

        case "Books" ->
            "https://images.unsplash.com/photo-1544947950-fa07a98d237f?auto=format&fit=crop&w=600&q=80";

        case "Beauty" ->
            "https://images.unsplash.com/photo-1596462502278-27bfdc403348?auto=format&fit=crop&w=600&q=80";

        case "Sports" ->
            "https://images.unsplash.com/photo-1517836357463-d25dfeac3438?auto=format&fit=crop&w=600&q=80";

        case "Gaming" ->
            "https://images.unsplash.com/photo-1542751371-adc38448a05e?auto=format&fit=crop&w=600&q=80";

        case "Accessories" ->
            "https://images.unsplash.com/photo-1523275335684-37898b6baf30?auto=format&fit=crop&w=600&q=80";

        default ->
            "https://images.unsplash.com/photo-1505740420928-5e560c06d30e?auto=format&fit=crop&w=600&q=80";
    };
}


    private List<ProductSeed> productSeeds() {

        return List.of(

            // 1. ELECTRONICS
            new ProductSeed("Wireless Headphones", "Electronics", "2499", "3499", "4.5"),
            new ProductSeed("Bluetooth Speaker", "Electronics", "1799", "2499", "4.3"),
            new ProductSeed("Smart Watch", "Electronics", "3299", "4999", "4.4"),
            new ProductSeed("Mechanical Keyboard", "Electronics", "2899", "3999", "4.6"),
            new ProductSeed("Wireless Mouse", "Electronics", "999", "1499", "4.2"),
            new ProductSeed("USB-C Hub", "Electronics", "1499", "2199", "4.3"),
            new ProductSeed("Portable SSD 1TB", "Electronics", "5999", "7499", "4.7"),
            new ProductSeed("Full HD Webcam", "Electronics", "2199", "2999", "4.4"),

            // 2. FASHION
            new ProductSeed("Men's Casual Shirt", "Fashion", "899", "1299", "4.2"),
            new ProductSeed("Women's Denim Jacket", "Fashion", "1599", "2299", "4.5"),
            new ProductSeed("Running Sneakers", "Fashion", "1999", "2799", "4.6"),
            new ProductSeed("Classic Hoodie", "Fashion", "1199", "1799", "4.3"),
            new ProductSeed("Cotton T-Shirt", "Fashion", "499", "799", "4.1"),
            new ProductSeed("Slim Fit Jeans", "Fashion", "1299", "1899", "4.4"),
            new ProductSeed("Women's Kurti", "Fashion", "799", "1199", "4.5"),
            new ProductSeed("Leather Wallet", "Fashion", "699", "999", "4.2"),

            // 3. HOME & KITCHEN
            new ProductSeed("Stainless Steel Bottle", "Home & Kitchen", "599", "899", "4.4"),
            new ProductSeed("Coffee Maker", "Home & Kitchen", "2499", "3299", "4.3"),
            new ProductSeed("Air Fryer", "Home & Kitchen", "4999", "6499", "4.7"),
            new ProductSeed("Mixer Grinder", "Home & Kitchen", "2799", "3699", "4.5"),
            new ProductSeed("Modern Table Lamp", "Home & Kitchen", "999", "1499", "4.2"),
            new ProductSeed("Premium Bedsheet Set", "Home & Kitchen", "1499", "2199", "4.4"),
            new ProductSeed("Nonstick Cookware Set", "Home & Kitchen", "2299", "2999", "4.3"),
            new ProductSeed("Kitchen Storage Organizer", "Home & Kitchen", "799", "1199", "4.1"),

            // 4. BOOKS
            new ProductSeed("Atomic Habits", "Books", "399", "599", "4.8"),
            new ProductSeed("Clean Code", "Books", "549", "799", "4.7"),
            new ProductSeed("Effective Java", "Books", "699", "899", "4.9"),
            new ProductSeed("Deep Work", "Books", "349", "499", "4.6"),
            new ProductSeed("The Pragmatic Programmer", "Books", "599", "799", "4.8"),
            new ProductSeed("Designing Data-Intensive Applications", "Books", "749", "999", "4.9"),
            new ProductSeed("Think Like a Programmer", "Books", "449", "649", "4.4"),
            new ProductSeed("The Psychology of Money", "Books", "299", "399", "4.7"),

            // 5. BEAUTY
            new ProductSeed("Daily Face Moisturizer", "Beauty", "349", "499", "4.3"),
            new ProductSeed("Sunscreen SPF 50", "Beauty", "499", "699", "4.5"),
            new ProductSeed("Vitamin C Serum", "Beauty", "599", "899", "4.6"),
            new ProductSeed("Gentle Shampoo", "Beauty", "299", "449", "4.2"),
            new ProductSeed("Body Lotion", "Beauty", "249", "399", "4.1"),
            new ProductSeed("Gentle Face Cleanser", "Beauty", "399", "549", "4.4"),
            new ProductSeed("Nourishing Hair Oil", "Beauty", "199", "299", "4.2"),
            new ProductSeed("Fresh Fragrance Perfume", "Beauty", "899", "1299", "4.5"),

            // 6. SPORTS
            new ProductSeed("Non-Slip Yoga Mat", "Sports", "799", "1199", "4.5"),
            new ProductSeed("Adjustable Dumbbell Set", "Sports", "2499", "3299", "4.6"),
            new ProductSeed("Cricket Bat", "Sports", "1799", "2499", "4.4"),
            new ProductSeed("Football Size 5", "Sports", "899", "1299", "4.3"),
            new ProductSeed("Resistance Bands Set", "Sports", "499", "799", "4.2"),
            new ProductSeed("Cycling Helmet", "Sports", "1199", "1699", "4.5"),
            new ProductSeed("Skipping Rope", "Sports", "299", "499", "4.1"),
            new ProductSeed("Sports Water Bottle", "Sports", "399", "599", "4.3"),

            // 7. GAMING
            new ProductSeed("RGB Gaming Mouse", "Gaming", "1299", "1899", "4.5"),
            new ProductSeed("RGB Gaming Keyboard", "Gaming", "2299", "2999", "4.6"),
            new ProductSeed("Gaming Headset", "Gaming", "1799", "2499", "4.4"),
            new ProductSeed("Wireless Gaming Controller", "Gaming", "2499", "3299", "4.5"),
            new ProductSeed("Laptop Cooling Pad", "Gaming", "999", "1499", "4.2"),
            new ProductSeed("Ergonomic Gaming Chair", "Gaming", "7999", "9999", "4.6"),
            new ProductSeed("Gaming Mouse Pad XL", "Gaming", "499", "799", "4.3"),
            new ProductSeed("USB Gaming Microphone", "Gaming", "1999", "2799", "4.4"),

            // 8. ACCESSORIES
            new ProductSeed("Laptop Sleeve 15 Inch", "Accessories", "699", "999", "4.3"),
            new ProductSeed("Protective Phone Case", "Accessories", "299", "499", "4.2"),
            new ProductSeed("Classic Sunglasses", "Accessories", "899", "1299", "4.4"),
            new ProductSeed("Travel Organizer", "Accessories", "499", "749", "4.1"),
            new ProductSeed("Smart Bluetooth Tracker", "Accessories", "999", "1499", "4.3"),
            new ProductSeed("USB-C Charging Cable", "Accessories", "249", "399", "4.2"),
            new ProductSeed("20,000mAh Power Bank", "Accessories", "1599", "2199", "4.5"),
            new ProductSeed("Reusable Tote Bag", "Accessories", "349", "549", "4.2")
        );
    }

    private record ProductSeed(
            String name,
            String category,
            String price,
            String originalPrice,
            String rating
    ) {
    }
}
