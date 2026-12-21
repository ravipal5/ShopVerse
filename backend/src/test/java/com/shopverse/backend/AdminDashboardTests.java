package com.shopverse.backend;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import com.shopverse.inventory.entity.Inventory;
import com.shopverse.inventory.repository.InventoryRepository;
import com.shopverse.order.dto.PlaceOrderRequest;
import com.shopverse.order.service.OrderService;
import com.shopverse.product.entity.Product;
import com.shopverse.product.repository.ProductRepository;
import com.shopverse.user.entity.User;
import com.shopverse.user.repository.UserRepository;
import jakarta.servlet.Filter;
import jakarta.servlet.http.Cookie;
import java.math.BigDecimal;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.context.WebApplicationContext;

@SpringBootTest
@Transactional
class AdminDashboardTests {
    private static final String PASSWORD = "admin-local-integration-fixture";

    @Autowired
    private WebApplicationContext web;

    @Autowired
    private Filter springSecurityFilterChain;

    @Autowired
    private UserRepository users;

    @Autowired
    private ProductRepository products;

    @Autowired
    private InventoryRepository inventory;

    @Autowired
    private OrderService orders;

    @Autowired
    private PasswordEncoder passwords;

    @Autowired
    private org.springframework.jdbc.core.JdbcTemplate jdbc;

    private MockMvc mvc;

    @BeforeEach
    void setUp() {
        mvc = MockMvcBuilders.webAppContextSetup(web)
                .addFilters(springSecurityFilterChain)
                .build();
    }

