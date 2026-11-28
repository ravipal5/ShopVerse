
package com.shopverse.order.entity;

import com.shopverse.user.entity.User;
import com.shopverse.order.dto.PlaceOrderRequest.PaymentMethod;

import jakarta.persistence.*;
import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;

@Entity
@Table(name = "customer_orders", uniqueConstraints =
    @UniqueConstraint(name = "uk_order_user_request", columnNames = {"user_id", "request_id"}))
public class Order {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "user_id", nullable = false)
    private User user;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 30)
    private OrderStatus status = OrderStatus.PLACED;

    @Column(nullable = false, precision = 12, scale = 2)
    private BigDecimal totalAmount;

    @Column(name = "request_id", length = 36, updatable = false)
    private String requestId;

    @Column(length = 120)
    private String deliveryName;

    @Column(length = 300)
    private String deliveryAddress;

    @Column(length = 100)
    private String deliveryCity;

    @Column(length = 6)
    private String deliveryPincode;

    @Column(length = 20)
    private String deliveryPhone;

    @Column(length = 100)
    private String deliveryState;

    @Column(length = 160)
    private String shipmentLocation;

    @Enumerated(EnumType.STRING)
    @Column(length = 24)
    private PaymentMethod paymentMethod;

    @Column(length = 64, unique = true)
    private String paymentLinkId;

    @Column(length = 300)
    private String paymentLinkUrl;

    @Column(length = 60)
    private String cancellationReason;

    public String getCancellationReason() { return cancellationReason; }

    public void cancel(String reason) {
        this.cancellationReason = reason;
        this.status = OrderStatus.CANCELLED;
    }

    public String getPaymentLinkId() { return paymentLinkId; }
    public String getPaymentLinkUrl() { return paymentLinkUrl; }

    public void setPaymentLink(String id, String url) {
        this.paymentLinkId = id;
        this.paymentLinkUrl = url;
    }

    public PaymentMethod getPaymentMethod() {
        return paymentMethod == null ? PaymentMethod.CASH_ON_DELIVERY : paymentMethod;
    }

    public void setPaymentMethod(PaymentMethod paymentMethod) {
        this.paymentMethod = paymentMethod;
    }

    @OneToMany(
        mappedBy = "order",
        cascade = CascadeType.ALL,
        orphanRemoval = true
    )
    private List<OrderItem> items = new ArrayList<>();

    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt;

    public Order() {
    }

    public Order(User user, BigDecimal totalAmount) {
        this.user = user;
        this.totalAmount = totalAmount;
    }

    public Order(User user, String requestId, String name, String address, String city, String pincode) {
        this(user, BigDecimal.ZERO);
        this.requestId = requestId;
        this.deliveryName = name;
        this.deliveryAddress = address;
        this.deliveryCity = city;
        this.deliveryPincode = pincode;
    }

    public void setDeliveryContact(String phone, String state) {
        this.deliveryPhone = phone;
        this.deliveryState = state;
    }

    public String getDeliveryName() { return deliveryName; }
    public String getDeliveryAddress() { return deliveryAddress; }
    public String getDeliveryCity() { return deliveryCity; }
    public String getDeliveryPincode() { return deliveryPincode; }
    public String getDeliveryPhone() { return deliveryPhone; }
    public String getDeliveryState() { return deliveryState; }
    public String getShipmentLocation() { return shipmentLocation; }
    public void setShipmentLocation(String location) { shipmentLocation = location; }

    @PrePersist
    protected void onCreate() {
        createdAt = LocalDateTime.now();
    }

    public void addItem(OrderItem item) {
        items.add(item);
        item.setOrder(this);
    }

    public Long getId() {
        return id;
    }

    public User getUser() {
        return user;
    }

    public OrderStatus getStatus() {
        return status;
    }

    public void setStatus(OrderStatus status) {
        this.status = status;
    }

    public BigDecimal getTotalAmount() {
        return totalAmount;
    }

    public void setTotalAmount(BigDecimal totalAmount) {
        this.totalAmount = totalAmount;
    }

    public List<OrderItem> getItems() {
        return items;
    }

    public LocalDateTime getCreatedAt() {
        return createdAt;
    }
}
