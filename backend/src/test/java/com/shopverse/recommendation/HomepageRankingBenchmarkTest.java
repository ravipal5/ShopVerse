package com.shopverse.recommendation;

import com.shopverse.inventory.repository.InventoryRepository;
import com.shopverse.order.repository.OrderRepository;
import com.shopverse.product.entity.Product;
import com.shopverse.product.repository.ProductRepository;
import com.shopverse.user.entity.User;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

class HomepageRankingBenchmarkTest {
    private static final int K = 5;
    private static final String EMAIL = "benchmark@example.com";
    private static final String PHONE = "Smartphones";
    private static final String LAPTOP = "Laptops";
    private static final String GLASSES = "Sunglasses";
    private static final String IPHONE = "iPhone 13 Pro – ";
    private static final String MAC = "Apple MacBook Pro 14 Inch Space Grey – ";
    private static final String REALME = "Realme C35 – ";
    private static final String DELL = "New DELL XPS 13 9300 Laptop";
    private static final String ASUS = "Asus Zenbook Pro Dual Screen Laptop";
    private static final String LENOVO = "Lenovo Yoga 920";

    @Test
    void recommendsOneStorageVariantEvenInASingleCategory() throws Exception {
        var products = catalog().values().stream().filter(item -> item.stock() > 0)
            .map(CatalogItem::product).filter(product -> product.getName().startsWith("iPhone 13 Pro")
                || product.getName().startsWith("iPhone X")).toList();
        var picks = ColdStartRanking.select(products, 4);
        assertEquals(2, picks.size());
        assertEquals(2, picks.stream().map(ColdStartRanking::modelFamily).distinct().count());
        assertTrue(picks.stream().allMatch(pick -> products.stream()
            .filter(product -> ColdStartRanking.modelFamily(product).equals(ColdStartRanking.modelFamily(pick)))
            .noneMatch(product -> product.getPrice().compareTo(pick.getPrice()) < 0)));
    }

    @Test
    void comparesBaselineAndPreferenceAwareRankingAtFive() throws Exception {
        var catalog = catalog();
        var fixture = scenarios();
        var results = new LinkedHashMap<String, List<Comparison>>();
        var overall = new ArrayList<Comparison>();
        for (var scenario : fixture) {
            var eligible = catalog.values().stream().filter(item -> item.stock() > 0).map(item -> item.product().getId()).toList();
            var judgments = new HashMap<Long, Integer>();
            for (var judgment : scenario.judgments().entrySet()) {
                var item = catalog.get(judgment.getKey());
                assertNotNull(item, judgment.getKey());
                assertTrue(item.stock() > 0, judgment.getKey() + " is unavailable in the fixture");
                var range = scenario.searches().stream().filter(search -> search.category().equals(item.product().getCategory())).findFirst();
                if (range.isPresent() && range.get().budget() != null) {
                    assertTrue(item.product().getPrice().compareTo(range.get().budget()) <= 0, judgment.getKey() + " exceeds the budget");
                }
                judgments.put(item.product().getId(), judgment.getValue());
            }
            var service = ranker(catalog, scenario);
            var baseline = service.recommend(scenario.email(), K, false).products().stream().map(Product::getId).toList();
            var updatedProducts = service.recommend(scenario.email(), K, true).products();
            var updated = updatedProducts.stream().map(Product::getId).toList();
            assertRanked(baseline, eligible);
            assertRanked(updated, eligible);
            if (scenario.searches().isEmpty()) {
                assertEquals(K, updatedProducts.stream().map(Product::getCategory).distinct().count(), scenario.label());
                assertEquals(K, updatedProducts.stream().map(ColdStartRanking::modelFamily).distinct().count());
                assertTrue(updatedProducts.stream().map(ColdStartRanking::priceBand).distinct().count() >= 3);
            }
            var comparison = new Comparison(metrics(baseline, judgments), metrics(updated, judgments));
            results.computeIfAbsent(scenario.cohort(), ignored -> new ArrayList<>()).add(comparison);
            overall.add(comparison);
        }
        assertEquals(24, overall.size());
        System.out.println("ShopVerse offline benchmark | real seed catalog, fixed synthetic histories and graded relevance");
        System.out.println("Cohort | Cases | Baseline Hit@5 | Updated Hit@5 | Baseline NDCG@5 | Updated NDCG@5");
        results.forEach(HomepageRankingBenchmarkTest::report);
        report("Overall", overall);
    }

    private static void assertRanked(List<Long> ids, List<Long> eligible) {
        assertTrue(ids.size() <= K);
        assertEquals(ids.size(), ids.stream().distinct().count());
        assertTrue(eligible.containsAll(ids), "Ranked an out-of-stock product");
    }

    private static Metrics metrics(List<Long> ranking, Map<Long, Integer> judgments) {
        var gains = ranking.stream().limit(K).map(id -> judgments.getOrDefault(id, 0)).toList();
        var ideal = judgments.values().stream().sorted(Comparator.reverseOrder()).limit(K).toList();
        return new Metrics(gains.stream().anyMatch(grade -> grade > 0) ? 1 : 0, dcg(gains) / dcg(ideal));
    }

