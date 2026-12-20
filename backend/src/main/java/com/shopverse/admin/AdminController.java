package com.shopverse.admin;

import com.shopverse.inventory.entity.Inventory;
import com.shopverse.inventory.repository.InventoryRepository;
import com.shopverse.order.entity.Order;
import com.shopverse.order.entity.OrderStatus;
import com.shopverse.order.repository.OrderRepository;
import com.shopverse.order.service.OrderService;
import com.shopverse.product.entity.Product;
import com.shopverse.product.repository.ProductRepository;
import com.shopverse.user.controller.AccountController.AddressInput;
import com.shopverse.user.controller.AuthController;
import com.shopverse.user.dto.ContactRules;
import com.shopverse.user.dto.RegisterRequest;
import com.shopverse.user.dto.SavedAddress;
import com.shopverse.user.entity.User;
import com.shopverse.user.repository.AddressRepository;
import com.shopverse.user.repository.UserRepository;
import com.shopverse.user.service.AccountPresence;
import com.shopverse.user.service.AccountPrincipal;
import com.shopverse.user.service.AddressBook;
import com.shopverse.user.service.UserService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.PositiveOrZero;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.security.Principal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import java.util.stream.IntStream;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/admin")
public class AdminController {
    private final UserRepository users;
    private final AddressRepository addresses;
    private final ProductRepository products;
    private final OrderRepository orders;
    private final OrderService fulfilment;
    private final AccountPresence presence;
    private final JdbcTemplate jdbc;
    private final PasswordEncoder passwords;
    private final UserService registration;
    private final InventoryRepository inventory;
    private final AddressBook addressBook;

    public AdminController(
            UserRepository users,
            AddressRepository addresses,
            ProductRepository products,
            OrderRepository orders,
            OrderService fulfilment,
            AccountPresence presence,
            JdbcTemplate jdbc,
            PasswordEncoder passwords,
            UserService registration,
            InventoryRepository inventory,
            AddressBook addressBook) {
        this.users = users;
        this.addresses = addresses;
        this.products = products;
        this.orders = orders;
        this.fulfilment = fulfilment;
        this.presence = presence;
        this.jdbc = jdbc;
        this.passwords = passwords;
        this.registration = registration;
        this.inventory = inventory;
        this.addressBook = addressBook;
    }

    @GetMapping("/dashboard")
    @Transactional(readOnly = true)
    public Dashboard dashboard() {
        var accounts = users.findActiveAccounts();
        var active = presence.activeAccounts();
        var catalog = products.findAll().stream()
                .map(product -> new CatalogProduct(
                        product.getId(),
                        product.getName(),
                        product.getCategory(),
                        product.getPrice(),
                        product.getAvailableQuantity()))
                .toList();
        var orderRows = orders.findAllByOrderByCreatedAtDescIdDesc().stream()
                .map(this::orderRow)
                .toList();
        var countsByDate = accounts.stream()
                .filter(user -> !user.isAdministrator())
                .collect(Collectors.groupingBy(user -> user.getCreatedAt().toLocalDate(), Collectors.counting()));
        LocalDate today = LocalDate.now();
        var registrations = IntStream.rangeClosed(0, 6)
                .mapToObj(day -> today.minusDays(6L - day))
                .map(day -> new Point(day.toString(), countsByDate.getOrDefault(day, 0L)))
                .toList();
        var categories = catalog.stream()
                .collect(Collectors.groupingBy(CatalogProduct::category, Collectors.counting()))
                .entrySet()
                .stream()
                .sorted(Comparator.<java.util.Map.Entry<String, Long>>comparingLong(java.util.Map.Entry::getValue)
                        .reversed()
                        .thenComparing(java.util.Map.Entry::getKey))
                .map(entry -> new Point(entry.getKey(), entry.getValue()))
                .toList();
        return new Dashboard(
                accounts.stream().map(this::customer).toList(), catalog, orderRows, registrations, categories, active);
    }

    @GetMapping("/presence")
    public Set<Long> online() {
        return presence.activeAccounts();
    }

