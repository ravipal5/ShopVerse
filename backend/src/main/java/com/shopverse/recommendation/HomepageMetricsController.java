package com.shopverse.recommendation;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.*;

import java.sql.Timestamp;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Arrays;
import java.util.List;
import java.util.UUID;

@RestController
class HomepageMetricsController {
    static final String ACTIVITY_PATH = "/api/recommendations/homepage-activity";
    private static final int WINDOW_DAYS = 30;
    private final JdbcTemplate jdbc;

    HomepageMetricsController(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @PostMapping(ACTIVITY_PATH)
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void record(@Valid @RequestBody Activity request) {
        var now = Timestamp.from(Instant.now());
        jdbc.update("""
            insert into homepage_exposures (id, product_id, placement, slot, shown_at, clicked_at, saved_at, carted_at)
            select ?, id, ?, ?, ?::timestamptz, ?::timestamptz, ?::timestamptz, ?::timestamptz
            from products where id = ?
            on conflict (id) do update set
                clicked_at = coalesce(homepage_exposures.clicked_at, excluded.clicked_at),
                saved_at = coalesce(homepage_exposures.saved_at, excluded.saved_at),
                carted_at = coalesce(homepage_exposures.carted_at, excluded.carted_at)
            where homepage_exposures.product_id = excluded.product_id
              and homepage_exposures.placement = excluded.placement and homepage_exposures.slot = excluded.slot
            """, request.exposureId(), request.placement().name(), request.slot(), now,
            request.action() == Action.CLICK ? now : null, request.action() == Action.SAVE ? now : null,
            request.action() == Action.CART ? now : null, request.productId());
    }

    @GetMapping("/api/admin/homepage-metrics")
    ResponseEntity<Summary> summary() {
        var since = Timestamp.from(Instant.now().minus(WINDOW_DAYS, ChronoUnit.DAYS));
        var rows = jdbc.query("""
            select placement, count(*) as impressions, count(clicked_at) as clicks,
                   count(saved_at) as saves, count(carted_at) as cart_adds
            from homepage_exposures
            where shown_at >= ?
            group by placement
            """, (record, index) -> new Metrics(Placement.valueOf(record.getString("placement")),
                record.getLong("impressions"), record.getLong("clicks"), record.getLong("saves"),
                record.getLong("cart_adds")), since);
        var summary = Arrays.stream(Placement.values())
            .map(placement -> rows.stream().filter(row -> row.placement() == placement).findFirst()
                .orElseGet(() -> new Metrics(placement, 0, 0, 0, 0))).toList();
        var products = jdbc.query("""
            select placement, product_id, name, impressions, clicks, saves, cart_adds
            from (
                select e.placement, e.product_id, p.name, count(*) as impressions, count(e.clicked_at) as clicks,
                       count(e.saved_at) as saves, count(e.carted_at) as cart_adds,
                       row_number() over(partition by e.placement order by count(*) desc, e.product_id) as rank
                from homepage_exposures e join products p on p.id = e.product_id
                where e.shown_at >= ?
                group by e.placement, e.product_id, p.name
            ) ranked where rank <= 6 order by placement, rank
            """, (record, index) -> new ProductMetrics(Placement.valueOf(record.getString("placement")),
                record.getLong("product_id"), record.getString("name"), record.getLong("impressions"),
                record.getLong("clicks"), record.getLong("saves"), record.getLong("cart_adds")), since);
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(new Summary(WINDOW_DAYS, summary, products));
    }

    enum Placement { TOP_PICKS, ALTERNATIVES }
    enum Action { IMPRESSION, CLICK, SAVE, CART }
    record Activity(@NotNull UUID exposureId, @NotNull @Positive Long productId, @NotNull Placement placement,
                    @NotNull @Positive @Max(500) Integer slot, @NotNull Action action) {}
    record Metrics(Placement placement, long impressions, long clicks, long saves, long cartAdds) {}
    record ProductMetrics(Placement placement, long productId, String name, long impressions,
                          long clicks, long saves, long cartAdds) {}
    record Summary(int days, List<Metrics> rows, List<ProductMetrics> products) {}
}
