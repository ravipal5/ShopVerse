package com.shopverse.backend;

import com.shopverse.inventory.repository.InventoryRepository;
import com.shopverse.product.entity.Product;
import com.shopverse.recommendation.RecommendationService;
import com.shopverse.recommendation.PhoneFeature;
import com.shopverse.recommendation.ProductInteraction;
import com.shopverse.recommendation.ProductInteractionRepository;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;

import java.math.BigDecimal;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Pattern;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;

class ProductFinderTests {
    @Test
    void broadIphoneRequestLeadsWithTheNewerEligibleModelAndKeepsCompetitorsOut() {
        var inventory = mock(InventoryRepository.class);
        when(inventory.findInStockProducts()).thenReturn(List.of(
            product("iPhone X", "Smartphones", "70000.00", "Face ID"),
            product("iPhone 13 Pro", "Smartphones", "90000.00", "Apple smartphone"),
            product("Smartphone", "Smartphones", "15000.00", "An alternative to an iPhone"),
            product("iPhone case", "Mobile Accessories", "999.00", "iPhone case")));
        var finder = new RecommendationService(inventory, null, null, null, null, null);

        assertEquals(List.of("iPhone 13 Pro", "iPhone X"),
            finder.findMatches("", null, "the best iPhone", Set.of(), null).stream()
                .map(match -> match.product().name()).toList());
        assertEquals("iPhone X", finder.findMatches("", new BigDecimal("80000"), "iPhone", Set.of(), null)
            .getFirst().product().name());
    }

    @Test
    void ranksByDistinctCatalogTermsAndRespectsCategoryAndBudget() {
        var inventory = mock(InventoryRepository.class);
        when(inventory.findInStockProducts()).thenReturn(List.of(
            product("Basic wireless", "Audio", "700.00", "Headphones"),
            product("Travel wireless", "Audio", "1000.00", "Headphones with a microphone"),
            product("Premium wireless", "Audio", "1200.00", "Headphones with a microphone"),
            product("Wireless speaker", "Home", "600.00", "Speaker with a microphone")));
        var finder = new RecommendationService(inventory, null, null, null, null, null);

        var matches = finder.findMatches("audio", new BigDecimal("1000.00"), "WIRELESS microphone microphone", Set.of(), null);
        assertEquals(List.of("Travel wireless", "Basic wireless"),
            matches.stream().map(match -> match.product().name()).toList());
        assertEquals(List.of("wireless", "microphone"), matches.getFirst().matchedTerms());
        assertTrue(finder.findMatches("Audio", null, "waterproof", Set.of(), null).isEmpty());
    }

    @Test
    void requiredPhoneFeaturesUseCatalogEvidenceAndActivityOnlyBreaksTies() {
        var inventory = mock(InventoryRepository.class);
        var interactions = mock(ProductInteractionRepository.class);
        var relevant = product("A phone", "Smartphones", "100.00", "OLED display and facial recognition");
        var cheaper = product("B phone", "Smartphones", "90.00", "OLED display and facial recognition");
        var incompatible = product("C phone", "Smartphones", "70.00", "OLED display without Face ID");
        relevant.setId(1L);
        cheaper.setId(2L);
        incompatible.setId(3L);
        when(inventory.findInStockProducts()).thenReturn(List.of(relevant, cheaper, incompatible));
        var signal = mock(ProductInteractionRepository.ProductSignal.class);
        when(signal.getProductId()).thenReturn(1L);
        when(signal.getType()).thenReturn(ProductInteraction.Type.CART_ADD);
        when(signal.getQuantity()).thenReturn(1L);
        when(interactions.findRecentProductSignals(eq("shopper@example.com"), any())).thenReturn(List.of(signal));
        var finder = new RecommendationService(inventory, null, interactions, null, null, null);
        var required = Set.of(PhoneFeature.OLED_DISPLAY, PhoneFeature.FACE_UNLOCK);

        assertEquals("B phone", finder.findMatches("Smartphones", null, "unlock with my face", required, null)
            .getFirst().product().name());
        assertEquals("A phone", finder.findMatches("Smartphones", null, "unlock with my face", required, "shopper@example.com")
            .getFirst().product().name());
        assertTrue(finder.findMatches("Smartphones", new BigDecimal("80"), "", required, null).isEmpty());
        assertTrue(finder.findMatches("Smartphones", null, "without face unlock", required, null).isEmpty());
        assertEquals(2, finder.findMatches("", null, "must have face unlock", Set.of(), null).size());
    }

