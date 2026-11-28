package com.shopverse.user.config;


import com.shopverse.user.entity.Address;
import com.shopverse.user.entity.User;
import com.shopverse.user.repository.AddressRepository;
import com.shopverse.user.repository.UserRepository;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.CommandLineRunner;
import org.springframework.context.annotation.Profile;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.List;

@Component
@Profile("dev")
@Order(2)
public class DemoAddressSeeder implements CommandLineRunner {

    private static final Logger log =
            LoggerFactory.getLogger(DemoAddressSeeder.class);

    private final UserRepository userRepository;
    private final AddressRepository addressRepository;

    public DemoAddressSeeder(
            UserRepository userRepository,
            AddressRepository addressRepository) {

        this.userRepository = userRepository;
        this.addressRepository = addressRepository;
    }

    @Override
    public void run(String... args) {

        List<Address> addressesToInsert = new ArrayList<>();

        for (CustomerLocation location : customerLocations()) {

            User user = userRepository
                    .findByEmailIgnoreCase(location.email())
                    .orElse(null);

            if (user == null) {
                log.warn("Customer not found: {}", location.email());
                continue;
            }

            if (!addressRepository.existsByUser_IdAndAddressLabelIgnoreCase(
                    user.getId(), "Home")) {

                addressesToInsert.add(createAddress(
                        user,
                        "Home",
                        location.homeAddress(),
                        location.city(),
                        location.state(),
                        location.postalCode(),
                        true
                ));
            }

            if (!addressRepository.existsByUser_IdAndAddressLabelIgnoreCase(
                    user.getId(), "Office")) {

                addressesToInsert.add(createAddress(
                        user,
                        "Office",
                        location.officeAddress(),
                        location.city(),
                        location.state(),
                        location.postalCode(),
                        false
                ));
            }
        }

        if (addressesToInsert.isEmpty()) {
            log.info("Demo addresses already exist. No new addresses inserted.");
            return;
        }

        addressRepository.saveAll(addressesToInsert);

        log.info("Successfully inserted {} demo addresses.",
                addressesToInsert.size());
    }

    private Address createAddress(
            User user,
            String label,
            String addressLine,
            String city,
            String state,
            String postalCode,
            boolean isDefault) {

        Address address = new Address();

        address.setUser(user);
        address.setRecipientName(user.getFullName());
        address.setPhoneNumber("0000000000");
        address.setAddressLabel(label);
        address.setAddressLine1(addressLine);
        address.setAddressLine2("Near Demo Landmark");
        address.setCity(city);
        address.setState(state);
        address.setPostalCode(postalCode);
        address.setCountry("India");
        address.setDefaultAddress(isDefault);

        return address;
    }

    private List<CustomerLocation> customerLocations() {

        return List.of(
            new CustomerLocation(
                "rahul.demo@shopverse.test",
                "Demo House, Sector 62",
                "Demo Business Park, Sector 63",
                "Noida", "Uttar Pradesh", "201309"
            ),
            new CustomerLocation(
                "priya.demo@shopverse.test",
                "Demo Street, Rohini",
                "Demo Office Complex, Pitampura",
                "Delhi", "Delhi", "110085"
            ),
            new CustomerLocation(
                "amit.demo@shopverse.test",
                "Demo Residency, Sector 56",
                "Demo Corporate Centre, Sector 44",
                "Gurugram", "Haryana", "122011"
            ),
            new CustomerLocation(
                "sneha.demo@shopverse.test",
                "Demo Layout, Whitefield",
                "Demo Tech Park, Marathahalli",
                "Bengaluru", "Karnataka", "560066"
            ),
            new CustomerLocation(
                "arjun.demo@shopverse.test",
                "Demo Apartments, Andheri",
                "Demo Business Centre, Powai",
                "Mumbai", "Maharashtra", "400053"
            ),
            new CustomerLocation(
                "neha.demo@shopverse.test",
                "Demo Society, Wakad",
                "Demo IT Park, Hinjawadi",
                "Pune", "Maharashtra", "411057"
            ),
            new CustomerLocation(
                "vikash.demo@shopverse.test",
                "Demo Residency, Kondapur",
                "Demo Technology Park, Madhapur",
                "Hyderabad", "Telangana", "500084"
            ),
            new CustomerLocation(
                "anjali.demo@shopverse.test",
                "Demo Homes, Velachery",
                "Demo Business Park, Guindy",
                "Chennai", "Tamil Nadu", "600042"
            ),
            new CustomerLocation(
                "karan.demo@shopverse.test",
                "Demo Colony, Malviya Nagar",
                "Demo Office Tower, Mansarovar",
                "Jaipur", "Rajasthan", "302017"
            ),
            new CustomerLocation(
                "pooja.demo@shopverse.test",
                "Demo Residency, Gomti Nagar",
                "Demo Business Complex, Hazratganj",
                "Lucknow", "Uttar Pradesh", "226010"
            )
        );
    }

    private record CustomerLocation(
            String email,
            String homeAddress,
            String officeAddress,
            String city,
            String state,
            String postalCode
    ) {
    }
}

