package com.shopverse.order.service;

import com.shopverse.cart.CartService;
import com.shopverse.inventory.entity.Inventory;
import com.shopverse.inventory.repository.InventoryRepository;
import com.shopverse.order.dto.OrderReceipt;
import com.shopverse.order.dto.OrderDetails;
import com.shopverse.order.dto.PlaceOrderRequest;
import com.shopverse.order.dto.PlaceOrderRequest.PaymentMethod;
import com.shopverse.order.entity.Order;
import com.shopverse.order.entity.OrderItem;
import com.shopverse.order.entity.OrderStatus;
import com.shopverse.order.repository.OrderRepository;
import com.shopverse.user.repository.UserRepository;
import com.shopverse.user.repository.AddressRepository;
import com.shopverse.user.dto.SavedAddress;
import com.shopverse.user.entity.Address;
import com.shopverse.user.entity.User;
import org.springframework.http.HttpStatus;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.math.BigDecimal;
import java.security.SecureRandom;
import java.time.LocalDateTime;
import java.util.HexFormat;
import java.util.TreeMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Comparator;
import java.util.stream.Collectors;

@Service
public class OrderService {
    public static final BigDecimal CASH_ON_DELIVERY_LIMIT = new BigDecimal("30000.00");
    private static final SecureRandom QR_RANDOM = new SecureRandom();
    private static final long QR_EXPIRY_MINUTES = 15;
    private final OrderRepository orders;
    private final InventoryRepository inventory;
    private final UserRepository users;
    private final AddressRepository addresses;
    private final boolean paymentSimulationEnabled;
    private final RazorpayTestGateway gateway;
    private final CartService carts;

