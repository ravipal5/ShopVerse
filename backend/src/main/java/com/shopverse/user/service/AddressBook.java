package com.shopverse.user.service;

import com.shopverse.user.controller.AccountController.AddressInput;
import com.shopverse.user.dto.SavedAddress;
import com.shopverse.user.entity.Address;
import com.shopverse.user.entity.User;
import com.shopverse.user.repository.AddressRepository;
import java.util.List;
import java.util.stream.Stream;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

@Service
public class AddressBook {
    private final AddressRepository addresses;

    public AddressBook(AddressRepository addresses) {
        this.addresses = addresses;
    }

    public SavedAddress add(User user, AddressInput request) {
        var address = new Address();
        address.setUser(user);
        address.setDefaultAddress(addresses
                .findAllByUser_IdOrderByDefaultAddressDescCreatedAtDesc(user.getId())
                .isEmpty());
        apply(address, request);
        return SavedAddress.from(addresses.save(address));
    }

    public SavedAddress edit(User user, Long id, AddressInput request) {
        var address = find(user, id);
        apply(address, request);
        return SavedAddress.from(address);
    }

    public List<SavedAddress> makeDefault(User user, Long id) {
        var selected = find(user, id);
        var saved = addresses.findAllByUser_IdOrderByDefaultAddressDescCreatedAtDesc(user.getId());
        saved.forEach(address -> address.setDefaultAddress(address.getId().equals(selected.getId())));
        return Stream.concat(
                        Stream.of(selected),
                        saved.stream().filter(address -> !address.getId().equals(id)))
                .map(SavedAddress::from)
                .toList();
    }

    public void remove(User user, Long id) {
        var selected = find(user, id);
        if (selected.isDefaultAddress()) {
            addresses.findAllByUser_IdOrderByDefaultAddressDescCreatedAtDesc(user.getId()).stream()
                    .filter(address -> !address.getId().equals(id))
                    .findFirst()
                    .ifPresent(address -> address.setDefaultAddress(true));
        }
        addresses.delete(selected);
    }

    private Address find(User user, Long id) {
        return addresses
                .findByIdAndUser_Id(id, user.getId())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Address not found."));
    }

    private void apply(Address address, AddressInput request) {
        address.setRecipientName(request.name().strip());
        address.setPhoneNumber(request.phone().strip());
        address.setAddressLine1(request.address().strip());
        address.setAddressLine2(null);
        address.setCity(request.city().strip());
        address.setState(request.state().strip());
        address.setPostalCode(request.pincode());
        address.setCountry("India");
    }
}
