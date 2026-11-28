package com.shopverse.order.controller;

import com.shopverse.order.service.OrderService;
import com.shopverse.order.service.RazorpayTestGateway;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.util.HexFormat;
import java.util.Set;

@RestController
public class RazorpayWebhookController {
    public static final String PATH = "/api/payments/razorpay/webhook";
    private static final int MAX_PAYLOAD_BYTES = 64 * 1024;
    private static final Set<String> TERMINAL_EVENTS = Set.of(
        "payment_link.paid", "payment_link.cancelled", "payment_link.expired");

    private final OrderService orders;
    private final RazorpayTestGateway gateway;
    private final ObjectMapper mapper;
    private final String secret;

    public RazorpayWebhookController(OrderService orders, RazorpayTestGateway gateway, ObjectMapper mapper,
            @Value("${shopverse.payment.razorpay-webhook-secret:}") String secret) {
        this.orders = orders;
        this.gateway = gateway;
        this.mapper = mapper;
        this.secret = secret;
    }

    @PostMapping(PATH)
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void handle(HttpServletRequest request,
            @RequestHeader(value = "X-Razorpay-Signature", required = false) String signature) throws IOException {
        if (!gateway.isEnabled() || secret.isBlank()) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Test payment webhooks are unavailable.");
        }
        byte[] body = request.getInputStream().readNBytes(MAX_PAYLOAD_BYTES + 1);
        if (body.length > MAX_PAYLOAD_BYTES) {
            throw new ResponseStatusException(HttpStatus.CONTENT_TOO_LARGE);
        }
        if (!validSignature(body, signature)) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Invalid webhook signature.");
        }

        JsonNode event;
        try {
            event = mapper.readTree(body);
        } catch (JacksonException exception) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid webhook payload.");
        }
        if (event == null || !event.isObject() || !event.path("event").isString()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid webhook event.");
        }
        if (!TERMINAL_EVENTS.contains(event.path("event").stringValue())) return;
        String linkId = event.at("/payload/payment_link/entity/id").stringValue("");
        if (!linkId.matches("plink_[A-Za-z0-9]{1,58}")) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid payment link ID.");
        }
        orders.reconcilePaymentLink(linkId);
    }

    private boolean validSignature(byte[] body, String signature) {
        if (signature == null || !signature.matches("[0-9a-fA-F]{64}")) return false;
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
            return MessageDigest.isEqual(mac.doFinal(body), HexFormat.of().parseHex(signature));
        } catch (GeneralSecurityException exception) {
            throw new IllegalStateException("Cannot verify Razorpay webhook signatures", exception);
        }
    }
}
