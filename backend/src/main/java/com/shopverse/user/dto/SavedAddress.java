package com.shopverse.user.dto;

import com.shopverse.user.entity.Address;
import java.util.Objects;

public record SavedAddress(Long id, String name, String phone, String address, String city,
        String state, String pincode, boolean defaultAddress) {
    public static SavedAddress from(Address address) {
        String street = address.getAddressLine1();
        if (address.getAddressLine2() != null && !address.getAddressLine2().isBlank()) {
            street += ", " + address.getAddressLine2();
        }
        return new SavedAddress(address.getId(), address.getRecipientName(), address.getPhoneNumber(), street,
            address.getCity(), address.getState(), address.getPostalCode(), address.isDefaultAddress());
    }

    public boolean sameDelivery(SavedAddress other) {
        return Objects.equals(name, other.name) && Objects.equals(phone, other.phone)
            && Objects.equals(address, other.address) && Objects.equals(city, other.city)
            && Objects.equals(state, other.state) && Objects.equals(pincode, other.pincode);
    }
}
