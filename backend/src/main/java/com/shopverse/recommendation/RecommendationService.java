package com.shopverse.recommendation;

import com.shopverse.inventory.repository.InventoryRepository;
import com.shopverse.order.entity.OrderStatus;
import com.shopverse.order.repository.OrderRepository;
import com.shopverse.product.entity.Product;
import com.shopverse.product.dto.ProductView;
import com.shopverse.product.repository.ProductRepository;
import com.shopverse.user.repository.UserRepository;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.math.BigDecimal;
import java.time.temporal.ChronoUnit;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Locale;
import java.util.Arrays;
import java.util.Set;
import java.util.regex.Pattern;

@Service
public class RecommendationService {
    private static final int LIMIT = 4;
    private static final Pattern WORD = Pattern.compile("[\\p{L}\\p{N}]+");
    private static final Pattern MUST_HAVE = Pattern.compile("\\b(?:must have|required|essential)\\b", Pattern.CASE_INSENSITIVE);
    private static final Pattern IPHONE_MODEL = Pattern.compile("\\biphone\\s+(\\d{1,2}|x[rs]?)\\b", Pattern.CASE_INSENSITIVE);
    private static final Pattern IPHONE_ACCESSORY = Pattern.compile(
        "\\b(?:cases?|covers?|chargers?|cables?|accessories|protectors?|skins?|adapters?|mounts?)\\b", Pattern.CASE_INSENSITIVE);

    private final InventoryRepository inventory;
    private final OrderRepository orders;
    private final ProductInteractionRepository interactions;
    private final ProductRepository products;
    private final UserRepository users;

    public RecommendationService(InventoryRepository inventory, OrderRepository orders,
            ProductInteractionRepository interactions, ProductRepository products, UserRepository users) {
        this.inventory = inventory;
        this.orders = orders;
        this.interactions = interactions;
        this.products = products;
        this.users = users;
    }

