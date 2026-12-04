package com.shopverse.cart;

import com.shopverse.inventory.entity.Inventory;
import com.shopverse.inventory.repository.InventoryRepository;
import com.shopverse.order.dto.PlaceOrderRequest;
import com.shopverse.order.entity.Order;
import com.shopverse.order.entity.OrderStatus;
import com.shopverse.product.dto.ProductView;
import com.shopverse.recommendation.ProductInteraction;
import com.shopverse.recommendation.ProductInteractionRepository;
import com.shopverse.user.repository.UserRepository;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.math.BigDecimal;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Objects;
import java.util.UUID;
import java.util.stream.Collectors;

@Service
public class CartService {
    public static final BigDecimal SINGLE_UNIT_PRICE = new BigDecimal("50000.00");
    private final CartUnitRepository units;
    private final InventoryRepository inventory;
    private final UserRepository users;
    private final ProductInteractionRepository interactions;

    public CartService(CartUnitRepository units, InventoryRepository inventory, UserRepository users,
                       ProductInteractionRepository interactions) {
        this.units = units;
        this.inventory = inventory;
        this.users = users;
        this.interactions = interactions;
    }

    @Transactional(readOnly = true)
    public CartView view(Long userId) {
        return viewOf(userId, units.findByUser_IdAndRemovedFalseOrderByCreatedAtAscIdAsc(userId));
    }

    @Transactional
    public CartView change(Long userId, List<Addition> adds, List<UUID> removes) {
        var user = users.findForUpdateById(userId).orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED));
        var active = units.findByUser_IdAndRemovedFalseOrderByCreatedAtAscIdAsc(userId);
        var removedIds = new HashSet<>(removes);
        active.stream().filter(unit -> removedIds.contains(unit.getId())).forEach(CartUnit::remove);

        var counts = new HashMap<Long, Integer>();
        active.stream().filter(unit -> !unit.isRemoved())
            .forEach(unit -> counts.merge(unit.getProduct().getId(), 1, Integer::sum));

        var seen = units.findAllById(adds.stream().map(Addition::id).toList()).stream()
            .map(CartUnit::getId).collect(Collectors.toCollection(HashSet::new));
        var stockByProduct = inventory.findByProduct_IdIn(adds.stream().map(Addition::productId).distinct().toList()).stream()
            .collect(Collectors.toMap(stock -> stock.getProduct().getId(), stock -> stock));
        for (var addition : adds) {
            Inventory stock = stockByProduct.get(addition.productId());
            if (stock == null || !seen.add(addition.id())) continue;
            var product = stock.getProduct();
            int quantity = counts.getOrDefault(product.getId(), 0);
            int limit = product.getPrice().compareTo(SINGLE_UNIT_PRICE) > 0 ? 1 : PlaceOrderRequest.MAX_ITEM_QUANTITY;
            boolean rejected = removedIds.contains(addition.id())
                || quantity >= limit || quantity >= stock.getAvailableQuantity();
            units.save(new CartUnit(addition.id(), user, product, rejected));
            if (!rejected) {
                counts.put(product.getId(), quantity + 1);
                interactions.save(new ProductInteraction(user, product.getId(), ProductInteraction.Type.CART_ADD));
            }
        }
        units.flush();
        return viewOf(userId, units.findByUser_IdAndRemovedFalseOrderByCreatedAtAscIdAsc(userId));
    }

    public List<CartUnit> checkoutUnits(Long userId, List<PlaceOrderRequest.Item> items) {
        var requested = new HashMap<UUID, Long>();
        for (var item : items) {
            if (item.cartUnitIds() == null) continue;
            if (item.cartUnitIds().size() != item.quantity()) throw cartChanged();
            for (var id : item.cartUnitIds()) {
                if (requested.putIfAbsent(id, item.productId()) != null) throw cartChanged();
            }
        }
        if (requested.isEmpty()) return List.of();
        var selected = units.findByUser_IdAndIdInAndRemovedFalse(userId, requested.keySet());
        if (selected.size() != requested.size() || selected.stream().anyMatch(unit ->
                unit.getPendingOrder() != null || !Objects.equals(requested.get(unit.getId()), unit.getProduct().getId()))) {
            throw cartChanged();
        }
        return selected;
    }

    private ResponseStatusException cartChanged() {
        return new ResponseStatusException(HttpStatus.CONFLICT, "Your cart changed. Return to the cart and try again.");
    }

    public void settleCheckout(List<CartUnit> selected, Order order) {
        if (order.getStatus() == OrderStatus.PENDING_PAYMENT) selected.forEach(unit -> unit.reserve(order));
        else selected.forEach(CartUnit::remove);
    }

    public void completePayment(Long orderId) {
        units.findByPendingOrder_IdAndRemovedFalse(orderId).forEach(CartUnit::remove);
    }

    public void releasePayment(Long orderId) {
        units.findByPendingOrder_IdAndRemovedFalse(orderId).forEach(CartUnit::release);
    }

    private CartView viewOf(Long userId, List<CartUnit> items) {
        var grouped = items.stream().collect(Collectors.groupingBy(unit -> unit.getProduct().getId(), LinkedHashMap::new, Collectors.toList()));
        var lines = grouped.values().stream()
            .map(group -> new Line(ProductView.from(group.getFirst().getProduct()), group.size(),
                group.stream().map(CartUnit::getId).toList()))
            .toList();
        var reservations = items.stream().filter(unit -> unit.getPendingOrder() != null)
            .collect(Collectors.groupingBy(unit -> unit.getPendingOrder().getId(), LinkedHashMap::new, Collectors.mapping(CartUnit::getId, Collectors.toList())));
        var pending = reservations.entrySet().stream().map(entry -> new Pending(entry.getKey(), entry.getValue())).toList();
        return new CartView(userId, lines, pending);
    }

    public record Addition(@NotNull UUID id, @NotNull @Positive Long productId) {}
    public record Line(ProductView product, int quantity, List<UUID> unitIds) {}
    public record Pending(Long id, List<UUID> unitIds) {}
    public record CartView(Long accountId, List<Line> items, List<Pending> pending) {}
}
