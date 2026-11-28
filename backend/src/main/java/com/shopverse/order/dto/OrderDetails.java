package com.shopverse.order.dto;

import com.shopverse.order.entity.OrderStatus;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;

public record OrderDetails(Long id, OrderStatus status, BigDecimal totalAmount, LocalDateTime createdAt,
        String email, Delivery delivery, List<Item> items, PlaceOrderRequest.PaymentMethod paymentMethod,
        String paymentUrl, String qrApprovalToken, boolean canCancel, String cancellationMessage, String cancellationReason) {
    public record Delivery(String name, String address, String city, String pincode, String phone, String state) {}
    public record Item(String name, BigDecimal unitPrice, int quantity, BigDecimal lineTotal) {}
    public record Summary(Long id, OrderStatus status, BigDecimal totalAmount, LocalDateTime createdAt) {}
}
