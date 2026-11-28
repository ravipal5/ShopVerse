package com.shopverse.user.repository;

import com.shopverse.user.entity.AccountOtp;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import java.util.Optional;

public interface AccountOtpRepository extends JpaRepository<AccountOtp, Long> {
    Optional<AccountOtp> findByUser_IdAndPurpose(Long userId, AccountOtp.Purpose purpose);

    @Query("select otp.user.id from AccountOtp otp where otp.challengeId = :challengeId and otp.purpose = :purpose")
    Optional<Long> findAccountId(String challengeId, AccountOtp.Purpose purpose);
}