    @Test
    void tracksOnlyOneActionPerHomepageExposureAndSeparatesPlacements() throws Exception {
        var product = new Product();
        product.setName("Homepage measurement fixture");
        product.setCategory("Test");
        product.setPrice(new BigDecimal("25.00"));
        products.saveAndFlush(product);
        var admin = signIn(createUser(true).getEmail());
        var csrf = mvc.perform(get("/api/auth/csrf")).andReturn().getResponse();
        String token = JsonPath.read(csrf.getContentAsString(), "$.token");
        var cookie = csrf.getCookie("XSRF-TOKEN");
        var topId = UUID.randomUUID();
        var alternativeId = UUID.randomUUID();
        String payload = """
            {"exposureId":"%s","productId":%d,"placement":"%s","slot":%d,"action":"%s"}
            """;
        var topClick = payload.formatted(topId, product.getId(), "TOP_PICKS", 1, "CLICK");
        mvc.perform(post("/api/recommendations/homepage-activity")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(topClick))
                .andExpect(status().isForbidden());
        mvc.perform(get("/api/admin/homepage-metrics")).andExpect(status().isForbidden());
        for (String event : List.of(
                topClick,
                topClick,
                payload.formatted(topId, product.getId(), "ALTERNATIVES", 2, "SAVE"),
                payload.formatted(alternativeId, product.getId(), "ALTERNATIVES", 2, "IMPRESSION"),
                payload.formatted(alternativeId, product.getId(), "ALTERNATIVES", 2, "SAVE"),
                payload.formatted(alternativeId, product.getId(), "ALTERNATIVES", 2, "CART"))) {
            mvc.perform(post("/api/recommendations/homepage-activity")
                            .cookie(cookie)
                            .header("X-XSRF-TOKEN", token)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(event))
                    .andExpect(status().isNoContent());
        }
        assertEquals(1, jdbc.queryForObject("""
            select count(*) from homepage_exposures
            where id = ? and placement = 'TOP_PICKS' and clicked_at is not null and saved_at is null
            """, Integer.class, topId));
        assertEquals(1, jdbc.queryForObject("""
            select count(*) from homepage_exposures
            where id = ? and placement = 'ALTERNATIVES' and slot = 2 and saved_at is not null and carted_at is not null
            """, Integer.class, alternativeId));
        mvc.perform(get("/api/admin/homepage-metrics").session(admin.session()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.rows[0].placement").value("TOP_PICKS"))
                .andExpect(jsonPath("$.rows[1].placement").value("ALTERNATIVES"));
    }

    @Test
    void administratorCanManageCustomersAndFulfilOrdersWhileCustomersCannot() throws Exception {
        var customer = createUser(false);
        var regular = signIn(customer.getEmail());
        var admin = signIn(createUser(true).getEmail());
        var product = new Product();
        product.setName("Admin order fixture");
        product.setCategory("Test");
        product.setPrice(new BigDecimal("25.00"));
        products.save(product);
        inventory.save(new Inventory(product, 3, 0));
        var order = orders.place(customer.getEmail(), orderRequest(product.getId()));

        mvc.perform(get("/api/admin/dashboard")).andExpect(status().isForbidden());
        mvc.perform(get("/api/admin/dashboard").session(regular.session())).andExpect(status().isForbidden());
        mvc.perform(put("/api/admin/orders/{id}/fulfilment", order.id())
                        .session(regular.session())
                        .cookie(regular.cookie())
                        .header("X-XSRF-TOKEN", regular.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                    {"status":"SHIPPED"}
                    """))
                .andExpect(status().isForbidden());
        mvc.perform(get("/api/auth/me").session(admin.session()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.admin").value(true));
        mvc.perform(get("/api/admin/dashboard").session(admin.session()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.customers[?(@.id == " + customer.getId() + ")]")
                        .isNotEmpty())
                .andExpect(jsonPath("$.customers[0].passwordHash").doesNotExist())
                .andExpect(jsonPath("$.registrations.length()").value(7))
                .andExpect(jsonPath("$.onlineIds[?(@ == " + customer.getId() + ")]")
                        .isNotEmpty());

        var changedEmail = UUID.randomUUID() + "@outlook.com";
        mvc.perform(put("/api/admin/customers/{id}", customer.getId())
                        .session(admin.session())
                        .cookie(admin.cookie())
                        .header("X-XSRF-TOKEN", admin.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                    {"name":"Updated customer","email":"%s","orderNotifications":true,"recommendationNotifications":false}
                    """.formatted(changedEmail)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.name").value("Updated customer"));
        mvc.perform(get("/api/auth/me").session(regular.session()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.authenticated").value(false));
        regular = signIn(changedEmail);

        updateOrder(admin, order.id(), "SHIPPED", "Pune sorting centre");
        mvc.perform(get("/api/orders/{id}", order.id()).session(regular.session()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("SHIPPED"))
                .andExpect(jsonPath("$.shipmentLocation").value("Pune sorting centre"));
        updateOrder(admin, order.id(), "DELIVERED", "Pune");

        mvc.perform(delete("/api/admin/customers/{id}", customer.getId())
                        .session(admin.session())
                        .cookie(admin.cookie())
                        .header("X-XSRF-TOKEN", admin.token()))
                .andExpect(status().isNoContent());
        mvc.perform(get("/api/admin/dashboard").session(admin.session()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.customers[?(@.id == " + customer.getId() + ")]")
                        .isEmpty())
                .andExpect(jsonPath("$.orders[?(@.id == " + order.id() + ")]").isNotEmpty());
        mvc.perform(get("/api/auth/me").session(regular.session()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.authenticated").value(false));
    }

    @Test
    void adminCanEditOwnCredentialsWithoutLosingCurrentSession() throws Exception {
        var account = createUser(true);
        var admin = signIn(account.getEmail());
        String newEmail = UUID.randomUUID() + "@gmail.com";
        mvc.perform(put("/api/admin/customers/{id}", account.getId())
                        .session(admin.session())
                        .cookie(admin.cookie())
                        .header("X-XSRF-TOKEN", admin.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                    {"name":"Updated administrator","email":"%s","mobile":"9000000072","password":"changed-admin-password"}
                    """.formatted(newEmail)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.mobileVerified").value(false))
                .andExpect(jsonPath("$.email").value(newEmail));
        mvc.perform(get("/api/auth/me").session(admin.session()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.authenticated").value(true))
                .andExpect(jsonPath("$.admin").value(true))
                .andExpect(jsonPath("$.email").value(newEmail))
                .andExpect(jsonPath("$.mobileVerified").value(false));
        mvc.perform(get("/api/admin/dashboard").session(admin.session())).andExpect(status().isOk());
    }

    @Test
    void administratorCanPromoteSuspendAndReactivateAccounts() throws Exception {
        var customer = createUser(false);
        var regular = signIn(customer.getEmail());
        var admin = signIn(createUser(true).getEmail());
        String payload = """
            {"name":"Updated customer","email":"%s","mobile":"9000000071","administrator":true,"suspended":%s,
             "orderNotifications":true,"recommendationNotifications":true}
            """;
        mvc.perform(put("/api/admin/customers/{id}", customer.getId())
                        .session(admin.session())
                        .cookie(admin.cookie())
                        .header("X-XSRF-TOKEN", admin.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(payload.formatted(customer.getEmail(), false)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.administrator").value(true))
                .andExpect(jsonPath("$.mobile").value("+919000000071"));
        mvc.perform(get("/api/auth/me").session(regular.session()))
                .andExpect(jsonPath("$.authenticated").value(false));
        var promoted = signIn(customer.getEmail());
        mvc.perform(get("/api/admin/dashboard").session(promoted.session())).andExpect(status().isOk());
        mvc.perform(put("/api/admin/customers/{id}", customer.getId())
                        .session(admin.session())
                        .cookie(admin.cookie())
                        .header("X-XSRF-TOKEN", admin.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(payload.formatted(customer.getEmail(), true)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.suspended").value(true));
        mvc.perform(get("/api/auth/me").session(promoted.session()))
                .andExpect(jsonPath("$.authenticated").value(false));
        mvc.perform(post("/api/auth/login")
                        .cookie(admin.cookie())
                        .header("X-XSRF-TOKEN", admin.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                    {"email":"%s","password":"%s"}
                    """.formatted(customer.getEmail(), PASSWORD)))
                .andExpect(status().isForbidden());
        mvc.perform(put("/api/admin/customers/{id}", customer.getId())
                        .session(admin.session())
                        .cookie(admin.cookie())
                        .header("X-XSRF-TOKEN", admin.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(payload.formatted(customer.getEmail(), false)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.suspended").value(false));
        signIn(customer.getEmail());
        String addressPayload = """
            {"name":"Address recipient","phone":"9876543210","address":"Test street","city":"Mumbai","state":"Maharashtra","pincode":"400001"}
            """;
        var createdAddress = mvc.perform(post("/api/admin/customers/{id}/addresses", customer.getId())
                        .session(admin.session())
                        .cookie(admin.cookie())
                        .header("X-XSRF-TOKEN", admin.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(addressPayload))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.defaultAddress").value(true))
                .andReturn();
        Integer addressId = JsonPath.read(createdAddress.getResponse().getContentAsString(), "$.id");
        mvc.perform(put("/api/admin/customers/{id}/addresses/{addressId}", customer.getId(), addressId)
                        .session(admin.session())
                        .cookie(admin.cookie())
                        .header("X-XSRF-TOKEN", admin.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(addressPayload.replace("Test street", "Updated street")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.address").value("Updated street"));
        mvc.perform(delete("/api/admin/customers/{id}/addresses/{addressId}", customer.getId(), addressId)
                        .session(admin.session())
                        .cookie(admin.cookie())
                        .header("X-XSRF-TOKEN", admin.token()))
                .andExpect(status().isNoContent());
        mvc.perform(delete("/api/admin/customers/{id}", customer.getId())
                        .session(admin.session())
                        .cookie(admin.cookie())
                        .header("X-XSRF-TOKEN", admin.token()))
                .andExpect(status().isNoContent());
    }

    @Test
    void adminCanCreateCustomersAndProductsWithInventory() throws Exception {
        var admin = signIn(createUser(true).getEmail());
        var regular = signIn(createUser(false).getEmail());
        String email = UUID.randomUUID() + "@gmail.com";
        String newCustomer = """
            {"fullName":"New customer","email":"%s","password":"%s"}
            """.formatted(email, PASSWORD);
        String newProduct = """
            {"name":"New item","category":"Test","price":149.99,"availableQuantity":7,"galleryImages":[]}
            """;
        for (String path : List.of("/api/admin/customers", "/api/admin/products")) {
            mvc.perform(post(path)
                            .session(regular.session())
                            .cookie(regular.cookie())
                            .header("X-XSRF-TOKEN", regular.token())
                            .contentType(MediaType.APPLICATION_JSON))
                    .andExpect(status().isForbidden());
        }
        mvc.perform(post("/api/admin/customers")
                        .session(admin.session())
                        .cookie(admin.cookie())
                        .header("X-XSRF-TOKEN", admin.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(newCustomer))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.administrator").value(false))
                .andExpect(jsonPath("$.password").doesNotExist());
        signIn(email);
        var created = mvc.perform(post("/api/admin/products")
                        .session(admin.session())
                        .cookie(admin.cookie())
                        .header("X-XSRF-TOKEN", admin.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(newProduct))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.availableQuantity").value(7))
                .andReturn();
        Number id = JsonPath.read(created.getResponse().getContentAsString(), "$.id");
        assertEquals(7, inventory.findByProduct_Id(id.longValue()).orElseThrow().getAvailableQuantity());
        String edited = """
            {"name":"Updated item","category":"Test","price":199,"originalPrice":249,
             "availableQuantity":4,"description":"Updated details","image":"https://example.com/photo.jpg",
             "galleryImages":["https://example.com/side.jpg"]}
            """;
        mvc.perform(put("/api/admin/products/{id}", id)
                        .session(regular.session())
                        .cookie(regular.cookie())
                        .header("X-XSRF-TOKEN", regular.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(edited))
                .andExpect(status().isForbidden());
        mvc.perform(put("/api/admin/products/{id}", id)
                        .session(admin.session())
                        .cookie(admin.cookie())
                        .header("X-XSRF-TOKEN", admin.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(edited))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.name").value("Updated item"))
                .andExpect(jsonPath("$.availableQuantity").value(4));
        assertEquals(4, inventory.findByProduct_Id(id.longValue()).orElseThrow().getAvailableQuantity());
        mvc.perform(get("/api/products/{id}", id))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.description").value("Updated details"))
                .andExpect(jsonPath("$.originalPrice").value(249))
                .andExpect(jsonPath("$.image").value("https://example.com/photo.jpg"))
                .andExpect(jsonPath("$.galleryImages[0]").value("https://example.com/side.jpg"));
    }

    @Test
    void adminCancellationRestoresStockOnlyOnce() throws Exception {
        var customer = createUser(false);
        var admin = signIn(createUser(true).getEmail());
        var product = new Product();
        product.setName("Admin cancellation fixture");
        product.setCategory("Test");
        product.setPrice(new BigDecimal("25.00"));
        products.save(product);
        inventory.save(new Inventory(product, 3, 0));
        var order = orders.place(customer.getEmail(), orderRequest(product.getId()));
        updateOrder(admin, order.id(), "CANCELLED", "");
        updateOrder(admin, order.id(), "CANCELLED", "");
        assertEquals(
                3, inventory.findByProduct_Id(product.getId()).orElseThrow().getAvailableQuantity());
    }

    private PlaceOrderRequest orderRequest(Long productId) {
        return new PlaceOrderRequest(
                UUID.randomUUID(),
                "Test Customer",
                "Example Road",
                "Pune",
                "411001",
                List.of(new PlaceOrderRequest.Item(productId, 1)));
    }

    private void updateOrder(Session admin, Long id, String status, String location) throws Exception {
        mvc.perform(put("/api/admin/orders/{id}/fulfilment", id)
                        .session(admin.session())
                        .cookie(admin.cookie())
                        .header("X-XSRF-TOKEN", admin.token())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                    {"status":"%s","shipmentLocation":"%s"}
                    """.formatted(status, location)))
                .andExpect(status().isNoContent());
    }

    private User createUser(boolean administrator) {
        var user = new User();
        user.setFullName(administrator ? "Test administrator" : "Test customer");
        user.setEmail(UUID.randomUUID() + "@gmail.com");
        user.setPasswordHash(passwords.encode(PASSWORD));
        if (administrator) user.grantAdministratorAccess();
        return users.save(user);
    }

    private Session signIn(String email) throws Exception {
        var csrf = mvc.perform(get("/api/auth/csrf")).andReturn().getResponse();
        var cookie = csrf.getCookie("XSRF-TOKEN");
        String token = JsonPath.read(csrf.getContentAsString(), "$.token");
        var login = mvc.perform(post("/api/auth/login")
                        .cookie(cookie)
                        .header("X-XSRF-TOKEN", token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                    {"email":"%s","password":"%s"}
                    """.formatted(email, PASSWORD)))
                .andExpect(status().isOk())
                .andReturn();
        return new Session((MockHttpSession) login.getRequest().getSession(false), cookie, token);
    }

    private record Session(MockHttpSession session, Cookie cookie, String token) {}
}