    @PostMapping("/customers")
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional
    public Customer addCustomer(@Valid @RequestBody RegisterRequest request) {
        if (request.getPassword().getBytes(java.nio.charset.StandardCharsets.UTF_8).length > 72) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Password must be at most 72 UTF-8 bytes.");
        }
        try {
            var user = registration.registerUser(request);
            users.flush();
            return customer(user);
        } catch (IllegalArgumentException | DataIntegrityViolationException exception) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "An account with this email already exists.");
        }
    }

    @PostMapping("/products")
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional
    public CatalogProduct addProduct(@Valid @RequestBody ProductInput input) {
        var product = new Product();
        applyProduct(product, input);
        products.save(product);
        inventory.save(new Inventory(product, input.availableQuantity(), 0));
        return productRow(product, input.availableQuantity());
    }

    @PutMapping("/products/{id}")
    @Transactional
    public CatalogProduct updateProduct(@PathVariable Long id, @Valid @RequestBody ProductInput input) {
        var product = products.findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Product not found."));
        applyProduct(product, input);
        var stock = inventory.findByProduct_Id(id).orElseGet(() -> new Inventory(product, 0, 0));
        stock.setAvailableQuantity(input.availableQuantity());
        inventory.save(stock);
        return productRow(product, input.availableQuantity());
    }

    private void applyProduct(Product product, ProductInput input) {
        product.setName(input.name().strip());
        product.setCategory(input.category().strip());
        product.setPrice(input.price());
        product.setOriginalPrice(input.originalPrice());
        product.setColor(input.color());
        product.setDescription(input.description());
        var gallery =
                input.galleryImages().stream().map(this::photoUrl).distinct().toList();
        String requestedPhoto = photoUrl(input.image());
        String primary = requestedPhoto == null && !gallery.isEmpty() ? gallery.getFirst() : requestedPhoto;
        product.setImage(primary);
        product.setGalleryImages(
                gallery.stream().filter(photo -> !photo.equals(primary)).toList());
    }

    private CatalogProduct productRow(Product product, int availableQuantity) {
        return new CatalogProduct(
                product.getId(), product.getName(), product.getCategory(), product.getPrice(), availableQuantity);
    }

    private String photoUrl(String value) {
        if (value == null || value.isBlank()) return null;
        try {
            var uri = java.net.URI.create(value.strip());
            if (uri.getHost() != null
                    && uri.getUserInfo() == null
                    && ("https".equalsIgnoreCase(uri.getScheme()) || "http".equalsIgnoreCase(uri.getScheme()))) {
                return uri.toString();
            }
        } catch (IllegalArgumentException ignored) {
            // Return a form error for malformed input.
        }
        throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Enter valid HTTP or HTTPS product photo URLs.");
    }

    @GetMapping("/customers/{id}")
    @Transactional(readOnly = true)
    public CustomerDetails customerDetails(@PathVariable Long id) {
        var user = users.findById(id)
                .filter(account -> !account.isAccountDeleted())
                .orElseThrow(this::missingCustomer);
        return new CustomerDetails(
                customer(user),
                addresses.findAllByUser_IdOrderByDefaultAddressDescCreatedAtDesc(id).stream()
                        .map(SavedAddress::from)
                        .toList());
    }

    @PostMapping("/customers/{id}/addresses")
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional
    public SavedAddress addAddress(@PathVariable Long id, @Valid @RequestBody AddressInput input, Principal principal) {
        return addressBook.add(editableCustomer(id, principal), input);
    }

    @PutMapping("/customers/{id}/addresses/{addressId}")
    @Transactional
    public SavedAddress editAddress(
            @PathVariable Long id,
            @PathVariable Long addressId,
            @Valid @RequestBody AddressInput input,
            Principal principal) {
        return addressBook.edit(editableCustomer(id, principal), addressId, input);
    }

    @PutMapping("/customers/{id}/addresses/{addressId}/default")
    @Transactional
    public List<SavedAddress> defaultAddress(@PathVariable Long id, @PathVariable Long addressId, Principal principal) {
        return addressBook.makeDefault(editableCustomer(id, principal), addressId);
    }

    @DeleteMapping("/customers/{id}/addresses/{addressId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Transactional
    public void removeAddress(@PathVariable Long id, @PathVariable Long addressId, Principal principal) {
        addressBook.remove(editableCustomer(id, principal), addressId);
    }

    @PutMapping("/customers/{id}")
    @Transactional
    public Customer updateCustomer(
            @PathVariable Long id,
            @Valid @RequestBody CustomerUpdate update,
            Principal principal,
            HttpServletRequest request,
            HttpServletResponse response) {
        var user = editableCustomer(id, principal);
        boolean ownAccount = user.getEmail().equalsIgnoreCase(principal.getName());
        if (ownAccount
                && (Boolean.FALSE.equals(update.administrator()) || Boolean.TRUE.equals(update.suspended()))
                && users.lockActiveAdministrators().size() < 2) {
            throw new ResponseStatusException(
                    HttpStatus.CONFLICT,
                    "Keep at least one active administrator before changing your own role or status.");
        }
        String beforeStamp = user.getCredentialStamp();
        String email = update.email().strip().toLowerCase(Locale.ROOT);
        if (!user.getEmail().equalsIgnoreCase(email)) {
            if (!email.matches(ContactRules.EMAIL))
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, ContactRules.EMAIL_MESSAGE);
            if (users.existsByEmailIgnoreCase(email))
                throw new ResponseStatusException(HttpStatus.CONFLICT, "That email is already in use.");
            user.setEmail(email);
            user.rotateCredentialStamp();
        }
        if (update.mobile() != null) {
            String mobile = update.mobile().isBlank() ? null : ContactRules.indianNumber(update.mobile());
            if (!java.util.Objects.equals(user.getMobile(), mobile)) {
                if (mobile != null && users.existsByMobile(mobile)) {
                    throw new ResponseStatusException(HttpStatus.CONFLICT, "That mobile number is already in use.");
                }
                user.setMobile(mobile);
                user.rotateCredentialStamp();
            }
        }
        if (update.password() != null && !update.password().isBlank()) {
            if (update.password().length() < 8
                    || update.password().getBytes(java.nio.charset.StandardCharsets.UTF_8).length > 72) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Password must be 8 to 72 UTF-8 bytes.");
            }
            user.setPasswordHash(passwords.encode(update.password()));
            user.rotateCredentialStamp();
        }
        if (update.administrator() != null) user.setAdministrator(update.administrator());
        if (update.suspended() != null) user.setSuspended(update.suspended());
        if (update.preferredPaymentMethod() != null) user.setPreferredPaymentMethod(update.preferredPaymentMethod());
        user.setFullName(update.name().strip());
        user.setNotificationPreferences(
                update.orderNotifications() == null ? user.isOrderNotifications() : update.orderNotifications(),
                update.recommendationNotifications() == null
                        ? user.isRecommendationNotifications()
                        : update.recommendationNotifications());
        try {
            users.flush();
        } catch (DataIntegrityViolationException exception) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "That email or mobile number is already in use.");
        }
        if (!java.util.Objects.equals(beforeStamp, user.getCredentialStamp())) {
            presence.endAccount(id);
            if (ownAccount && user.isActive()) {
                var updated = new AccountPrincipal(user);
                updated.eraseCredentials();
                AuthController.saveSession(
                        UsernamePasswordAuthenticationToken.authenticated(updated, null, updated.getAuthorities()),
                        request,
                        response);
                presence.mark(request.getSession().getId(), id);
            }
        }
        return customer(user);
    }

    @DeleteMapping("/customers/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Transactional
    public void deleteCustomer(@PathVariable Long id, Principal principal) {
        var user = editableCustomer(id, principal);
        if (user.getEmail().equalsIgnoreCase(principal.getName())) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "You cannot delete your own administrator account.");
        }
        if (orders.existsByUser_IdAndStatus(id, OrderStatus.PENDING_PAYMENT)) {
            throw new ResponseStatusException(
                    HttpStatus.CONFLICT, "Resolve this customer’s pending payments before deleting the account.");
        }
        jdbc.update("delete from account_otps where user_id = ?", id);
        jdbc.update("delete from customer_addresses where user_id = ?", id);
        jdbc.update("delete from cart_units where user_id = ?", id);
        jdbc.update("delete from wishlist_entries where user_id = ?", id);
        jdbc.update("delete from product_interactions where user_id = ?", id);
        jdbc.update("delete from shopping_preferences where user_id = ?", id);
        user.deleteAccount(passwords.encode(UUID.randomUUID().toString()));
        presence.endAccount(id);
    }

    @PutMapping("/orders/{id}/fulfilment")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void updateOrder(@PathVariable Long id, @Valid @RequestBody FulfilmentUpdate update) {
        fulfilment.updateFulfilment(id, update.status(), update.shipmentLocation());
    }

    @ExceptionHandler(ResponseStatusException.class)
    public ResponseEntity<ProblemDetail> businessError(ResponseStatusException error) {
        return ResponseEntity.status(error.getStatusCode()).body(error.getBody());
    }

    private User editableCustomer(Long id, Principal principal) {
        if (users.lockActiveAdministrators().stream()
                .noneMatch(admin -> admin.getEmail().equalsIgnoreCase(principal.getName()))) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Administrator access is required.");
        }
        var user = users.findForUpdateById(id)
                .filter(account -> !account.isAccountDeleted())
                .orElseThrow(this::missingCustomer);
        return user;
    }

    private ResponseStatusException missingCustomer() {
        return new ResponseStatusException(HttpStatus.NOT_FOUND, "Customer not found.");
    }

    private Customer customer(User user) {
        return new Customer(
                user.getId(),
                user.getFullName(),
                user.getEmail(),
                user.getMobile(),
                user.isMobileVerified(),
                user.getCreatedAt(),
                user.isAdministrator(),
                user.isSuspended(),
                user.isOrderNotifications(),
                user.isRecommendationNotifications(),
                user.getPreferredPaymentMethod());
    }

    private OrderRow orderRow(Order order) {
        return new OrderRow(
                order.getId(),
                order.getUser().getId(),
                order.getUser().getFullName(),
                order.getCreatedAt(),
                order.getStatus(),
                order.getTotalAmount(),
                order.getDeliveryCity(),
                order.getDeliveryState(),
                order.getShipmentLocation(),
                order.getItems().stream()
                        .map(item -> new OrderedProduct(item.getProductName(), item.getQuantity()))
                        .toList(),
                fulfilment.fulfilmentChoices(order));
    }

    public record Dashboard(
            List<Customer> customers,
            List<CatalogProduct> products,
            List<OrderRow> orders,
            List<Point> registrations,
            List<Point> categories,
            Set<Long> onlineIds) {}

    public record Customer(
            Long id,
            String name,
            String email,
            String mobile,
            boolean mobileVerified,
            LocalDateTime createdAt,
            boolean administrator,
            boolean suspended,
            boolean orderNotifications,
            boolean recommendationNotifications,
            String preferredPaymentMethod) {}

    public record CustomerDetails(Customer customer, List<SavedAddress> addresses) {}

    public record CustomerUpdate(
            @NotBlank @Size(max = 100) String name,
            @NotBlank @Email @Size(max = 255) String email,
            Boolean orderNotifications,
            Boolean recommendationNotifications,

            @jakarta.validation.constraints.Pattern(regexp = "(?:[0-9]{10})?")
            String mobile,

            @Size(max = 72) String password,
            Boolean administrator,
            Boolean suspended,

            @jakarta.validation.constraints.Pattern(regexp = "CASH_ON_DELIVERY|RAZORPAY_TEST")
            String preferredPaymentMethod) {}

    public record CatalogProduct(Long id, String name, String category, BigDecimal price, int availableQuantity) {}

    public record ProductInput(
            @NotBlank @Size(max = 255) String name,
            @NotBlank @Size(max = 255) String category,

            @NotNull @DecimalMin("0.01") @Digits(integer = 8, fraction = 2)
            BigDecimal price,

            @DecimalMin("0.01") @Digits(integer = 8, fraction = 2)
            BigDecimal originalPrice,

            @NotNull @PositiveOrZero Integer availableQuantity,
            @Size(max = 40) String color,
            @Size(max = 3000) String description,
            @Size(max = 255) String image,
            @NotNull @Size(max = 12) List<@NotBlank @Size(max = 1000) String> galleryImages) {}

    public record OrderRow(
            Long id,
            Long customerId,
            String customerName,
            LocalDateTime createdAt,
            OrderStatus status,
            BigDecimal totalAmount,
            String deliveryCity,
            String deliveryState,
            String shipmentLocation,
            List<OrderedProduct> products,
            List<OrderStatus> statusChoices) {}

    public record OrderedProduct(String name, int quantity) {}

    public record FulfilmentUpdate(
            @NotNull OrderStatus status, @Size(max = 160) String shipmentLocation) {}

    public record Point(String label, long value) {}
}
