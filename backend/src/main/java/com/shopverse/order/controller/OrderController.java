package com.shopverse.order.controller;

import com.shopverse.order.dto.OrderReceipt;
import com.shopverse.order.dto.OrderDetails;
import com.shopverse.order.dto.PlaceOrderRequest;
import com.shopverse.order.service.OrderService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import org.springframework.dao.OptimisticLockingFailureException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.security.Principal;
import java.util.List;
import com.shopverse.user.dto.SavedAddress;

@RestController
@RequestMapping("/api/orders")
public class OrderController {
    private final OrderService orders;

    public OrderController(OrderService orders) {
        this.orders = orders;
    }

    @GetMapping
    public List<OrderDetails.Summary> history(Principal principal) {
        return orders.history(principal.getName());
    }

    @GetMapping("/{id}")
    public OrderDetails details(Principal principal, @PathVariable Long id) {
        return orders.details(principal.getName(), id);
    }

    @GetMapping("/saved-addresses")
    public List<SavedAddress> savedAddresses(Principal principal) {
        return orders.savedAddresses(principal.getName());
    }

    @GetMapping("/payment-options")
    public PaymentOptions paymentOptions() {
        return new PaymentOptions(orders.isPaymentSimulationEnabled(), orders.isRazorpayTestEnabled());
    }

    public record PaymentOptions(boolean simulationEnabled, boolean razorpayTestEnabled) {}

    @PostMapping("/{id}/cancel")
    public OrderDetails cancel(Principal principal, @PathVariable Long id, @Valid @RequestBody Cancellation request) {
        try {
            return orders.cancel(principal.getName(), id, request.reason());
        } catch (OptimisticLockingFailureException exception) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Stock changed. Please retry.", exception);
        }
    }

    public record Cancellation(@NotNull OrderService.CancellationReason reason) {}

    @PostMapping("/{id}/payment/refresh")
    public OrderDetails refreshPayment(Principal principal, @PathVariable Long id) {
        try {
            return orders.refreshPayment(principal.getName(), id);
        } catch (OptimisticLockingFailureException exception) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Stock changed. Please retry.", exception);
        }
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

    @ExceptionHandler(ResponseStatusException.class)
    public ResponseEntity<ProblemDetail> handleOrderError(ResponseStatusException exception) {
        return ResponseEntity.status(exception.getStatusCode()).body(exception.getBody());
    }
}
