package com.shopverse.backend;

import com.shopverse.inventory.entity.Inventory;
import com.shopverse.inventory.repository.InventoryRepository;
import com.shopverse.order.dto.PlaceOrderRequest;
import com.shopverse.order.repository.OrderRepository;
import com.shopverse.order.service.OrderService;
import com.shopverse.product.entity.Product;
import com.shopverse.product.repository.ProductRepository;
import com.shopverse.user.entity.User;
import com.shopverse.user.repository.UserRepository;
import com.jayway.jsonpath.JsonPath;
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
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.context.WebApplicationContext;
import org.springframework.web.server.ResponseStatusException;

import java.math.BigDecimal;
import java.util.List;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@Transactional
class OrderPlacementTests {
    @Autowired private OrderService service;
    @Autowired private OrderRepository orders;
    @Autowired private InventoryRepository inventory;
    @Autowired private ProductRepository products;
    @Autowired private UserRepository users;
    @Autowired private WebApplicationContext webContext;
    @Autowired private Filter springSecurityFilterChain;
    @Autowired private PasswordEncoder passwordEncoder;

    private MockMvc mvc;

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
        String orderBody = """
            {"requestId":"%s","fullName":"Checkout Test","address":"Test address",
             "city":"Test city","pincode":"110001","items":[{"productId":%d,"quantity":2}]}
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
        mvc.perform(post("/api/orders").session(session).cookie(orderCookie)
                .header("X-XSRF-TOKEN", orderToken)
                .contentType(MediaType.APPLICATION_JSON).content(orderBody))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.id").isNumber())
            .andExpect(jsonPath("$.status").value("PLACED"))
            .andExpect(jsonPath("$.totalAmount").value(25));
    }

    @Test
    void retryReturnsOriginalOrderAndOnlyDeductsStockOnce() {
        var user = customer();
        var product = stockedProduct(3);
        var request = request(product.getId(), 2);

        var receipt = service.place(user.getEmail(), request);
        assertEquals(receipt, service.place(user.getEmail(), request));
        assertEquals(new BigDecimal("25.00"), receipt.totalAmount());
        assertEquals(1, inventory.findByProduct_Id(product.getId()).orElseThrow().getAvailableQuantity());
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

    private User customer() {
        var user = new User();
        user.setEmail(UUID.randomUUID() + "@shopverse.test");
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
        return new PlaceOrderRequest(UUID.randomUUID(), "Checkout Test", "Test address", "Test city",
            "110001", List.of(new PlaceOrderRequest.Item(productId, quantity)));
    }
}
