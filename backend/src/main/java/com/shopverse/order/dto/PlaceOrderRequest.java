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
    @NotEmpty @Size(max = 100) List<@NotNull @Valid Item> items
) {
    public record Item(@NotNull @Positive Long productId, @NotNull @Min(1) @Max(99) Integer quantity) {}
}
