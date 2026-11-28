
package com.shopverse.backend;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.persistence.autoconfigure.EntityScan;
import org.springframework.data.jpa.repository.config.EnableJpaRepositories;

@SpringBootApplication(scanBasePackages = "com.shopverse")
@EnableJpaRepositories(basePackages = {
    "com.shopverse.product.repository",
    "com.shopverse.user.repository",
    "com.shopverse.inventory.repository",
    "com.shopverse.order.repository"
})
@EntityScan(basePackages = {
    "com.shopverse.product.entity",
    "com.shopverse.user.entity",
    "com.shopverse.order.entity",
    "com.shopverse.inventory.entity"
})
public class BackendApplication {

    public static void main(String[] args) {
        SpringApplication.run(BackendApplication.class, args);
    }
}
