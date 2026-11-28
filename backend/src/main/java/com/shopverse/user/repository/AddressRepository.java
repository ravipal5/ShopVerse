
package com.shopverse.user.repository;

import com.shopverse.user.entity.Address;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface AddressRepository
        extends JpaRepository<Address, Long> {

    List<Address> findAllByUser_IdOrderByDefaultAddressDescCreatedAtDesc(
            Long userId
    );

    Optional<Address> findByIdAndUser_Id(
            Long addressId,
            Long userId
    );
    boolean existsByUser_IdAndAddressLabelIgnoreCase(
        Long userId,
        String addressLabel
);
}
