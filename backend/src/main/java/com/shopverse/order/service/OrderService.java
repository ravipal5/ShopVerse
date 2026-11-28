package com.shopverse.order.service;

import com.shopverse.inventory.repository.InventoryRepository;
import com.shopverse.order.dto.OrderReceipt;
import com.shopverse.order.dto.PlaceOrderRequest;
import com.shopverse.order.entity.Order;
import com.shopverse.order.entity.OrderItem;
import com.shopverse.order.repository.OrderRepository;
import com.shopverse.user.repository.UserRepository;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.math.BigDecimal;
import java.util.TreeMap;

@Service
public class OrderService {
    private final OrderRepository orders;
    private final InventoryRepository inventory;
    private final UserRepository users;

    public OrderService(OrderRepository orders, InventoryRepository inventory, UserRepository users) {
        this.orders = orders;
        this.inventory = inventory;
        this.users = users;
    }

    @Transactional
    public OrderReceipt place(String email, PlaceOrderRequest request) {
        var customer = users.findForUpdateByEmailIgnoreCase(email)
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED));
        String requestId = request.requestId().toString();
        var existing = orders.findByUser_IdAndRequestId(customer.getId(), requestId);
        if (existing.isPresent()) {
            return receipt(existing.get());
        }

        var quantities = new TreeMap<Long, Integer>();
        for (var item : request.items()) {
            if (quantities.putIfAbsent(item.productId(), item.quantity()) != null) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Each product must appear once.");
            }
        }

        var order = new Order(customer, requestId, request.fullName().strip(), request.address().strip(),
            request.city().strip(), request.pincode());
        BigDecimal total = BigDecimal.ZERO;
        for (var entry : quantities.entrySet()) {
            var stock = inventory.findByProduct_Id(entry.getKey())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.CONFLICT,
                    "A product in your cart is unavailable."));
            int quantity = entry.getValue();
            var product = stock.getProduct();
            if (stock.getAvailableQuantity() < quantity) {
                throw new ResponseStatusException(HttpStatus.CONFLICT,
                    "Insufficient stock for " + product.getName() + ".");
            }
            stock.setAvailableQuantity(stock.getAvailableQuantity() - quantity);
            var item = new OrderItem(product, product.getName(), product.getPrice(), quantity);
            order.addItem(item);
            total = total.add(item.getLineTotal());
        }
        if (total.compareTo(new BigDecimal("9999999999.99")) > 0) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Order total exceeds the supported limit.");
        }
        order.setTotalAmount(total);
        return receipt(orders.saveAndFlush(order));
    }

    private OrderReceipt receipt(Order order) {
        return new OrderReceipt(order.getId(), order.getStatus(), order.getTotalAmount());
    }
}
