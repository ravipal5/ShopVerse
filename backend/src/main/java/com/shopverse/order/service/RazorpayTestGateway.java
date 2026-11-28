package com.shopverse.order.service;

import com.fasterxml.jackson.annotation.JsonProperty;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.server.ResponseStatusException;

import java.net.URI;
import java.net.http.HttpClient;
import java.time.Duration;
import java.time.Instant;
import java.util.Map;
import java.util.List;
import java.util.function.Supplier;

@Component
public class RazorpayTestGateway {
    private final boolean enabled;
    private final RestClient client;

    public RazorpayTestGateway(@Value("${shopverse.payment.razorpay-key-id:}") String keyId,
            @Value("${shopverse.payment.razorpay-key-secret:}") String keySecret) {
        enabled = keyId.startsWith("rzp_test_") && !keySecret.isBlank();
        var httpClient = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).build();
        var requestFactory = new JdkClientHttpRequestFactory(httpClient);
        requestFactory.setReadTimeout(Duration.ofSeconds(8));
        client = RestClient.builder().baseUrl("https://api.razorpay.com/v1")
            .requestFactory(requestFactory)
            .defaultHeaders(headers -> {
                if (enabled) headers.setBasicAuth(keyId, keySecret);
            }).build();
    }

    public boolean isEnabled() {
        return enabled;
    }

    public PaymentLink create(long amount, Long orderId) {
        return call(() -> client.post().uri("/payment_links")
            .body(Map.of("amount", amount, "currency", "INR", "accept_partial", false,
                "description", "ShopVerse test order #" + orderId,
                "expire_by", Instant.now().plus(Duration.ofMinutes(45)).getEpochSecond(),
                "notify", Map.of("sms", false, "email", false), "reminder_enable", false))
            .retrieve().body(PaymentLink.class));
    }

    public PaymentLink fetch(String linkId) {
        return call(() -> client.get().uri("/payment_links/{id}", linkId)
            .retrieve().body(PaymentLink.class));
    }

    public PaymentLink cancel(String linkId) {
        return call(() -> client.post().uri("/payment_links/{id}/cancel", linkId)
            .retrieve().body(PaymentLink.class));
    }

    private PaymentLink call(Supplier<PaymentLink> request) {
        if (!enabled) throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Razorpay Test Mode is unavailable.");
        try {
            var link = request.get();
            if (link != null && link.id() != null && link.currency() != null) return link;
        } catch (RestClientException exception) {
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "Razorpay could not verify Test Mode checkout.");
        }
        throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "Razorpay returned invalid payment information.");
    }

    public record PaymentLink(String id, String status, String currency, long amount,
            @JsonProperty("amount_paid") long amountPaid, @JsonProperty("short_url") String shortUrl,
            List<Payment> payments) {
        public boolean fullyCaptured(long expected) {
            return "paid".equals(status) && amountPaid == expected && payments != null
                && payments.stream().filter(payment -> "captured".equals(payment.status()))
                    .mapToLong(Payment::amount).sum() == expected;
        }

        public String trustedCheckoutUrl() {
            try {
                var uri = URI.create(shortUrl);
                if ("https".equals(uri.getScheme()) && "rzp.io".equalsIgnoreCase(uri.getHost())
                        && uri.getUserInfo() == null && uri.getPort() == -1) return shortUrl;
            } catch (IllegalArgumentException | NullPointerException exception) {
                // A missing or invalid URL cannot be used for checkout.
            }
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "Razorpay returned an invalid checkout URL.");
        }
    }

    public record Payment(long amount, String status) {}
}
