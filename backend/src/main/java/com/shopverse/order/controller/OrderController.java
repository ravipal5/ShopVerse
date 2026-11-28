package com.shopverse.order.controller;

import com.shopverse.order.dto.OrderReceipt;
import com.shopverse.order.dto.PlaceOrderRequest;
import com.shopverse.order.service.OrderService;
import jakarta.validation.Valid;
import org.springframework.dao.OptimisticLockingFailureException;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.security.Principal;

@RestController
@RequestMapping("/api/orders")
public class OrderController {
    private final OrderService orders;

    public OrderController(OrderService orders) {
        this.orders = orders;
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public OrderReceipt place(Principal principal, @Valid @RequestBody PlaceOrderRequest request) {
        try {
            return orders.place(principal.getName(), request);
        } catch (OptimisticLockingFailureException exception) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Stock changed. Please retry.", exception);
        }
    }
}