    private static double dcg(List<Integer> grades) {
        double total = 0;
        for (int rank = 0; rank < grades.size(); rank++) {
            total += (Math.pow(2, grades.get(rank)) - 1) * Math.log(2) / Math.log(rank + 2);
        }
        return total;
    }

    private static void report(String cohort, List<Comparison> comparisons) {
        System.out.printf(Locale.ROOT, "%s | %d | %.3f | %.3f | %.3f | %.3f%n", cohort, comparisons.size(),
            comparisons.stream().mapToDouble(value -> value.baseline().hit()).average().orElseThrow(),
            comparisons.stream().mapToDouble(value -> value.updated().hit()).average().orElseThrow(),
            comparisons.stream().mapToDouble(value -> value.baseline().ndcg()).average().orElseThrow(),
            comparisons.stream().mapToDouble(value -> value.updated().ndcg()).average().orElseThrow());
    }

    private static List<Scenario> scenarios() {
        var scenarios = new ArrayList<Scenario>();
        for (var cohort : List.of("Guests", "New accounts")) {
            String email = cohort.equals("Guests") ? null : EMAIL;
            for (var cold : List.of(
                relevant(IPHONE + "256 GB", IPHONE + "128 GB"),
                relevant(MAC + "512 GB", LENOVO),
                relevant("Classic Sun Glasses", "Black Sun Glasses"),
                relevant("Samsung Galaxy S10", REALME + "128 GB"),
                relevant("Black Sun Glasses"),
                relevant(DELL, ASUS))) {
                scenarios.add(new Scenario(cohort, cold.keySet().toString(), email, List.of(), List.of(), cold));
            }
        }
        scenarios.addAll(List.of(
            sample("Multiple interests", "Dell and iPhone storage", relevant(DELL, IPHONE + "128 GB", IPHONE + "256 GB"),
                List.of(), search(LAPTOP, "dell", 155000, "brand", "Dell"), search(PHONE, "iphone 13 pro", 80000, "storage", "128 GB")),
            sample("Multiple interests", "Budget phones and sunglasses", relevant(REALME + "64 GB", "Classic Sun Glasses"),
                List.of(), search(PHONE, "realme c35", 22000, "storage", "64 GB"), search(GLASSES, "classic", 3000)),
            sample("Multiple interests", "Three ongoing categories", relevant(LENOVO, "Black Sun Glasses", "iPhone X – 256 GB"),
                List.of(view(LENOVO, 1)), search(LAPTOP, "lenovo yoga", 155000), search(GLASSES, "black sun glasses", 3500),
                search(PHONE, "iphone x", 37000, "storage", "256 GB")),
            sample("Multiple interests", "Laptop screen size and retro phone", relevant(ASUS, "iPhone 6 – 64 GB"),
                List.of(view(ASUS, 2)), search(LAPTOP, "dual screen", 165000, "brand", "Asus"),
                search(PHONE, "iphone 6", 30000, "storage", "64 GB")),
            sample("Multiple interests", "Apple laptop and green frames", relevant(MAC + "512 GB", "Green and Black Glasses"),
                List.of(), search(LAPTOP, "macbook", 155000, "storage", "512 GB"), search(GLASSES, "green and black", 3000)),
            sample("Multiple interests", "Bluetooth accessory and Samsung phone", relevant("Beats Flex Wireless Earphones", "Samsung Galaxy S10"),
                List.of(), search("Mobile Accessories", "beats flex", 30000), search(PHONE, "samsung galaxy s10", 65000, "brand", "Samsung")),
            sample("Changing preferences", "Apple to Android", relevant(REALME + "128 GB", "Realme C35"),
                List.of(cart(IPHONE + "256 GB", 19), view(IPHONE + "128 GB", 21)),
                search(PHONE, "realme c35", 20000, "storage", "128 GB")),
            sample("Changing preferences", "Storage preference changes", relevant(IPHONE + "128 GB", IPHONE + "256 GB"),
                List.of(cart(IPHONE + "1 TB", 20)), search(PHONE, "iphone 13 pro", 80000, "storage", "128 GB")),
            sample("Changing preferences", "Laptop brand changes", relevant(DELL, LENOVO),
                List.of(cart(ASUS, 19)), search(LAPTOP, "dell xps", 155000, "brand", "Dell")),
            sample("Changing preferences", "Shift from eyewear to phone", relevant("iPhone X – 64 GB", "iPhone X – 256 GB"),
                List.of(cart("Party Glasses", 24), view("Classic Sun Glasses", 23)),
                search(PHONE, "iphone x", 40000, "storage", "64 GB")),
            sample("Changing preferences", "Shift from laptop to eyewear", relevant("Classic Sun Glasses", "Black Sun Glasses"),
                List.of(cart(MAC + "512 GB", 24), view(LENOVO, 22)), search(GLASSES, "classic sun glasses", 3000)),
            sample("Changing preferences", "Older phone interest loses priority", relevant(ASUS, DELL),
                List.of(cart("Samsung Galaxy S10", 18), view("Vivo V9", 22)), search(LAPTOP, "dual screen", 160000, "brand", "Asus"))
        ));
        return scenarios;
    }

