package com.shopverse.order.controller;

import com.shopverse.order.service.OrderService;
import com.shopverse.order.service.OrderService.QrDecision;
import com.shopverse.order.service.OrderService.QrPayment;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping(QrPaymentController.PATH)
public class QrPaymentController {
    public static final String PATH = "/api/qr-payment";
    private final OrderService orders;

    public QrPaymentController(OrderService orders) {
        this.orders = orders;
    }

    @GetMapping
    public ResponseEntity<QrPayment> status(@RequestHeader(value = "X-Checkout-Token", required = false) String token) {
        return payment(token, null);
    }

    @PostMapping
    public ResponseEntity<QrPayment> decide(@RequestHeader(value = "X-Checkout-Token", required = false) String token,
            @Valid @RequestBody Decision request) {
        return payment(token, request.decision());
    }

    private ResponseEntity<QrPayment> payment(String token, QrDecision decision) {
        if (token == null || !token.matches("[0-9a-f]{64}")) throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(orders.qrPayment(token, decision));
    }

    @ExceptionHandler(ResponseStatusException.class)
    public ResponseEntity<Void> paymentError(ResponseStatusException error) {
        return ResponseEntity.status(error.getStatusCode()).cacheControl(CacheControl.noStore()).build();
    }

    public record Decision(@NotNull QrDecision decision) {}
}