    @Test
    void comparesSeedCatalogRankingOnJudgedShopperRequests() throws Exception {
        var phones = new java.util.ArrayList<Product>();
        try (var catalog = getClass().getResourceAsStream("/demo-catalog.json")) {
            for (var row : JsonMapper.builder().build().readTree(catalog)) {
                if (!row.get("category").asString().equalsIgnoreCase("Smartphones") || row.get("stock").asInt() < 1) continue;
                var phone = product(row.get("name").asString(), "Smartphones", row.get("price").asString(),
                    row.get("description").asString());
                phone.setId((long) phones.size() + 1);
                phones.add(phone);
            }
        }
        var inventory = mock(InventoryRepository.class);
        when(inventory.findInStockProducts()).thenReturn(phones);
        var finder = new RecommendationService(inventory, null, null, null, null, null);
        var scenarios = List.of(
            new Scenario("unlock with my face", 80000, Set.of("iPhone X")),
            new Scenario("facial recognition", 80000, Set.of("iPhone X")),
            new Scenario("AMOLED", 65000, Set.of("Samsung Galaxy S10")),
            new Scenario("OLED", 80000, Set.of("iPhone X", "Samsung Galaxy S10")),
            new Scenario("under screen fingerprint", 45000, Set.of("Vivo X21")),
            new Scenario("in-display fingerprint", 45000, Set.of("Vivo X21")),
            new Scenario("two rear cameras", 30000, Set.of("Vivo V9")),
            new Scenario("dual camera", 30000, Set.of("Vivo V9")),
            new Scenario("compact design", 20000, Set.of("iPhone 5s")),
            new Scenario("Galaxy S10", 65000, Set.of("Samsung Galaxy S10")));
        double[] totals = new double[3];
        for (var scenario : scenarios) {
            var budget = BigDecimal.valueOf(scenario.budget());
            var eligible = phones.stream().filter(phone -> phone.getPrice().compareTo(budget) <= 0).toList();
            var ratingFallback = eligible.stream().limit(3).map(Product::getName).toList();
            var keyword = eligible.stream().filter(phone -> overlap(phone, scenario.query()) > 0)
                .sorted(Comparator.<Product>comparingInt(phone -> overlap(phone, scenario.query())).reversed()
                    .thenComparing(Product::getPrice).thenComparing(Product::getId))
                .limit(3).map(Product::getName).toList();
            var semantic = finder.findMatches("Smartphones", budget, scenario.query(), Set.of(), null).stream()
                .map(match -> match.product().name()).toList();
            assertTrue(eligible.stream().map(Product::getName).toList().containsAll(semantic));
            totals[0] += ndcg(ratingFallback, scenario.relevant());
            totals[1] += ndcg(keyword, scenario.relevant());
            totals[2] += ndcg(semantic, scenario.relevant());
        }
        System.out.printf(Locale.ROOT, "Seed smartphone benchmark (NDCG@3, %d scenarios): catalog-order=%.4f, keywords=%.4f, concepts=%.4f%n",
            scenarios.size(), totals[0] / scenarios.size(), totals[1] / scenarios.size(), totals[2] / scenarios.size());
        assertTrue(totals[2] > totals[1]);
    }

    private int overlap(Product phone, String query) {
        var word = Pattern.compile("[a-z0-9]+");
        var document = new HashSet<>(word.matcher((phone.getName() + " " + phone.getDescription())
            .toLowerCase(Locale.ROOT)).results().map(match -> match.group()).toList());
        return (int) word.matcher(query.toLowerCase(Locale.ROOT)).results().map(match -> match.group()).distinct()
            .filter(term -> !Set.of("a", "an", "and", "for", "i", "in", "is", "me", "my", "of", "the", "to", "want",
                "with", "you", "your").contains(term))
            .filter(document::contains).count();
    }

    private double ndcg(List<String> ranked, Set<String> relevant) {
        double dcg = 0;
        double ideal = 0;
        for (int index = 0; index < 3; index++) {
            double discount = Math.log(2) / Math.log(index + 2);
            if (index < ranked.size() && relevant.contains(ranked.get(index))) dcg += discount;
            if (index < relevant.size()) ideal += discount;
        }
        return dcg / ideal;
    }

    private record Scenario(String query, int budget, Set<String> relevant) {}

    private Product product(String name, String category, String price, String description) {
        var product = new Product();
        product.setName(name);
        product.setCategory(category);
        product.setPrice(new BigDecimal(price));
        product.setDescription(description);
        return product;
    }
}