    @Transactional
    public void recordInteraction(String email, Long productId, ProductInteraction.Type type) {
        var user = users.findByEmailIgnoreCase(email)
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED));
        if (!products.existsById(productId)) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Product not found");
        }
        interactions.save(new ProductInteraction(user, productId, type));
    }

    @Transactional(readOnly = true)
    public Recommendations recommend(String email) {
        var categoryQuantities = new HashMap<String, Long>();
        var orderedIds = new HashSet<Long>();
        if (email != null) {
            for (var order : orders.findOrderedProducts(email, List.of(OrderStatus.CANCELLED, OrderStatus.PENDING_PAYMENT))) {
                categoryQuantities.merge(order.getCategory(), 5 * order.getQuantity(), Long::sum);
                orderedIds.add(order.getProductId());
            }
            for (var signal : interactions.findRecentCategorySignals(email, Instant.now().minus(30, ChronoUnit.DAYS))) {
                long weight = signal.getType() == ProductInteraction.Type.CART_ADD ? 3 : 1;
                categoryQuantities.merge(signal.getCategory(), weight * Math.min(signal.getQuantity(), 10), Long::sum);
            }
        }

        long maxQuantity = categoryQuantities.values().stream().mapToLong(Long::longValue).max().orElse(1L);
        var candidates = inventory.findInStockProducts().stream()
            .filter(product -> !orderedIds.contains(product.getId()))
            .toList();
        boolean personalized = candidates.stream()
            .anyMatch(product -> categoryQuantities.containsKey(product.getCategory()));
        var ranked = candidates.stream()
            .filter(product -> !personalized || categoryQuantities.containsKey(product.getCategory()))
            .sorted(Comparator.<Product>comparingDouble(
                product -> score(product, categoryQuantities, maxQuantity)).reversed()
                .thenComparing(Product::getId))
            .limit(LIMIT)
            .toList();
        return new Recommendations(personalized, ranked, Set.copyOf(orderedIds));
    }

    private double score(Product product, Map<String, Long> categoryQuantities, long maxQuantity) {
        double affinity = (double) categoryQuantities.getOrDefault(product.getCategory(), 0L) / maxQuantity;
        double rating = product.getRating() == null ? 0 : product.getRating().doubleValue();
        return 0.7 * affinity + 0.3 * Math.clamp(rating / 5, 0, 1);
    }

    public record Recommendations(boolean personalized, List<Product> products, Set<Long> purchasedProductIds) {}

    @Transactional(readOnly = true)
    public List<ProductMatch> findMatches(String category, BigDecimal budget, String query, Set<PhoneFeature> required,
            String email) {
        String selectedCategory = category.strip();
        boolean allCategories = selectedCategory.isEmpty();
        boolean phones = PhoneFeature.CATEGORY.equalsIgnoreCase(selectedCategory);
        if (!allCategories && !phones && !required.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "These feature filters are available for smartphones.");
        }
        var searchTerms = words(query).stream().filter(term -> !FINDER_STOP_WORDS.contains(term)).toList();
        boolean iphoneRequest = (allCategories || phones) && (searchTerms.contains("iphone") || searchTerms.contains("iphones"))
            && !IPHONE_ACCESSORY.matcher(query).find();
        boolean broadIphoneRequest = iphoneRequest && searchTerms.stream().allMatch(Set.of("iphone", "iphones", "best", "top", "apple", "phone", "phones")::contains);
        var terms = broadIphoneRequest ? List.of("iphone") : searchTerms;
        var requested = phones || allCategories ? Arrays.stream(PhoneFeature.values()).filter(feature -> feature.requestedIn(query)).toList()
            : List.<PhoneFeature>of();
        var excluded = phones || allCategories ? Arrays.stream(PhoneFeature.values()).filter(feature -> feature.excludedIn(query)).toList()
            : List.<PhoneFeature>of();
        var requiredFeatures = new HashSet<>(required);
        if (query != null && MUST_HAVE.matcher(query).find()) requiredFeatures.addAll(requested);
        var activity = recentActivity(email);
        return inventory.findInStockProducts().stream()
            .filter(product -> allCategories || product.getCategory().equalsIgnoreCase(selectedCategory))
            .filter(product -> !iphoneRequest || PhoneFeature.CATEGORY.equalsIgnoreCase(product.getCategory())
                && words(product.getName()).contains("iphone"))
            .filter(product -> budget == null || product.getPrice().compareTo(budget) <= 0)
            .map(product -> {
                var catalogWords = new HashSet<>(words(product.getName() + " "
                    + (product.getDescription() == null ? "" : product.getDescription())));
                var matched = terms.stream().filter(catalogWords::contains).toList();
                var evidence = PhoneFeature.CATEGORY.equalsIgnoreCase(product.getCategory()) ? Arrays.stream(PhoneFeature.values())
                    .filter(feature -> feature.documentedIn(product.getDescription())).toList() : List.<PhoneFeature>of();
                return new Candidate(product, matched, evidence,
                    (int) requested.stream().filter(evidence::contains).count());
            })
            .filter(candidate -> candidate.evidence().containsAll(requiredFeatures)
                && excluded.stream().noneMatch(candidate.evidence()::contains))
            .filter(candidate -> requested.isEmpty() ? terms.isEmpty() || !candidate.terms().isEmpty() || !excluded.isEmpty()
                : candidate.intentMatches() > 0)
            .sorted(Comparator.<Candidate>comparingDouble(candidate -> broadIphoneRequest ? quality(candidate.product()) : 0).reversed()
                .thenComparing(Comparator.<Candidate>comparingInt(candidate -> broadIphoneRequest ? iphoneGeneration(candidate.product()) : 0).reversed())
                .thenComparing(Comparator.<Candidate>comparingDouble(candidate -> finderScore(
                    candidate, terms.size(), requested.size(), activity)).reversed())
                .thenComparing(candidate -> candidate.product().getPrice())
                .thenComparing(candidate -> candidate.product().getId()))
            .limit(3)
            .map(candidate -> new ProductMatch(ProductView.from(candidate.product()), candidate.terms(),
                candidate.evidence().stream().map(PhoneFeature::label).toList()))
            .toList();
    }

    private int iphoneGeneration(Product product) {
        var match = IPHONE_MODEL.matcher(product.getName());
        if (!match.find()) return 0;
        var model = match.group(1);
        return model.toLowerCase(Locale.ROOT).startsWith("x") ? 10 : Integer.parseInt(model);
    }

    @Transactional(readOnly = true)
    public List<ProductView> related(Product anchor, String email, boolean includeUnavailable) {
        var candidates = includeUnavailable ? products.findAllByCategoryIgnoreCaseAndIdNot(anchor.getCategory(), anchor.getId())
            : inventory.findRelatedProducts(anchor.getCategory(), anchor.getId());
        var activity = recentActivity(email);
        return candidates.stream()
            .sorted(Comparator.<Product>comparingInt(product -> product.getAvailableQuantity() > 0 ? 1 : 0).reversed()
                .thenComparing(Comparator.<Product>comparingDouble(product -> relatedScore(anchor, product, activity)).reversed())
                .thenComparing(Product::getPrice).thenComparing(Product::getId))
            .map(ProductView::from).toList();
    }

    private double relatedScore(Product anchor, Product product, Map<Long, Long> activity) {
        double price = product.getPrice().doubleValue();
        double anchorPrice = anchor.getPrice().doubleValue();
        double priceFit = 1 - Math.abs(price - anchorPrice) / Math.max(1, Math.max(price, anchorPrice));
        double colorFit = anchor.getColor() != null && anchor.getColor().equalsIgnoreCase(product.getColor()) ? 1 : 0;
        return 0.35 * priceFit + 0.10 * colorFit + 0.35 * quality(product)
            + 0.20 * activityFit(product, activity);
    }

    private Map<Long, Long> recentActivity(String email) {
        var activity = new HashMap<Long, Long>();
        if (email != null) {
            for (var signal : interactions.findRecentProductSignals(email, Instant.now().minus(30, ChronoUnit.DAYS))) {
                long weight = signal.getType() == ProductInteraction.Type.CART_ADD ? 3 : 1;
                activity.merge(signal.getProductId(), weight * Math.min(signal.getQuantity(), 10), Long::sum);
            }
        }
        return activity;
    }

    private double finderScore(Candidate candidate, int termCount, int conceptCount, Map<Long, Long> activity) {
        double keywordFit = (double) candidate.terms().size() / Math.max(1, termCount);
        double requestFit = conceptCount == 0 ? keywordFit
            : 0.8 * candidate.intentMatches() / conceptCount + 0.2 * keywordFit;
        return 0.90 * requestFit + 0.07 * activityFit(candidate.product(), activity) + 0.03 * quality(candidate.product());
    }

    private double activityFit(Product product, Map<Long, Long> activity) {
        return activity.getOrDefault(product.getId(), 0L) / 40.0;
    }

    private double quality(Product product) {
        var rating = product.getRating();
        return rating == null ? 0 : Math.clamp(rating.doubleValue() / 5, 0, 1);
    }

    private static final Set<String> FINDER_STOP_WORDS = Set.of(
        "a", "an", "and", "find", "for", "have", "i", "in", "is", "me", "must", "my", "need",
        "of", "please", "show", "something", "the", "to", "want", "with", "you", "your");

    private List<String> words(String text) {
        return WORD.matcher(text == null ? "" : text.toLowerCase(Locale.ROOT)).results()
            .map(match -> match.group()).distinct().toList();
    }

    private record Candidate(Product product, List<String> terms, List<PhoneFeature> evidence, int intentMatches) {}
    public record ProductMatch(ProductView product, List<String> matchedTerms, List<String> catalogFeatures) {}
}
