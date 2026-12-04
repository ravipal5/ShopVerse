package com.shopverse.backend;

import com.shopverse.cart.CartService;
import com.shopverse.inventory.entity.Inventory;
import com.shopverse.inventory.repository.InventoryRepository;
import com.shopverse.order.dto.PlaceOrderRequest;
import com.shopverse.order.repository.OrderRepository;
import com.shopverse.order.service.OrderService;
import com.shopverse.order.service.RazorpayTestGateway;
import com.shopverse.order.entity.OrderStatus;
import com.shopverse.order.controller.RazorpayWebhookController;
import com.shopverse.product.entity.Product;
import com.shopverse.product.repository.ProductRepository;
import com.shopverse.recommendation.ProductInteraction;
import com.shopverse.recommendation.RecommendationService;
import com.shopverse.user.entity.User;
import com.shopverse.user.repository.UserRepository;
import com.jayway.jsonpath.JsonPath;
import jakarta.persistence.EntityManager;
import jakarta.servlet.Filter;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.context.WebApplicationContext;
import org.springframework.web.server.ResponseStatusException;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.util.HexFormat;
import java.util.List;
import java.util.UUID;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.when;
import static org.mockito.Mockito.verify;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest(properties = {
    "shopverse.payment.razorpay-webhook-secret=local-webhook-test-secret",
    "shopverse.payment.simulation-enabled=true"
})
@Transactional
class OrderPlacementTests {
    @Autowired private OrderService service;
    @Autowired private CartService carts;
    @Autowired private OrderRepository orders;
    @Autowired private InventoryRepository inventory;
    @Autowired private EntityManager entityManager;
    @Autowired private ProductRepository products;
    @Autowired private RecommendationService recommendations;
    @Autowired private UserRepository users;
    @Autowired private WebApplicationContext webContext;
    @Autowired private Filter springSecurityFilterChain;
    @Autowired private PasswordEncoder passwordEncoder;
    @MockitoBean private RazorpayTestGateway gateway;

    private MockMvc mvc;

    @Test
    void guestMergeAddsToTheAccountCartAndCanBeSafelyRetried() {
        var customer = customer();
        var other = customer();
        var product = stockedProduct(10);
        var saved = java.util.stream.IntStream.range(0, 2)
            .mapToObj(index -> new CartService.Addition(UUID.randomUUID(), product.getId())).toList();
        var guest = java.util.stream.IntStream.range(0, 3)
            .mapToObj(index -> new CartService.Addition(UUID.randomUUID(), product.getId())).toList();
        assertEquals(2, carts.change(customer.getId(), saved, List.of()).items().getFirst().quantity());
        assertEquals(5, carts.change(customer.getId(), guest, List.of()).items().getFirst().quantity());
        assertEquals(5, carts.change(customer.getId(), guest, List.of()).items().getFirst().quantity());
        assertEquals(5, carts.change(customer.getId(), List.of(new CartService.Addition(UUID.randomUUID(), product.getId())),
            List.of()).items().getFirst().quantity());
        assertEquals(product.getCategory(), recommendations.recommend(customer.getEmail()).interests().getFirst().category());
        assertTrue(carts.view(other.getId()).items().isEmpty());
        assertTrue(carts.change(other.getId(), List.of(), List.of(saved.getFirst().id())).items().isEmpty());
        assertEquals(5, carts.view(customer.getId()).items().getFirst().quantity());
        carts.change(customer.getId(), List.of(), List.of(guest.getFirst().id()));
        assertEquals(4, carts.change(customer.getId(), guest, List.of()).items().getFirst().quantity());
    }

    @Test
    void pendingPaymentKeepsAccountCartUnitsUntilConfirmedOrCancelled() {
        var customer = customer();
        var product = stockedProduct(5);
        UUID purchased = UUID.randomUUID();
        UUID other = UUID.randomUUID();
        carts.change(customer.getId(), List.of(new CartService.Addition(purchased, product.getId()),
            new CartService.Addition(other, product.getId())), List.of());
        var item = new PlaceOrderRequest.Item(product.getId(), 1, List.of(purchased));
        var cancelled = service.place(customer.getEmail(), qrRequest(item));
        assertEquals(2, carts.view(customer.getId()).items().getFirst().quantity());
        assertEquals(List.of(purchased), carts.view(customer.getId()).pending().getFirst().unitIds());
        assertThrows(ResponseStatusException.class, () -> service.place(customer.getEmail(), qrRequest(item)));
        var cancelToken = service.details(customer.getEmail(), cancelled.id()).qrApprovalToken();
        service.qrPayment(cancelToken, OrderService.QrDecision.CANCEL);
        assertTrue(carts.view(customer.getId()).pending().isEmpty());
        assertEquals(2, carts.view(customer.getId()).items().getFirst().quantity());

        var approved = service.place(customer.getEmail(), qrRequest(item));
        var approveToken = service.details(customer.getEmail(), approved.id()).qrApprovalToken();
        service.qrPayment(approveToken, OrderService.QrDecision.APPROVE);
        assertEquals(List.of(other), carts.view(customer.getId()).items().getFirst().unitIds());
    }

    private PlaceOrderRequest qrRequest(PlaceOrderRequest.Item item) {
        return new PlaceOrderRequest(UUID.randomUUID(), "Checkout Test", "Test address", "Test city",
            "110001", List.of(item), null, null, false, PlaceOrderRequest.PaymentMethod.QR_SIMULATION);
    }

    @Test
    void cancellationRestocksEligibleOrdersOnlyOnceAndBlocksShippedOrders() {
        var user = customer();
        var product = stockedProduct(5);
        var first = service.place(user.getEmail(), request(product.getId(), 2));
        var shipped = service.place(user.getEmail(), request(product.getId(), 1));
        orders.findById(shipped.id()).orElseThrow().setStatus(OrderStatus.SHIPPED);
        assertEquals(2, inventory.findByProduct_Id(product.getId()).orElseThrow().getAvailableQuantity());

        var reason = OrderService.CancellationReason.WRONG_ADDRESS;
        assertEquals(OrderStatus.CANCELLED, service.cancel(user.getEmail(), first.id(), reason).status());
        assertEquals("WRONG_ADDRESS", service.cancel(user.getEmail(), first.id(), reason).cancellationReason());
        assertEquals(4, inventory.findByProduct_Id(product.getId()).orElseThrow().getAvailableQuantity());

        var blocked = assertThrows(ResponseStatusException.class, () -> service.cancel(user.getEmail(), shipped.id(), reason));
        assertEquals(HttpStatus.CONFLICT, blocked.getStatusCode());
    }