    private static Scenario sample(String cohort, String label, Map<String, Integer> judgments, List<Action> actions, Search... searches) {
        return new Scenario(cohort, label, EMAIL, List.of(searches), actions, judgments);
    }

    private static Map<String, Integer> relevant(String preferred, String... acceptable) {
        var judgments = new HashMap<String, Integer>();
        judgments.put(preferred, 2);
        for (String item : acceptable) judgments.put(item, 1);
        return judgments;
    }

    private static Search search(String category, String query, int budget, String... facet) {
        return new Search(category, query, BigDecimal.valueOf(budget), facet.length == 0 ? Map.of() : Map.of(facet[0], List.of(facet[1])));
    }

    private static Action view(String product, int daysAgo) {
        return new Action(product, ProductInteraction.Type.PRODUCT_VIEW, daysAgo);
    }

    private static Action cart(String product, int daysAgo) {
        return new Action(product, ProductInteraction.Type.CART_ADD, daysAgo);
    }

    private static RecommendationService ranker(Map<String, CatalogItem> catalog, Scenario scenario) {
        var inventory = mock(InventoryRepository.class);
        var orders = mock(OrderRepository.class);
        var interactions = mock(ProductInteractionRepository.class);
        var products = mock(ProductRepository.class);
        var preferences = mock(ShoppingPreferenceRepository.class);
        when(inventory.findInStockProducts()).thenReturn(catalog.values().stream()
            .filter(item -> item.stock() > 0).map(CatalogItem::product).toList());
        when(products.findAllById(any())).thenAnswer(invocation -> {
            Iterable<Long> ids = invocation.getArgument(0);
            var wanted = new java.util.HashSet<Long>();
            ids.forEach(wanted::add);
            return catalog.values().stream().map(CatalogItem::product).filter(product -> wanted.contains(product.getId())).toList();
        });
        var searches = scenario.searches().stream().map(search ->
            ShoppingPreference.search(new User(), search.category(), search.query(), search.budget(), null, search.filters())).toList();
        when(preferences.findTop200ByUser_EmailAndTypeAndOccurredAtAfterOrderByOccurredAtDescIdDesc(
            eq(EMAIL), eq(ShoppingPreference.Type.SEARCH), any())).thenReturn(searches);
        var signals = scenario.actions().stream().map(action -> {
            var signal = mock(ProductInteractionRepository.CategorySignal.class);
            var product = catalog.get(action.product()).product();
            when(signal.getProductId()).thenReturn(product.getId());
            when(signal.getCategory()).thenReturn(product.getCategory());
            when(signal.getType()).thenReturn(action.type());
            when(signal.getOccurredAt()).thenReturn(Instant.now().minus(action.daysAgo(), ChronoUnit.DAYS));
            return signal;
        }).toList();
        when(interactions.findRecentCategorySignals(eq(EMAIL), any(), any())).thenReturn(signals);
        return new RecommendationService(inventory, orders, interactions, products, null, preferences);
    }

    private static Map<String, CatalogItem> catalog() throws Exception {
        var catalog = new LinkedHashMap<String, CatalogItem>();
        var mapper = JsonMapper.builder().build();
        for (String resource : List.of("/demo-catalog.json", "/demo-catalog-expansion.json")) {
            try (var stream = HomepageRankingBenchmarkTest.class.getResourceAsStream(resource)) {
                for (var row : mapper.readTree(stream)) {
                    String name = row.path("name").asString();
                    var specs = new HashMap<String, String>();
                    row.path("specifications").properties().forEach(field -> specs.put(field.getKey(), field.getValue().asString()));
                    var existing = catalog.get(name);
                    if (existing != null) {
                        specs.putAll(existing.product().getSpecifications());
                        existing.product().setSpecifications(specs);
                        continue;
                    }
                    var product = new Product();
                    product.setId((long) catalog.size() + 1);
                    product.setName(name);
                    product.setCategory(row.path("category").asString());
                    product.setPrice(new BigDecimal(row.path("price").asString()));
                    product.setDescription(row.path("description").asString(""));
                    product.setColor(row.path("color").asString(""));
                    if (row.hasNonNull("rating")) product.setRating(new BigDecimal(row.path("rating").asString()));
                    product.setSpecifications(specs);
                    catalog.put(name, new CatalogItem(product, row.path("stock").asInt()));
                }
            }
        }
        assertEquals(208, catalog.size());
        return catalog;
    }

    private record CatalogItem(Product product, int stock) {}
    private record Search(String category, String query, BigDecimal budget, Map<String, List<String>> filters) {}
    private record Action(String product, ProductInteraction.Type type, int daysAgo) {}
    private record Scenario(String cohort, String label, String email, List<Search> searches, List<Action> actions,
                            Map<String, Integer> judgments) {}
    private record Metrics(double hit, double ndcg) {}
    private record Comparison(Metrics baseline, Metrics updated) {}
}
