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
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.List;

@Component
@Profile("dev")
@Order(3)
public class DemoInventorySeeder implements CommandLineRunner {

    private static final Logger log =
            LoggerFactory.getLogger(DemoInventorySeeder.class);

    private final ProductRepository productRepository;
    private final InventoryRepository inventoryRepository;

    public DemoInventorySeeder(
            ProductRepository productRepository,
            InventoryRepository inventoryRepository) {
        this.productRepository = productRepository;
        this.inventoryRepository = inventoryRepository;
    }

    @Override
    public void run(String... args) {

        List<Product> products = productRepository.findAll();
        List<Inventory> inventories = new ArrayList<>();

        for (int index = 0; index < products.size(); index++) {

            Product product = products.get(index);

            if (inventoryRepository.existsByProduct_Id(product.getId())) {
                continue;
            }

            int position = index + 1;

            int availableQuantity;

            if (position % 17 == 0) {
                availableQuantity = 0;
            } else if (position % 11 == 0) {
                availableQuantity = 3;
            } else {
                availableQuantity = 20 + (index * 7) % 81;
            }

            int reservedQuantity =
                    availableQuantity > 0 && position % 5 == 0
                    ? 2 : 0;

            Inventory inventory = new Inventory(
                    product,
                    availableQuantity,
                    reservedQuantity
            );

            inventories.add(inventory);
        }

        if (inventories.isEmpty()) {
            log.info("Inventory records already exist. Nothing to insert.");
            return;
        }

        inventoryRepository.saveAll(inventories);

        log.info("Successfully inserted {} inventory records.",
                inventories.size());
    }
}
