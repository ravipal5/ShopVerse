package com.shopverse.order.dto;

import com.shopverse.order.entity.OrderStatus;
import java.math.BigDecimal;

public record OrderReceipt(Long id, OrderStatus status, BigDecimal totalAmount) {}