    public OrderService(OrderRepository orders, InventoryRepository inventory, UserRepository users,
            AddressRepository addresses, RazorpayTestGateway gateway, CartService carts,
            @Value("${shopverse.payment.simulation-enabled:false}") boolean paymentSimulationEnabled) {
        this.orders = orders;
        this.inventory = inventory;
        this.users = users;
        this.addresses = addresses;
        this.gateway = gateway;
        this.carts = carts;
        this.paymentSimulationEnabled = paymentSimulationEnabled;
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
        if (request.paymentMethod() != null && request.paymentMethod().isSimulation() && !paymentSimulationEnabled) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Online payment simulation is disabled.");
        }
        boolean razorpay = request.paymentMethod() == PlaceOrderRequest.PaymentMethod.RAZORPAY_TEST;
        if (razorpay && !gateway.isEnabled()) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Razorpay Test Mode is unavailable.");
        }

        var quantities = new TreeMap<Long, Integer>();
        for (var item : request.items()) {
            if (item.quantity() < 1 || item.quantity() > PlaceOrderRequest.MAX_ITEM_QUANTITY) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Select between one and five units per product.");
            }
            if (quantities.putIfAbsent(item.productId(), item.quantity()) != null) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Each product must appear once.");
            }
        }

        var order = new Order(customer, requestId, request.fullName().strip(), request.address().strip(),
            request.city().strip(), request.pincode());
        order.setDeliveryContact(request.phone(), request.state() == null ? null : request.state().strip());
        order.setPaymentMethod(request.paymentMethod());
        var selectedCartUnits = carts.checkoutUnits(customer.getId(), request.items());
        BigDecimal total = BigDecimal.ZERO;
        var allocations = new LinkedHashMap<Inventory, Integer>();
        for (var entry : quantities.entrySet()) {
            var stock = inventory.findByProduct_Id(entry.getKey())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.CONFLICT,
                    "A product in your cart is unavailable."));
            int quantity = entry.getValue();
            var product = stock.getProduct();
            if (quantity > 1 && product.getPrice().compareTo(CartService.SINGLE_UNIT_PRICE) > 0) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Only one unit of " + product.getName() + " may be purchased per order.");
            }
            if (stock.getAvailableQuantity() < quantity) {
                throw new ResponseStatusException(HttpStatus.CONFLICT,
                    "Insufficient stock for " + product.getName() + ".");
            }
            allocations.put(stock, quantity);
            var item = new OrderItem(product, product.getName(), product.getPrice(), quantity);
            order.addItem(item);
            total = total.add(item.getLineTotal());
        }
        if (total.compareTo(new BigDecimal("9999999999.99")) > 0) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Order total exceeds the supported limit.");
        }
        if (order.getPaymentMethod() == PlaceOrderRequest.PaymentMethod.CASH_ON_DELIVERY
                && total.compareTo(CASH_ON_DELIVERY_LIMIT) > 0) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                "Cash on delivery is available for orders up to ₹30,000. Select an online payment method.");
        }
        allocations.forEach((stock, quantity) -> stock.setAvailableQuantity(stock.getAvailableQuantity() - quantity));
        order.setTotalAmount(total);
        if (request.saveAddress()) saveAddress(customer, order);
        if (razorpay || order.getPaymentMethod() == PaymentMethod.QR_SIMULATION) {
            order.setStatus(OrderStatus.PENDING_PAYMENT);
        }
        if (order.getPaymentMethod() == PaymentMethod.QR_SIMULATION) {
            byte[] token = new byte[32];
            QR_RANDOM.nextBytes(token);
            order.setPaymentLink(HexFormat.of().formatHex(token), null);
        }
        orders.saveAndFlush(order);
        carts.settleCheckout(selectedCartUnits, order);
        if (razorpay) {
            long amount = paise(order);
            var payment = gateway.create(amount, order.getId());
            if (payment.amount() != amount || !"INR".equals(payment.currency())
                    || !"created".equals(payment.status())) {
                throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "Razorpay returned mismatched payment information.");
            }
            order.setPaymentLink(payment.id(), payment.trustedCheckoutUrl());
        }
        return receipt(order);
    }

    public boolean isRazorpayTestEnabled() {
        return gateway.isEnabled();
    }

    public enum QrDecision { APPROVE, CANCEL }

    public record QrPayment(OrderStatus status, BigDecimal totalAmount) {}

    @Transactional
    public QrPayment qrPayment(String token, QrDecision decision) {
        var order = orders.findForUpdateByPaymentLinkId(token)
            .filter(candidate -> candidate.getPaymentMethod() == PaymentMethod.QR_SIMULATION && paymentSimulationEnabled)
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "This demo QR payment is unavailable."));
        expireQrOrder(order);
        if (order.getStatus() == OrderStatus.PENDING_PAYMENT) {
            if (decision == QrDecision.APPROVE) confirmPayment(order);
            if (decision == QrDecision.CANCEL) releaseStock(order, "PAYMENT_LINK_CANCELLED");
        }
        return new QrPayment(order.getStatus(), order.getTotalAmount());
    }

    @Scheduled(fixedDelay = 60_000, initialDelay = 60_000)
    @Transactional
    public void expireQrOrders() {
        orders.findTop50ByPaymentMethodAndStatusAndCreatedAtBeforeOrderByIdAsc(
            PaymentMethod.QR_SIMULATION, OrderStatus.PENDING_PAYMENT, LocalDateTime.now().minusMinutes(QR_EXPIRY_MINUTES))
            .forEach(order -> releaseStock(order, "PAYMENT_EXPIRED"));
    }

    private void expireQrOrder(Order order) {
        if (order.getStatus() == OrderStatus.PENDING_PAYMENT
                && !order.getCreatedAt().plusMinutes(QR_EXPIRY_MINUTES).isAfter(LocalDateTime.now())) {
            releaseStock(order, "PAYMENT_EXPIRED");
        }
    }

    @Transactional
    public OrderDetails refreshPayment(String email, Long id) {
        var order = orders.findForUpdateByIdAndUser_EmailIgnoreCase(id, email)
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
        reconcilePayment(order);
        return toDetails(order);
    }

    @Transactional
    public void reconcilePaymentLink(String linkId) {
        orders.findForUpdateByPaymentLinkId(linkId).ifPresent(order -> {
            reconcilePayment(order);
            if (order.getStatus() == OrderStatus.PENDING_PAYMENT) {
                throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Payment status has not settled.");
            }
        });
    }

    public enum CancellationReason {
        CHANGED_MY_MIND, WRONG_ITEM, WRONG_ADDRESS, DUPLICATE_ORDER, OTHER
    }

    @Transactional
    public OrderDetails cancel(String email, Long id, CancellationReason reason) {
        var order = orders.findForUpdateByIdAndUser_EmailIgnoreCase(id, email)
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
        if (order.getStatus() != OrderStatus.CANCELLED) cancelLocked(order, reason.name());
        return toDetails(order);
    }

    public List<OrderStatus> fulfilmentChoices(Order order) {
        var choices = new java.util.ArrayList<>(switch (order.getStatus()) {
            case PLACED -> List.of(OrderStatus.PLACED, OrderStatus.CONFIRMED, OrderStatus.SHIPPED);
            case CONFIRMED -> List.of(OrderStatus.CONFIRMED, OrderStatus.SHIPPED);
            case SHIPPED -> List.of(OrderStatus.SHIPPED, OrderStatus.DELIVERED);
            default -> List.of(order.getStatus());
        });
        if (cancellationRestriction(order) == null) choices.add(OrderStatus.CANCELLED);
        return choices;
    }

    @Transactional
    public void updateFulfilment(Long id, OrderStatus status, String shipmentLocation) {
        var order = orders.findForUpdateById(id)
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Order not found."));
        if (!fulfilmentChoices(order).contains(status)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "This status change is unavailable for the order.");
        }
        if (status == OrderStatus.CANCELLED && order.getStatus() != status) {
            cancelLocked(order, "ADMIN_CANCELLED");
        } else {
            order.setStatus(status);
            if (status == OrderStatus.SHIPPED || status == OrderStatus.DELIVERED) {
                order.setShipmentLocation(shipmentLocation == null || shipmentLocation.isBlank() ? null : shipmentLocation.strip());
            }
        }
    }

    private void cancelLocked(Order order, String reason) {
        String restriction = cancellationRestriction(order);
        if (restriction != null) throw new ResponseStatusException(HttpStatus.CONFLICT, restriction);
        if (order.getStatus() == OrderStatus.PENDING_PAYMENT && order.getPaymentMethod() == PaymentMethod.RAZORPAY_TEST) {
            var payment = gateway.fetch(order.getPaymentLinkId());
            verifyPaymentLink(order, payment);
            if ("created".equals(payment.status()) && payment.amountPaid() == 0) {
                payment = gateway.cancel(order.getPaymentLinkId());
                verifyPaymentLink(order, payment);
            }
            if (!unpaidClosedLink(payment)) {
                throw new ResponseStatusException(HttpStatus.CONFLICT,
                    "The payment may have started. Check its status before requesting cancellation.");
            }
        }
        releaseStock(order, reason);
    }

    private String cancellationRestriction(Order order) {
        return switch (order.getStatus()) {
            case CANCELLED -> "This order has already been cancelled.";
            case SHIPPED, DELIVERED -> "Self-service cancellation ends when an order ships.";
            case PENDING_PAYMENT -> order.getPaymentMethod() == PaymentMethod.QR_SIMULATION || gateway.isEnabled() ? null
                : "Unpaid online orders can be cancelled when the test gateway is available.";
            case PLACED, CONFIRMED -> order.getPaymentMethod() == PlaceOrderRequest.PaymentMethod.RAZORPAY_TEST
                ? "Captured online payments need a refund before this order can be cancelled." : null;
        };
    }

    private void reconcilePayment(Order order) {
        if (order.getStatus() != OrderStatus.PENDING_PAYMENT) return;
        if (order.getPaymentMethod() == PaymentMethod.QR_SIMULATION) {
            expireQrOrder(order);
            return;
        }
        var payment = gateway.fetch(order.getPaymentLinkId());
        verifyPaymentLink(order, payment);
        if (payment.fullyCaptured(paise(order))) {
            confirmPayment(order);
        } else if (unpaidClosedLink(payment)) {
            releaseStock(order, "expired".equals(payment.status()) ? "PAYMENT_EXPIRED" : "PAYMENT_LINK_CANCELLED");
        }
    }

    private void verifyPaymentLink(Order order, RazorpayTestGateway.PaymentLink payment) {
        long amount = paise(order);
        if (!order.getPaymentLinkId().equals(payment.id()) || !"INR".equals(payment.currency())
                || amount != payment.amount()) {
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "Razorpay returned mismatched payment information.");
        }
    }

    private boolean unpaidClosedLink(RazorpayTestGateway.PaymentLink payment) {
        return ("expired".equals(payment.status()) || "cancelled".equals(payment.status())) && payment.amountPaid() == 0;
    }

    private void releaseStock(Order order, String reason) {
        var items = order.getItems().stream().sorted(Comparator.comparing(item -> item.getProduct().getId())).toList();
        for (var item : items) {
            var stock = inventory.findByProduct_Id(item.getProduct().getId()).orElseThrow();
            stock.setAvailableQuantity(stock.getAvailableQuantity() + item.getQuantity());
        }
        order.cancel(reason);
        carts.releasePayment(order.getId());
    }

    private void confirmPayment(Order order) {
        order.setStatus(OrderStatus.CONFIRMED);
        carts.completePayment(order.getId());
    }

    private long paise(Order order) {
        return order.getTotalAmount().movePointRight(2).longValueExact();
    }

    public boolean isPaymentSimulationEnabled() {
        return paymentSimulationEnabled;
    }

    @Transactional(readOnly = true)
    public List<OrderDetails.Summary> history(String email) {
        var history = orders.findByUser_EmailIgnoreCaseOrderByCreatedAtDescIdDesc(email);
        if (history.isEmpty()) return List.of();
        var products = orders.findHistoryProducts(email).stream().collect(Collectors.groupingBy(
            OrderRepository.HistoryProduct::getOrderId,
            Collectors.mapping(item -> new OrderDetails.HistoryProduct(
                item.getId(), item.getProductId(), item.getName(), item.getImage(), item.getQuantity()), Collectors.toList())));
        return history.stream()
            .map(order -> new OrderDetails.Summary(order.getId(), order.getStatus(), order.getTotalAmount(),
                order.getCreatedAt(), order.getDeliveryCity(), order.getDeliveryState(), order.getShipmentLocation(),
                products.getOrDefault(order.getId(), List.of())))
            .toList();
    }

    @Transactional(readOnly = true)
    public OrderDetails details(String email, Long id) {
        var order = orders.findByIdAndUser_EmailIgnoreCase(id, email)
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
        return toDetails(order);
    }

    private OrderDetails toDetails(Order order) {
        var delivery = new OrderDetails.Delivery(order.getDeliveryName(), order.getDeliveryAddress(),
            order.getDeliveryCity(), order.getDeliveryPincode(), order.getDeliveryPhone(), order.getDeliveryState());
        var items = order.getItems().stream().map(item -> new OrderDetails.Item(item.getProduct().getId(), item.getProductName(),
            item.getUnitPrice(), item.getQuantity(), item.getLineTotal())).toList();
        String restriction = cancellationRestriction(order);
        return new OrderDetails(order.getId(), order.getStatus(), order.getTotalAmount(),
            order.getCreatedAt(), order.getUser().getEmail(), delivery, items, order.getPaymentMethod(),
            order.getStatus() == OrderStatus.PENDING_PAYMENT ? order.getPaymentLinkUrl() : null,
            order.getStatus() == OrderStatus.PENDING_PAYMENT && order.getPaymentMethod() == PaymentMethod.QR_SIMULATION
                ? order.getPaymentLinkId() : null,
            restriction == null, restriction, order.getCancellationReason(), order.getShipmentLocation());
    }

    @Transactional(readOnly = true)
    public List<SavedAddress> savedAddresses(String email) {
        var user = users.findByEmailIgnoreCase(email)
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED));
        return addresses.findAllByUser_IdOrderByDefaultAddressDescCreatedAtDesc(user.getId()).stream()
            .map(SavedAddress::from).toList();
    }

    private void saveAddress(User customer, Order order) {
        if (order.getDeliveryPhone() == null || order.getDeliveryState() == null
                || order.getDeliveryState().isBlank() || order.getDeliveryName().length() > 100
                || order.getDeliveryAddress().length() > 200) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "A phone, state, and full delivery address are required.");
        }
        var saved = addresses.findAllByUser_IdOrderByDefaultAddressDescCreatedAtDesc(customer.getId());
        var address = new Address();
        address.setUser(customer);
        address.setRecipientName(order.getDeliveryName());
        address.setPhoneNumber(order.getDeliveryPhone());
        address.setAddressLine1(order.getDeliveryAddress());
        address.setCity(order.getDeliveryCity());
        address.setState(order.getDeliveryState());
        address.setPostalCode(order.getDeliveryPincode());
        address.setCountry("India");
        address.setDefaultAddress(saved.isEmpty());
        var value = SavedAddress.from(address);
        boolean duplicate = saved.stream().map(SavedAddress::from).anyMatch(value::sameDelivery);
        if (!duplicate) addresses.save(address);
    }

    private OrderReceipt receipt(Order order) {
        return new OrderReceipt(order.getId(), order.getStatus(), order.getTotalAmount());
    }
}