    @Test
    void cancellingPendingOnlineOrderClosesItsPaymentLinkBeforeRestock() {
        var user = customer();
        var product = stockedProduct(3);
        var request = new PlaceOrderRequest(UUID.randomUUID(), "Checkout Test", "Test address", "Delhi",
            "110001", List.of(new PlaceOrderRequest.Item(product.getId(), 2)), "9000000000", "Delhi",
            false, PlaceOrderRequest.PaymentMethod.RAZORPAY_TEST);
        String linkId = "plink_canceltest";
        String url = "https://rzp.io/i/test-cancel";
        var open = new RazorpayTestGateway.PaymentLink(linkId, "created", "INR", 2500, 0, url, List.of());
        when(gateway.isEnabled()).thenReturn(true);
        when(gateway.create(eq(2500L), anyLong())).thenReturn(open);
        when(gateway.fetch(linkId)).thenReturn(open);
        when(gateway.cancel(linkId)).thenReturn(
            new RazorpayTestGateway.PaymentLink(linkId, "cancelled", "INR", 2500, 0, url, List.of()));

        var receipt = service.place(user.getEmail(), request);
        assertEquals(1, inventory.findByProduct_Id(product.getId()).orElseThrow().getAvailableQuantity());
        var cancelled = service.cancel(user.getEmail(), receipt.id(), OrderService.CancellationReason.OTHER);
        assertEquals(OrderStatus.CANCELLED, cancelled.status());
        assertNull(cancelled.paymentUrl());
        assertEquals(3, inventory.findByProduct_Id(product.getId()).orElseThrow().getAvailableQuantity());
        verify(gateway).cancel(linkId);
    }

    @Test
    void allowsFiveAtThePriceThresholdAndOnlyOneAboveIt() {
        var user = customer();
        var boundary = stockedProduct(12);
        boundary.setPrice(new BigDecimal("50000.00"));
        var premium = stockedProduct(12);
        premium.setPrice(new BigDecimal("50000.01"));
        products.flush();

        assertEquals(new BigDecimal("250000.00"),
            service.place(user.getEmail(), request(boundary.getId(), 5, PlaceOrderRequest.PaymentMethod.UPI_SIMULATION)).totalAmount());
        var rejected = assertThrows(ResponseStatusException.class,
            () -> service.place(user.getEmail(), request(boundary.getId(), 6)));
        assertEquals(HttpStatus.BAD_REQUEST, rejected.getStatusCode());
        assertEquals(7, inventory.findByProduct_Id(boundary.getId()).orElseThrow().getAvailableQuantity());
        assertEquals(new BigDecimal("50000.01"),
            service.place(user.getEmail(), request(premium.getId(), 1, PlaceOrderRequest.PaymentMethod.CARD_SIMULATION)).totalAmount());
        var premiumRejected = assertThrows(ResponseStatusException.class,
            () -> service.place(user.getEmail(), request(premium.getId(), 2)));
        assertEquals(HttpStatus.BAD_REQUEST, premiumRejected.getStatusCode());
        assertEquals(11, inventory.findByProduct_Id(premium.getId()).orElseThrow().getAvailableQuantity());
    }

    @Test
    void cashOnDeliveryUsesTheDatabaseTotalAndAcceptsExactlyThirtyThousand() {
        var user = customer();
        var product = stockedProduct(10);
        product.setPrice(new BigDecimal("15000.00"));
        assertEquals(new BigDecimal("30000.00"), service.place(user.getEmail(), request(product.getId(), 2)).totalAmount());
        product.setPrice(new BigDecimal("15000.01"));
        var cashOrder = request(product.getId(), 2);
        var error = assertThrows(ResponseStatusException.class, () -> service.place(user.getEmail(), cashOrder));
        assertEquals(HttpStatus.BAD_REQUEST, error.getStatusCode());
        assertTrue(error.getReason().contains("₹30,000"));
        assertEquals(8, inventory.findByProduct_Id(product.getId()).orElseThrow().getAvailableQuantity());
        assertTrue(orders.findByUser_IdAndRequestId(user.getId(), cashOrder.requestId().toString()).isEmpty());

        for (var method : List.of(PlaceOrderRequest.PaymentMethod.CARD_SIMULATION,
                PlaceOrderRequest.PaymentMethod.UPI_SIMULATION, PlaceOrderRequest.PaymentMethod.QR_SIMULATION)) {
            var receipt = service.place(user.getEmail(), request(product.getId(), 2, method));
            assertEquals(new BigDecimal("30000.02"), receipt.totalAmount());
            assertEquals(method, orders.findById(receipt.id()).orElseThrow().getPaymentMethod());
        }
    }

