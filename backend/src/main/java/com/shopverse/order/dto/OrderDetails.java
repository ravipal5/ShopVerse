package com.shopverse.order.dto;

import com.shopverse.order.entity.OrderStatus;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;

public record OrderDetails(Long id, OrderStatus status, BigDecimal totalAmount, LocalDateTime createdAt,
        String email, Delivery delivery, List<Item> items, PlaceOrderRequest.PaymentMethod paymentMethod,
        String paymentUrl, String qrApprovalToken, boolean canCancel, String cancellationMessage, String cancellationReason,
        String shipmentLocation) {
    public record Delivery(String name, String address, String city, String pincode, String phone, String state) {}
    public record Item(Long productId, String name, BigDecimal unitPrice, int quantity, BigDecimal lineTotal) {}
    public record HistoryProduct(Long id, Long productId, String name, String image, int quantity) {}
    public record Summary(Long id, OrderStatus status, BigDecimal totalAmount, LocalDateTime createdAt,
                          String deliveryCity, String deliveryState, String shipmentLocation, List<HistoryProduct> products) {}
}
