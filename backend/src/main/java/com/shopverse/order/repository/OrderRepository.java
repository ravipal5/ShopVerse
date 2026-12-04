package com.shopverse.order.repository;

import com.shopverse.order.entity.Order;
import com.shopverse.order.entity.OrderStatus;
import com.shopverse.order.dto.PlaceOrderRequest.PaymentMethod;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.Query;
import jakarta.persistence.LockModeType;

import java.util.List;
import java.util.Optional;
import java.time.LocalDateTime;

public interface OrderRepository extends JpaRepository<Order, Long> {
    Optional<Order> findByUser_IdAndRequestId(Long userId, String requestId);

    Optional<Order> findByIdAndUser_EmailIgnoreCase(Long id, String email);
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    Optional<Order> findForUpdateByIdAndUser_EmailIgnoreCase(Long id, String email);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    Optional<Order> findForUpdateByPaymentLinkId(String paymentLinkId);
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    Optional<Order> findForUpdateById(Long id);

    boolean existsByUser_IdAndStatus(Long userId, OrderStatus status);

    @EntityGraph(attributePaths = {"user", "items"})
    List<Order> findAllByOrderByCreatedAtDescIdDesc();

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    List<Order> findTop50ByPaymentMethodAndStatusAndCreatedAtBeforeOrderByIdAsc(
        PaymentMethod method, OrderStatus status, LocalDateTime deadline);

    List<Order> findByUser_EmailIgnoreCaseOrderByCreatedAtDescIdDesc(String email);

    @Query("""
        select item.order.id as orderId, item.id as id, product.id as productId, item.productName as name,
               product.image as image, item.quantity as quantity
        from OrderItem item left join item.product product
        where upper(item.order.user.email) = upper(:email)
        order by item.id
        """)
    List<HistoryProduct> findHistoryProducts(String email);

    interface HistoryProduct {
        Long getOrderId();
        Long getId();
        Long getProductId();
        String getName();
        String getImage();
        int getQuantity();
    }

    @Query("""
        select count(item) > 0 from OrderItem item
        where item.order.user.id = :userId and item.product.id = :productId
          and item.order.status not in :excludedStatuses
        """)
    boolean hasPurchasedProduct(Long userId, Long productId, List<OrderStatus> excludedStatuses);

    @Query("""
        select item.product.id as productId, item.product.category as category,
               sum(item.quantity) as quantity, item.order.createdAt as occurredAt
        from OrderItem item
        where item.order.user.email = :email and item.order.status not in :excludedStatuses
        group by item.product.id, item.product.category, item.order.createdAt
        """)
    List<OrderedProduct> findOrderedProducts(String email, List<OrderStatus> excludedStatuses);

    interface OrderedProduct {
        Long getProductId();
        String getCategory();
        Long getQuantity();
        LocalDateTime getOccurredAt();
    }
}
