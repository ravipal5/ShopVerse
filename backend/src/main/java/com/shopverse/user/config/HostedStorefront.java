package com.shopverse.user.config;

import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Profile;
import org.springframework.web.servlet.config.annotation.ViewControllerRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

@Configuration
@Profile("hosted-demo")
public class HostedStorefront implements WebMvcConfigurer {
    static final String[] ROUTES = {
        "/products", "/products/{productId}", "/cart", "/login", "/forgot-password", "/register",
        "/qr-payment", "/checkout", "/orders", "/orders/{orderId}", "/orders/{orderId}/invoice",
        "/account", "/account/{section}", "/admin"
    };

    @Override
    public void addViewControllers(ViewControllerRegistry registry) {
        for (String route : ROUTES) {
            registry.addViewController(route).setViewName("forward:/index.html");
        }
    }
}