    @Test
    void demoQrRequiresItsTokenAndAllowsOnlyOneOutcome() throws Exception {
        var user = customer();
        var product = stockedProduct(4);
        var approval = service.place(user.getEmail(), request(product.getId(), 1, PlaceOrderRequest.PaymentMethod.QR_SIMULATION));
        var cancellation = service.place(user.getEmail(), request(product.getId(), 2, PlaceOrderRequest.PaymentMethod.QR_SIMULATION));
        assertEquals(OrderStatus.PENDING_PAYMENT, approval.status());
        assertEquals(1, inventory.findByProduct_Id(product.getId()).orElseThrow().getAvailableQuantity());
        String approvalToken = service.details(user.getEmail(), approval.id()).qrApprovalToken();
        String cancellationToken = service.details(user.getEmail(), cancellation.id()).qrApprovalToken();
        assertTrue(approvalToken.matches("[0-9a-f]{64}"));

        mvc.perform(get("/api/qr-payment").header("X-Checkout-Token", "0".repeat(64)))
            .andExpect(status().isNotFound());
        mvc.perform(get("/api/qr-payment").header("X-Checkout-Token", approvalToken))
            .andExpect(status().isOk()).andExpect(jsonPath("$.status").value("PENDING_PAYMENT"))
            .andExpect(jsonPath("$.totalAmount").value(12.5)).andExpect(jsonPath("$.email").doesNotExist());
        mvc.perform(post("/api/qr-payment").header("X-Checkout-Token", approvalToken)
                .contentType(MediaType.APPLICATION_JSON).content("{\"decision\":\"APPROVE\"}"))
            .andExpect(status().isOk()).andExpect(jsonPath("$.status").value("CONFIRMED"));
        assertEquals(OrderStatus.CONFIRMED, service.qrPayment(approvalToken, OrderService.QrDecision.CANCEL).status());
        for (int attempt = 0; attempt < 2; attempt++) {
            mvc.perform(post("/api/qr-payment").header("X-Checkout-Token", cancellationToken)
                    .contentType(MediaType.APPLICATION_JSON).content("{\"decision\":\"CANCEL\"}"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.status").value("CANCELLED"));
        }
        assertEquals(OrderStatus.CANCELLED, service.qrPayment(cancellationToken, OrderService.QrDecision.APPROVE).status());
        assertEquals(3, inventory.findByProduct_Id(product.getId()).orElseThrow().getAvailableQuantity());
    }

    @Test
    void signedExpiryWebhookRestoresStockOnlyOnce() throws Exception {
        var user = customer();
        var product = stockedProduct(3);
        var request = new PlaceOrderRequest(UUID.randomUUID(), "Checkout Test", "Test address", "Delhi",
            "110001", List.of(new PlaceOrderRequest.Item(product.getId(), 2)), "9000000000", "Delhi",
            false, PlaceOrderRequest.PaymentMethod.RAZORPAY_TEST);
        String linkId = "plink_testexpiry";
        String url = "https://rzp.io/i/test-expiry";
        when(gateway.isEnabled()).thenReturn(true);
        when(gateway.create(eq(2500L), anyLong())).thenReturn(
            new RazorpayTestGateway.PaymentLink(linkId, "created", "INR", 2500, 0, url, List.of()));
        when(gateway.fetch(linkId)).thenReturn(
            new RazorpayTestGateway.PaymentLink(linkId, "expired", "INR", 2500, 0, url, List.of()));
        var placed = service.place(user.getEmail(), request);
        String body = """
            {"event":"payment_link.expired","payload":{"payment_link":{"entity":{"id":"%s"}}}}
            """.formatted(linkId);
        var mac = Mac.getInstance("HmacSHA256");
        mac.init(new SecretKeySpec("local-webhook-test-secret".getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
        String signature = HexFormat.of().formatHex(mac.doFinal(body.getBytes(StandardCharsets.UTF_8)));

        mvc.perform(post(RazorpayWebhookController.PATH).header("X-Razorpay-Signature", signature)
                .contentType(MediaType.APPLICATION_JSON).content(body.strip()))
            .andExpect(status().isUnauthorized());
        assertEquals(OrderStatus.PENDING_PAYMENT, service.details(user.getEmail(), placed.id()).status());
        assertEquals(1, inventory.findByProduct_Id(product.getId()).orElseThrow().getAvailableQuantity());

        for (int replay = 0; replay < 2; replay++) {
            mvc.perform(post(RazorpayWebhookController.PATH).header("X-Razorpay-Signature", signature)
                    .contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isNoContent());
        }
        assertEquals(OrderStatus.CANCELLED, service.details(user.getEmail(), placed.id()).status());
        assertEquals(3, inventory.findByProduct_Id(product.getId()).orElseThrow().getAvailableQuantity());
        verify(gateway).fetch(linkId);
    }

    @Test
    void razorpayOrderConfirmsOnlyAfterMatchingCapturedPayment() {
        var user = customer();
        var product = stockedProduct(3);
        var request = new PlaceOrderRequest(UUID.randomUUID(), "Checkout Test", "Test address", "Delhi",
            "110001", List.of(new PlaceOrderRequest.Item(product.getId(), 2)), "9000000000", "Delhi",
            false, PlaceOrderRequest.PaymentMethod.RAZORPAY_TEST);
        String linkId = "plink_verification";
        String url = "https://rzp.io/i/test-checkout";
        when(gateway.isEnabled()).thenReturn(true);
        when(gateway.create(eq(2500L), anyLong())).thenReturn(
            new RazorpayTestGateway.PaymentLink(linkId, "created", "INR", 2500, 0, url, List.of()));
        when(gateway.fetch(linkId)).thenReturn(
            new RazorpayTestGateway.PaymentLink(linkId, "paid", "INR", 2500, 2500, url,
                List.of(new RazorpayTestGateway.Payment(2500, "authorized"))),
            new RazorpayTestGateway.PaymentLink(linkId, "paid", "INR", 2500, 2500, url,
                List.of(new RazorpayTestGateway.Payment(2500, "captured"))));

        var receipt = service.place(user.getEmail(), request);
        assertEquals(OrderStatus.PENDING_PAYMENT, receipt.status());
        assertEquals(url, service.details(user.getEmail(), receipt.id()).paymentUrl());
        assertEquals(OrderStatus.PENDING_PAYMENT, service.refreshPayment(user.getEmail(), receipt.id()).status());
        var settled = service.refreshPayment(user.getEmail(), receipt.id());
        assertEquals(OrderStatus.CONFIRMED, settled.status());
        assertNull(settled.paymentUrl());
        assertFalse(settled.canCancel());
        assertEquals(1, inventory.findByProduct_Id(product.getId()).orElseThrow().getAvailableQuantity());
    }

    @BeforeEach
    void configureMvc() {
        mvc = MockMvcBuilders.webAppContextSetup(webContext)
            .addFilters(springSecurityFilterChain)
            .build();
    }

    @Test
    void orderEndpointRequiresSessionAndCsrfAndReturnsReceipt() throws Exception {
        var user = customer();
        String password = "local-checkout-test-password";
        user.setPasswordHash(passwordEncoder.encode(password));
        users.flush();
        var product = stockedProduct(3);
        product.setImage("https://example.com/order-thumbnail.webp");
        var relatedProduct = stockedProduct(2);
        var outOfStockProduct = stockedProduct(0);
        product.setDescription("Sample product description");
        product.setColor("Black");
        product.setGalleryImages(List.of("/test-front.jpg", "/test-back.jpg"));
        products.flush();
        mvc.perform(get("/api/products/{id}", product.getId()))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.description").value("Sample product description"))
            .andExpect(jsonPath("$.color").value("Black"))
            .andExpect(jsonPath("$.galleryImages[0]").value("/test-front.jpg"))
            .andExpect(jsonPath("$.galleryImages[1]").value("/test-back.jpg"));
        mvc.perform(get("/api/products/{id}/related", product.getId()))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$[?(@.id == " + relatedProduct.getId() + ")]").isNotEmpty())
            .andExpect(jsonPath("$[?(@.id == " + outOfStockProduct.getId() + ")]").isEmpty());
        mvc.perform(get("/api/products/{id}/related", product.getId()).param("includeUnavailable", "true"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$[?(@.id == " + relatedProduct.getId() + ")]").isNotEmpty())
            .andExpect(jsonPath("$[?(@.id == " + outOfStockProduct.getId() + ")]").isNotEmpty())
            .andExpect(jsonPath("$[?(@.id == " + product.getId() + ")]").isEmpty());
        String orderBody = """
            {"requestId":"%s","fullName":"Checkout Test","address":"Test address",
             "city":"Test city","pincode":"110001","phone":"9000000000","state":"Delhi","saveAddress":true,
             "items":[{"productId":%d,"quantity":2}]}
            """.formatted(UUID.randomUUID(), product.getId());

        mvc.perform(post("/api/orders").contentType(MediaType.APPLICATION_JSON).content(orderBody))
            .andExpect(status().isForbidden());

        var csrf = mvc.perform(get("/api/auth/csrf")).andReturn().getResponse();
        var cookie = csrf.getCookie("XSRF-TOKEN");
        assertNotNull(cookie);
        String token = JsonPath.read(csrf.getContentAsString(), "$.token");
        var login = mvc.perform(post("/api/auth/login").cookie(cookie).header("X-XSRF-TOKEN", token)
                .contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"email":"%s","password":"%s"}
                    """.formatted(user.getEmail(), password)))
            .andExpect(status().isOk()).andReturn();
        var session = (MockHttpSession) login.getRequest().getSession(false);
        assertNotNull(session);

        mvc.perform(post("/api/orders").session(session)
                .contentType(MediaType.APPLICATION_JSON).content(orderBody))
            .andExpect(status().isForbidden());

        var orderCsrf = mvc.perform(get("/api/auth/csrf").session(session)).andReturn().getResponse();
        var orderCookie = orderCsrf.getCookie("XSRF-TOKEN");
        assertNotNull(orderCookie);
        String orderToken = JsonPath.read(orderCsrf.getContentAsString(), "$.token");

        mvc.perform(get("/api/account/wishlist")).andExpect(status().isForbidden());
        String wishlistAdd = """
            {"accountId":%d,"adds":[%d,%d],"removes":[]}
            """.formatted(user.getId(), product.getId(), product.getId());
        mvc.perform(post("/api/account/wishlist").session(session).cookie(orderCookie)
                .header("X-XSRF-TOKEN", orderToken).contentType(MediaType.APPLICATION_JSON).content(wishlistAdd))
            .andExpect(status().isOk()).andExpect(jsonPath("$.products.length()").value(1));
        mvc.perform(get("/api/account/wishlist").session(session)).andExpect(status().isOk())
            .andExpect(jsonPath("$.products[0].id").value(product.getId()));
        mvc.perform(get("/api/recommendations").session(session))
            .andExpect(status().isOk()).andExpect(jsonPath("$.interests[0].category").value(product.getCategory()));
        mvc.perform(post("/api/account/wishlist").session(session).cookie(orderCookie)
                .header("X-XSRF-TOKEN", orderToken).contentType(MediaType.APPLICATION_JSON).content("""
                    {"accountId":%d,"adds":[],"removes":[%d]}
                    """.formatted(user.getId(), product.getId())))
            .andExpect(status().isOk()).andExpect(jsonPath("$.products").isEmpty());

        String interactionBody = """
            {"productId":%d,"type":"PRODUCT_VIEW"}
            """.formatted(product.getId());
        mvc.perform(post("/api/product-interactions").cookie(orderCookie)
                .header("X-XSRF-TOKEN", orderToken)
                .contentType(MediaType.APPLICATION_JSON).content(interactionBody))
            .andExpect(status().isForbidden());

        mvc.perform(post("/api/product-interactions").session(session)
                .contentType(MediaType.APPLICATION_JSON).content(interactionBody))
            .andExpect(status().isForbidden());

        mvc.perform(get("/api/recommendations").session(session))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.personalized").value(false));
        mvc.perform(post("/api/product-interactions").session(session).cookie(orderCookie)
                .header("X-XSRF-TOKEN", orderToken)
                .contentType(MediaType.APPLICATION_JSON).content(interactionBody))
            .andExpect(status().isNoContent());
        mvc.perform(get("/api/recommendations").session(session))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.personalized").value(true))
            .andExpect(jsonPath("$.products[?(@.id == " + relatedProduct.getId() + ")]").isNotEmpty());

        var orderResult = mvc.perform(post("/api/orders").session(session).cookie(orderCookie)
                .header("X-XSRF-TOKEN", orderToken)
                .contentType(MediaType.APPLICATION_JSON).content(orderBody))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.id").isNumber())
            .andExpect(jsonPath("$.status").value("PLACED"))
            .andExpect(jsonPath("$.totalAmount").value(25)).andReturn();
        Number orderId = JsonPath.read(orderResult.getResponse().getContentAsString(), "$.id");
        mvc.perform(get("/api/orders/{id}", orderId).session(session))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.delivery.phone").value("9000000000"))
            .andExpect(jsonPath("$.delivery.state").value("Delhi"))
            .andExpect(jsonPath("$.items[0].name").value(product.getName()))
            .andExpect(jsonPath("$.items[0].productId").value(product.getId()))
            .andExpect(jsonPath("$.paymentMethod").value("CASH_ON_DELIVERY"));
        mvc.perform(get("/api/orders").session(session))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$[0].id").value(orderId.intValue()))
            .andExpect(jsonPath("$[0].status").value("PLACED"))
            .andExpect(jsonPath("$[0].deliveryCity").value("Test city"))
            .andExpect(jsonPath("$[0].deliveryState").value("Delhi"))
            .andExpect(jsonPath("$[0].products[0].name").value(product.getName()))
            .andExpect(jsonPath("$[0].products[0].productId").value(product.getId()))
            .andExpect(jsonPath("$[0].products[0].image").value("https://example.com/order-thumbnail.webp"))
            .andExpect(jsonPath("$[0].products[0].quantity").value(2));
        mvc.perform(get("/api/orders/saved-addresses").session(session))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$[0].address").value("Test address"));
        mvc.perform(put("/api/account/notifications").session(session).cookie(orderCookie)
                .header("X-XSRF-TOKEN", orderToken).contentType(MediaType.APPLICATION_JSON)
                .content("{\"orders\":false,\"recommendations\":true}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.orderNotifications").value(false));
        mvc.perform(put("/api/account/payment-preference").session(session).cookie(orderCookie)
                .header("X-XSRF-TOKEN", orderToken).contentType(MediaType.APPLICATION_JSON)
                .content("{\"method\":\"RAZORPAY_TEST\"}"))
            .andExpect(status().isOk());
        mvc.perform(get("/api/account").session(session))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.recommendationNotifications").value(true))
            .andExpect(jsonPath("$.preferredPaymentMethod").value("RAZORPAY_TEST"));
        mvc.perform(delete("/api/account/payment-preference").session(session).cookie(orderCookie)
                .header("X-XSRF-TOKEN", orderToken))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.preferredPaymentMethod").value("CASH_ON_DELIVERY"));
        var addressList = mvc.perform(get("/api/account/addresses").session(session))
            .andExpect(status().isOk()).andReturn();
        Number addressId = JsonPath.read(addressList.getResponse().getContentAsString(), "$[0].id");
        var secondAddress = mvc.perform(post("/api/account/addresses").session(session).cookie(orderCookie)
                .header("X-XSRF-TOKEN", orderToken).contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"name":"Second delivery address","phone":"9000000000","address":"Another test address",
                     "city":"Test city","state":"Delhi","pincode":"110001"}
                    """))
            .andExpect(status().isCreated()).andReturn();
        Number secondAddressId = JsonPath.read(secondAddress.getResponse().getContentAsString(), "$.id");
        mvc.perform(put("/api/account/addresses/{id}/default", secondAddressId).session(session).cookie(orderCookie)
                .header("X-XSRF-TOKEN", orderToken))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$[0].id").value(secondAddressId.intValue()))
            .andExpect(jsonPath("$[0].defaultAddress").value(true))
            .andExpect(jsonPath("$[1].defaultAddress").value(false));
        mvc.perform(delete("/api/account/addresses/{id}", secondAddressId).session(session).cookie(orderCookie)
                .header("X-XSRF-TOKEN", orderToken))
            .andExpect(status().isNoContent());
        mvc.perform(get("/api/account/addresses").session(session))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$[0].id").value(addressId.intValue()))
            .andExpect(jsonPath("$[0].defaultAddress").value(true));
        mvc.perform(get("/api/orders/{id}", orderId).session(session))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.delivery.address").value("Test address"));
        assertEquals(HttpStatus.NOT_FOUND, assertThrows(ResponseStatusException.class,
            () -> service.details("another-customer@shopverse.test", orderId.longValue())).getStatusCode());
        assertTrue(service.savedAddresses(customer().getEmail()).isEmpty());

        mvc.perform(put("/api/products/{id}/reviews", relatedProduct.getId()).session(session).cookie(orderCookie)
                .header("X-XSRF-TOKEN", orderToken).contentType(MediaType.APPLICATION_JSON)
                .content("{\"rating\":5,\"comment\":\"Cannot review an unpurchased item\"}"))
            .andExpect(status().isForbidden());
        mvc.perform(put("/api/products/{id}/reviews", product.getId()).session(session).cookie(orderCookie)
                .header("X-XSRF-TOKEN", orderToken).contentType(MediaType.APPLICATION_JSON)
                .content("{\"rating\":5,\"comment\":\"Product arrived as expected\"}"))
            .andExpect(status().isOk());
        mvc.perform(get("/api/products/{id}/reviews", product.getId()))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.total").value(1))
            .andExpect(jsonPath("$.average").value(5))
            .andExpect(jsonPath("$.canReview").value(false))
            .andExpect(jsonPath("$.ownReview").doesNotExist())
            .andExpect(jsonPath("$.reviews[0].comment").value("Product arrived as expected"))
            .andExpect(jsonPath("$.reviews[0].email").doesNotExist());
        var ownerFeed = mvc.perform(get("/api/products/{id}/reviews", product.getId()).session(session))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.ownReview.comment").value("Product arrived as expected")).andReturn();
        Number reviewId = JsonPath.read(ownerFeed.getResponse().getContentAsString(), "$.ownReview.id");
        var visitor = customer();
        visitor.setPasswordHash(passwordEncoder.encode(password));
        var visitorLogin = mvc.perform(post("/api/auth/login").cookie(orderCookie).header("X-XSRF-TOKEN", orderToken)
                .contentType(MediaType.APPLICATION_JSON).content("""
                    {"email":"%s","password":"%s"}
                    """.formatted(visitor.getEmail(), password))).andExpect(status().isOk()).andReturn();
        var visitorSession = (MockHttpSession) visitorLogin.getRequest().getSession(false);
        mvc.perform(get("/api/products/{id}/reviews", product.getId()).session(visitorSession))
            .andExpect(status().isOk()).andExpect(jsonPath("$.ownReview").doesNotExist());
        var visitorCsrf = mvc.perform(get("/api/auth/csrf").session(visitorSession)).andReturn().getResponse();
        mvc.perform(put("/api/products/{id}/reviews", product.getId()).session(visitorSession)
                .cookie(visitorCsrf.getCookie("XSRF-TOKEN"))
                .header("X-XSRF-TOKEN", (String) JsonPath.read(visitorCsrf.getContentAsString(), "$.token"))
                .contentType(MediaType.APPLICATION_JSON).content("{\"rating\":1,\"comment\":\"Attempted edit\"}"))
            .andExpect(status().isForbidden());
        mvc.perform(put("/api/products/{id}/reviews", product.getId()).session(session).cookie(orderCookie)
                .header("X-XSRF-TOKEN", orderToken).contentType(MediaType.APPLICATION_JSON)
                .content("{\"rating\":4,\"comment\":\"Updated by the original reviewer\"}"))
            .andExpect(status().isOk()).andExpect(jsonPath("$.id").value(reviewId.intValue()));
        mvc.perform(get("/api/products/{id}/reviews", product.getId()).session(session))
            .andExpect(status().isOk()).andExpect(jsonPath("$.total").value(1))
            .andExpect(jsonPath("$.ownReview.rating").value(4));

        mvc.perform(get("/api/recommendations").session(session))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.personalized").value(true))
            .andExpect(jsonPath("$.products[0].id").value(relatedProduct.getId()))
            .andExpect(jsonPath("$.products[?(@.category != 'Test')]").isEmpty())
            .andExpect(jsonPath("$.purchasedProductIds[0]").value(product.getId().intValue()))
            .andExpect(jsonPath("$.products[?(@.id == " + product.getId() + ")]").isEmpty())
            .andExpect(jsonPath("$.products[?(@.id == " + outOfStockProduct.getId() + ")]").isEmpty());

        mvc.perform(get("/api/recommendations"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.personalized").value(false))
            .andExpect(jsonPath("$.purchasedProductIds").isEmpty())
            .andExpect(jsonPath("$.products[?(@.id == " + outOfStockProduct.getId() + ")]").isEmpty());

        var otherLogin = mvc.perform(post("/api/auth/login").cookie(orderCookie).header("X-XSRF-TOKEN", orderToken)
                .contentType(MediaType.APPLICATION_JSON).content("""
                    {"email":"%s","password":"%s"}
                    """.formatted(user.getEmail(), password)))
            .andExpect(status().isOk()).andReturn();
        var otherSession = (MockHttpSession) otherLogin.getRequest().getSession(false);
        assertNotNull(otherSession);
        mvc.perform(put("/api/account/security/password").session(session).cookie(orderCookie)
                .header("X-XSRF-TOKEN", orderToken).contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"oldPassword":"incorrect","newPassword":"replacement-password","confirmation":"replacement-password"}
                    """))
            .andExpect(status().isBadRequest());
        mvc.perform(put("/api/account/security/password").session(session).cookie(orderCookie)
                .header("X-XSRF-TOKEN", orderToken).contentType(MediaType.APPLICATION_JSON)
                .content("""
                    {"oldPassword":"%s","newPassword":"replacement-password","confirmation":"replacement-password"}
                    """.formatted(password)))
            .andExpect(status().isNoContent());
        mvc.perform(get("/api/auth/me").session(session))
            .andExpect(status().isOk()).andExpect(jsonPath("$.authenticated").value(false));
        mvc.perform(get("/api/auth/me").session(otherSession))
            .andExpect(status().isOk()).andExpect(jsonPath("$.authenticated").value(false));
    }

    @Test
    void retryReturnsOriginalOrderAndOnlyDeductsStockOnce() throws Exception {
        var user = customer();
        var product = stockedProduct(3);
        var request = request(product.getId(), 2);

        var receipt = service.place(user.getEmail(), request);
        assertEquals(receipt, service.place(user.getEmail(), request));
        assertEquals(new BigDecimal("25.00"), receipt.totalAmount());
        entityManager.flush();
        entityManager.clear();
        assertEquals(1, inventory.findByProduct_Id(product.getId()).orElseThrow().getAvailableQuantity());
        mvc.perform(get("/api/products/{id}", product.getId())).andExpect(status().isOk())
            .andExpect(jsonPath("$.availableQuantity").value(1));
        var order = orders.findById(receipt.id()).orElseThrow();
        assertEquals(user.getId(), order.getUser().getId());
        assertEquals("Checkout test product", order.getItems().getFirst().getProductName());
    }

    @Test
    void insufficientStockRejectsOrder() {
        var user = customer();
        var product = stockedProduct(1);
        var request = request(product.getId(), 2);

        var error = assertThrows(ResponseStatusException.class,
            () -> service.place(user.getEmail(), request));
        assertEquals(HttpStatus.CONFLICT, error.getStatusCode());
        assertEquals(1, inventory.findByProduct_Id(product.getId()).orElseThrow().getAvailableQuantity());
        assertTrue(orders.findByUser_IdAndRequestId(user.getId(), request.requestId().toString()).isEmpty());
    }

    @Test
    void productFinderRanksCatalogMatchesWithinBudgetAndStock() throws Exception {
        var best = stockedProduct(2);
        best.setDescription("Wireless headphones with microphone");
        var second = stockedProduct(1);
        second.setDescription("Wireless headphones");
        var expensive = stockedProduct(1);
        expensive.setPrice(new BigDecimal("30.00"));
        expensive.setDescription(best.getDescription());
        stockedProduct(0).setDescription(best.getDescription());
        var otherCategory = stockedProduct(2);
        otherCategory.setCategory("Other");
        otherCategory.setDescription(best.getDescription());
        entityManager.flush();
        entityManager.clear();

        mvc.perform(get("/api/product-finder").param("category", "Test")
                .param("budget", "12.50").param("query", "WIRELESS microphone"))
            .andExpect(status().isOk()).andExpect(jsonPath("$.length()").value(2))
            .andExpect(jsonPath("$[0].product.id").value(best.getId().intValue()))
            .andExpect(jsonPath("$[0].matchedTerms[1]").value("microphone"))
            .andExpect(jsonPath("$[1].product.id").value(second.getId().intValue()));
        mvc.perform(get("/api/product-finder").param("category", "Test").param("budget", "-1"))
            .andExpect(status().isBadRequest());
        mvc.perform(get("/api/product-finder").param("category", "Test").param("query", "unmatchedterm"))
            .andExpect(status().isOk()).andExpect(jsonPath("$.length()").value(0));
    }

    @Test
    void phoneFinderRequiresDocumentedFeaturesAndPersonalizesOnlyWithOptIn() throws Exception {
        var cheaper = stockedProduct(1);
        var preferred = stockedProduct(1);
        for (var phone : List.of(cheaper, preferred)) {
            phone.setCategory("Smartphones");
            phone.setDescription("OLED display with facial recognition");
        }
        cheaper.setPrice(new BigDecimal("0.75"));
        preferred.setPrice(new BigDecimal("1.00"));
        var unavailable = stockedProduct(0);
        unavailable.setCategory("Smartphones");
        unavailable.setDescription(preferred.getDescription());
        unavailable.setPrice(new BigDecimal("0.51"));
        var user = customer();
        String password = "Finder-test-password-123";
        user.setPasswordHash(passwordEncoder.encode(password));
        recommendations.recordInteraction(user.getEmail(), preferred.getId(), ProductInteraction.Type.CART_ADD);
        entityManager.flush();
        entityManager.clear();

        var csrf = mvc.perform(get("/api/auth/csrf")).andReturn().getResponse();
        String token = JsonPath.read(csrf.getContentAsString(), "$.token");
        var login = mvc.perform(post("/api/auth/login").cookie(csrf.getCookie("XSRF-TOKEN")).header("X-XSRF-TOKEN", token)
                .contentType(MediaType.APPLICATION_JSON).content("""
                    {"email":"%s","password":"%s"}
                    """.formatted(user.getEmail(), password)))
            .andExpect(status().isOk()).andReturn();
        var session = (MockHttpSession) login.getRequest().getSession(false);
        assertNotNull(session);

        mvc.perform(get("/api/product-finder").param("category", "Smartphones").param("budget", "1.00")
                .param("query", "unlock with my face").param("required", "OLED_DISPLAY", "FACE_UNLOCK")
                .param("personalize", "true"))
            .andExpect(status().isOk()).andExpect(jsonPath("$.length()").value(2))
            .andExpect(jsonPath("$[0].product.id").value(cheaper.getId().intValue()));
        mvc.perform(get("/api/product-finder").session(session).param("category", "Smartphones").param("budget", "1.00")
                .param("query", "unlock with my face").param("required", "OLED_DISPLAY", "FACE_UNLOCK")
                .param("personalize", "true"))
            .andExpect(status().isOk()).andExpect(jsonPath("$[0].product.id").value(preferred.getId().intValue()))
            .andExpect(jsonPath("$[0].catalogFeatures[1]").value("Face unlock"));
        mvc.perform(get("/api/product-finder").session(session).param("category", "Smartphones").param("budget", "1.00")
                .param("query", "unlock with my face").param("personalize", "false"))
            .andExpect(status().isOk()).andExpect(jsonPath("$[0].product.id").value(cheaper.getId().intValue()));
    }

    @Test
    void keepsMultipleAccountInterestsWithIndependentBudgetsAndRestoresDismissedPicks() throws Exception {
        var customer = customer();
        var password = "Interest-test-password-123";
        customer.setPasswordHash(passwordEncoder.encode(password));
        var phone = stockedProduct(3);
        phone.setCategory("Intent phones");
        var sunglasses = stockedProduct(3);
        sunglasses.setCategory("Intent sunglasses");
        var laptop = stockedProduct(3);
        laptop.setCategory("Intent laptops");
        laptop.setPrice(new BigDecimal("75000.00"));
        var expensive = stockedProduct(3);
        expensive.setCategory(laptop.getCategory());
        expensive.setPrice(new BigDecimal("95000.00"));
        entityManager.flush();

        var csrf = mvc.perform(get("/api/auth/csrf")).andReturn().getResponse();
        var token = JsonPath.<String>read(csrf.getContentAsString(), "$.token");
        var login = mvc.perform(post("/api/auth/login").cookie(csrf.getCookie("XSRF-TOKEN")).header("X-XSRF-TOKEN", token)
                .contentType(MediaType.APPLICATION_JSON).content("""
                    {"email":"%s","password":"%s"}
                    """.formatted(customer.getEmail(), password)))
            .andExpect(status().isOk()).andReturn();
        var session = (MockHttpSession) login.getRequest().getSession(false);
        var signedCsrf = mvc.perform(get("/api/auth/csrf").session(session)).andReturn().getResponse();
        var cookie = signedCsrf.getCookie("XSRF-TOKEN");
        token = JsonPath.read(signedCsrf.getContentAsString(), "$.token");
        for (var search : List.of(
                "{\"category\":\"Intent phones\",\"query\":\"iphone\"}",
                "{\"category\":\"Intent sunglasses\",\"query\":\"sunglasses\"}",
                "{\"category\":\"Intent laptops\",\"query\":\"laptop\",\"budget\":80000}")) {
            mvc.perform(post("/api/shopping-searches").session(session).cookie(cookie).header("X-XSRF-TOKEN", token)
                    .contentType(MediaType.APPLICATION_JSON).content("{\"accountId\":" + customer.getId() + "," + search.substring(1)))
                .andExpect(status().isNoContent());
        }
        entityManager.createQuery("update ShoppingPreference signal set signal.occurredAt = :older where signal.user.id = :userId and signal.category = :category")
            .setParameter("older", java.time.Instant.now().minus(12, java.time.temporal.ChronoUnit.DAYS))
            .setParameter("userId", customer.getId()).setParameter("category", phone.getCategory()).executeUpdate();
        entityManager.clear();

        mvc.perform(get("/api/recommendations").session(session))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.interests.length()").value(3))
            .andExpect(jsonPath("$.groups.length()").value(3))
            .andExpect(result -> {
                List<java.util.Map<String, Object>> groups = JsonPath.read(result.getResponse().getContentAsString(), "$.groups");
                var laptops = groups.stream().filter(group -> "Intent laptops".equals(group.get("category"))).findFirst().orElseThrow();
                assertEquals("Fits your budget.", JsonPath.parse(laptops).<String>read("$.items[0].reason"));
            })
            .andExpect(jsonPath("$.interests[2].category").value(phone.getCategory()))
            .andExpect(result -> {
                List<Number> budgets = JsonPath.read(result.getResponse().getContentAsString(),
                    "$.interests[?(@.category == 'Intent laptops')].budget");
                assertEquals(1, budgets.size());
                assertEquals(80000.0, budgets.getFirst().doubleValue());
            })
            .andExpect(jsonPath("$.products[?(@.id == " + laptop.getId() + ")]").isNotEmpty())
            .andExpect(jsonPath("$.products[?(@.id == " + expensive.getId() + ")]").isEmpty());
        mvc.perform(get("/api/recommendations")).andExpect(jsonPath("$.interests").isEmpty());

        for (boolean dismissed : List.of(true, true, false)) {
            mvc.perform(put("/api/recommendations/dismissals/{id}", laptop.getId()).session(session).cookie(cookie)
                    .header("X-XSRF-TOKEN", token).contentType(MediaType.APPLICATION_JSON)
                    .content("{\"accountId\":" + customer.getId() + ",\"dismissed\":" + dismissed + "}"))
                .andExpect(status().isNoContent());
            var refresh = mvc.perform(get("/api/recommendations").session(session));
            if (dismissed) refresh.andExpect(jsonPath("$.dismissedProductIds.length()").value(1))
                .andExpect(jsonPath("$.products[?(@.id == " + laptop.getId() + ")]").isEmpty())
                .andExpect(jsonPath("$.groups[?(@.category == 'Intent laptops')]").isEmpty());
            else refresh.andExpect(jsonPath("$.dismissedProductIds").isEmpty())
                .andExpect(jsonPath("$.products[?(@.id == " + laptop.getId() + ")]").isNotEmpty());
        }
        for (int budget : List.of(1, 80000)) {
            mvc.perform(put("/api/recommendations/interests/budget").session(session).cookie(cookie)
                    .header("X-XSRF-TOKEN", token).contentType(MediaType.APPLICATION_JSON).content("""
                        {"accountId":%d,"category":"Intent laptops","budget":%d}
                        """.formatted(customer.getId(), budget)))
                .andExpect(status().isNoContent());
            mvc.perform(get("/api/recommendations").session(session)).andExpect(status().isOk())
                .andExpect(result -> {
                    List<java.util.Map<String, Object>> interests = JsonPath.read(result.getResponse().getContentAsString(), "$.interests");
                    var laptops = interests.stream().filter(interest -> "Intent laptops".equals(interest.get("category")))
                        .findFirst().orElseThrow();
                    assertEquals((double) budget, ((Number) laptops.get("budget")).doubleValue());
                    assertEquals(budget == 1, laptops.get("noMatchesInPriceRange"));
                    assertEquals("laptop", laptops.get("query"));
                    assertEquals(3, interests.size());
                });
        }
    }

    @Test
    void ranksAnInterestByItsFiltersAndLowersSimilarDismissedProducts() {
        var shopper = customer();
        var category = "Preference ranking laptops";
        var matching = stockedProduct(5);
        matching.setCategory(category);
        matching.setColor("Blue");
        matching.setPrice(new BigDecimal("900"));
        matching.setSpecifications(java.util.Map.of("Brand", "Acme", "Storage", "512 GB", "Processor", "Intel Core i5"));
        var similar = stockedProduct(5);
        similar.setCategory(category);
        similar.setColor("Blue");
        similar.setPrice(new BigDecimal("910"));
        similar.setSpecifications(matching.getSpecifications());
        var different = stockedProduct(5);
        different.setCategory(category);
        different.setColor("Silver");
        different.setPrice(new BigDecimal("900"));
        different.setRating(new BigDecimal("4.8"));
        different.setSpecifications(java.util.Map.of("Brand", "Other", "Storage", "256 GB"));
        var unavailable = stockedProduct(0);
        unavailable.setCategory(category);
        unavailable.setColor(matching.getColor());
        unavailable.setSpecifications(matching.getSpecifications());
        unavailable.setPrice(matching.getPrice());
        var outside = stockedProduct(3);
        outside.setCategory(category);
        outside.setPrice(new BigDecimal("650"));
        outside.setSpecifications(matching.getSpecifications());
        entityManager.flush();

        recommendations.recordSearch(shopper.getId(), category, "", new BigDecimal("1000"), new BigDecimal("800"),
            java.util.Map.of("brand", List.of("Acme"), "storage", List.of("512 GB"), "color", List.of("Blue")));
        var filteredResult = recommendations.recommend(shopper.getEmail());
        var filtered = filteredResult.products();
        assertEquals(List.of(matching.getId(), similar.getId(), different.getId()),
            filtered.stream().map(Product::getId).toList());
        var group = filteredResult.groups().getFirst();
        assertEquals(category, group.category());
        assertEquals(filtered.stream().map(Product::getId).toList(), group.items().stream().map(item -> item.product().id()).toList());
        assertEquals("Matches your price range and preferred storage.", group.items().getFirst().reason());
        assertEquals("Fits your price range.", group.items().getLast().reason());

        var secondShopper = customer();
        different.setRating(null);
        recommendations.recordSearch(secondShopper.getId(), category, "", new BigDecimal("1000"), new BigDecimal("800"), null);
        assertEquals(matching.getId(), recommendations.recommend(secondShopper.getEmail()).products().getFirst().getId());
        recommendations.setDismissed(secondShopper.getId(), matching.getId(), true);
        assertEquals(List.of(different.getId(), similar.getId()),
            recommendations.recommend(secondShopper.getEmail()).products().stream().map(Product::getId).toList());
    }

    private User customer() {
        var user = new User();
        user.setEmail(UUID.randomUUID() + "@gmail.com");
        user.setFullName("Checkout Test");
        user.setPasswordHash("unused-in-order-service-test");
        return users.save(user);
    }

    private Product stockedProduct(int quantity) {
        var product = new Product();
        product.setName("Checkout test product");
        product.setCategory("Test");
        product.setPrice(new BigDecimal("12.50"));
        products.save(product);
        inventory.save(new Inventory(product, quantity, 0));
        return product;
    }

    private PlaceOrderRequest request(Long productId, int quantity) {
        return request(productId, quantity, null);
    }

    private PlaceOrderRequest request(Long productId, int quantity, PlaceOrderRequest.PaymentMethod method) {
        return new PlaceOrderRequest(UUID.randomUUID(), "Checkout Test", "Test address", "Test city",
            "110001", List.of(new PlaceOrderRequest.Item(productId, quantity)), null, null, false, method);
    }
}
