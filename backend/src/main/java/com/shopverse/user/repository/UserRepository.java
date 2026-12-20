package com.shopverse.user.repository;

import com.shopverse.user.entity.User;
import jakarta.persistence.LockModeType;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;

public interface UserRepository extends JpaRepository<User, Long> {

    Optional<User> findByEmailIgnoreCase(String email);

    Optional<User> findByMobile(String mobile);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    Optional<User> findForUpdateByEmailIgnoreCase(String email);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    Optional<User> findForUpdateByMobile(String mobile);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    Optional<User> findForUpdateById(Long id);

    boolean existsByEmailIgnoreCase(String email);

    boolean existsByMobile(String mobile);

    boolean existsByIdAndEmailAndCredentialStamp(Long id, String email, String credentialStamp);

    @Query("select u from User u where coalesce(u.accountDeleted, false) = false order by u.createdAt desc, u.id desc")
    List<User> findActiveAccounts();

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query(
            "select u from User u where u.administrator = true and coalesce(u.accountDeleted, false) = false and coalesce(u.suspended, false) = false order by u.id")
    List<User> lockActiveAdministrators();
}
