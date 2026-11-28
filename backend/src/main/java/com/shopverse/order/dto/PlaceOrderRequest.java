package com.shopverse.order.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.*;

import java.util.List;
import java.util.UUID;

public record PlaceOrderRequest(
    @NotNull UUID requestId,
    @NotBlank @Size(max = 120) String fullName,
    @NotBlank @Size(max = 300) String address,
    @NotBlank @Size(max = 100) String city,
    @NotBlank @Pattern(regexp = "[0-9]{6}") String pincode,
    @NotEmpty @Size(max = 100) List<@NotNull @Valid Item> items,
    @Pattern(regexp = "\\+?[0-9]{10,15}") String phone,
    @Size(max = 100) String state,
    boolean saveAddress,
    PaymentMethod paymentMethod
) {
    public static final int MAX_ITEM_QUANTITY = 5;
    public enum PaymentMethod {
        CASH_ON_DELIVERY, ONLINE_SIMULATION, RAZORPAY_TEST, CARD_SIMULATION, UPI_SIMULATION, QR_SIMULATION;

        public boolean isSimulation() {
            return switch (this) {
                case ONLINE_SIMULATION, CARD_SIMULATION, UPI_SIMULATION, QR_SIMULATION -> true;
                default -> false;
            };
        }
    }

    public PlaceOrderRequest(UUID requestId, String fullName, String address, String city,
            String pincode, List<Item> items) {
        this(requestId, fullName, address, city, pincode, items, null, null, false, null);
    }

    public record Item(@NotNull @Positive Long productId, @NotNull @Min(1) @Max(MAX_ITEM_QUANTITY) Integer quantity,
                       @Size(max = MAX_ITEM_QUANTITY) List<@NotNull UUID> cartUnitIds) {
        public Item(Long productId, Integer quantity) {
            this(productId, quantity, null);
        }
    }
}
