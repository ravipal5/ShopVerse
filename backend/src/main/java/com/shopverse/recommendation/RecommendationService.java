package com.shopverse.recommendation;

import com.shopverse.inventory.repository.InventoryRepository;
import com.shopverse.order.entity.OrderStatus;
import com.shopverse.order.repository.OrderRepository;
import com.shopverse.product.entity.Product;
import com.shopverse.product.dto.ProductView;
import com.shopverse.product.repository.ProductRepository;
import com.shopverse.user.repository.UserRepository;
import org.springframework.http.HttpStatus;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.time.ZoneOffset;
import java.math.BigDecimal;
import java.time.temporal.ChronoUnit;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Locale;
import java.util.Arrays;
import java.util.ArrayList;
import java.util.Set;
import java.util.regex.Pattern;
import java.util.stream.Stream;
import java.util.stream.Collectors;

@Service
public class RecommendationService {
    private static final int LIMIT = 4;
    private static final int INTEREST_WINDOW_DAYS = 30;
    private static final double HALF_LIFE_SECONDS = 10 * ChronoUnit.DAYS.getDuration().toSeconds();
    private static final Pattern PRIVATE_QUERY = Pattern.compile(
        "@|https?://|(?:\\d[ .()-]*){10}|\\b(?:password|otp|passcode|cvv|card number|street address)\\b",
        Pattern.CASE_INSENSITIVE);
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
    private final ShoppingPreferenceRepository preferences;

    public RecommendationService(InventoryRepository inventory, OrderRepository orders,
            ProductInteractionRepository interactions, ProductRepository products, UserRepository users,
            ShoppingPreferenceRepository preferences) {
        this.inventory = inventory;
        this.orders = orders;
        this.interactions = interactions;
        this.products = products;
        this.users = users;
        this.preferences = preferences;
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

    @Transactional
    public void recordSearch(Long accountId, String category, String query, BigDecimal budget,
                             BigDecimal minimumPrice, Map<String, List<String>> filters) {
        if (PRIVATE_QUERY.matcher(query).find()) return;
        validatePriceRange(minimumPrice, budget);
        var canonical = products.findMatchingCategories(category.strip()).stream().sorted().findFirst();
        if (canonical.isEmpty()) return;
        var user = users.findForUpdateById(accountId)
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED));
        var normalizedQuery = String.join(" ", words(query));
        var safeFilters = new HashMap<String, List<String>>();
        if (filters != null) filters.forEach((key, values) -> {
            if (!InterestRanking.FILTERS.contains(key)) return;
            var safe = values.stream().map(String::strip).filter(value -> !value.equals("__unspecified__"))
                .filter(value -> !value.isBlank() && !PRIVATE_QUERY.matcher(value).find()).distinct().toList();
            if (!safe.isEmpty()) safeFilters.put(key, safe);
        });
        preferences.save(ShoppingPreference.search(user, canonical.get(), normalizedQuery, budget, minimumPrice, safeFilters));
    }

    @Transactional
    public void updateInterestBudget(Long accountId, String category, BigDecimal minimumPrice, BigDecimal budget) {
        validatePriceRange(minimumPrice, budget);
        users.findForUpdateById(accountId).orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED));
        var since = Instant.now().minus(INTEREST_WINDOW_DAYS, ChronoUnit.DAYS);
        preferences.findFirstByUser_IdAndTypeAndCategoryAndOccurredAtAfterOrderByOccurredAtDescIdDesc(
                accountId, ShoppingPreference.Type.SEARCH, category, since)
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Saved shopping interest not found"))
            .updatePriceRange(minimumPrice, budget);
    }

    private static void validatePriceRange(BigDecimal minimumPrice, BigDecimal budget) {
        if (minimumPrice != null && budget != null && minimumPrice.compareTo(budget) > 0) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Minimum price exceeds the search budget");
        }
    }

    @Transactional
    public void setDismissed(Long accountId, Long productId, boolean dismissed) {
        var user = users.findForUpdateById(accountId)
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED));
        var existing = preferences.findByUser_IdAndTypeAndProductId(accountId, ShoppingPreference.Type.DISMISSAL, productId);
        if (!dismissed) {
            existing.ifPresent(preferences::delete);
        } else if (existing.isEmpty()) {
            var product = products.findById(productId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Product not found"));
            preferences.save(ShoppingPreference.dismissal(user, product.getCategory(), productId));
        }
    }

    @Transactional(readOnly = true)
    public Recommendations recommend(String email) {
        return recommend(email, LIMIT, true);
    }

    Recommendations recommend(String email, int limit, boolean usePreferenceFit) {
        var now = Instant.now();
        var since = now.minus(INTEREST_WINDOW_DAYS, ChronoUnit.DAYS);
        var categoryScores = new HashMap<String, Double>();
        var latestSearches = new HashMap<String, ShoppingPreference>();
        var orderedIds = new HashSet<Long>();
        var dismissedIds = new HashSet<Long>();
        var rejectionWeights = new HashMap<Long, Double>();
        var anchorWeights = new HashMap<Long, Double>();
        var counts = new HashMap<String, Integer>();
        if (email != null) {
            for (var order : orders.findOrderedProducts(email, List.of(OrderStatus.CANCELLED, OrderStatus.PENDING_PAYMENT))) {
                var occurred = order.getOccurredAt().toInstant(ZoneOffset.UTC);
                if (occurred.isAfter(since)) {
                    double weight = Math.min(10, order.getQuantity()) * 5 * decay(occurred, now);
                    categoryScores.merge(order.getCategory(), weight, Double::sum);
                    anchorWeights.merge(order.getProductId(), weight, Double::sum);
                }
                orderedIds.add(order.getProductId());
            }
            for (var signal : preferences.findByUser_EmailAndType(email, ShoppingPreference.Type.DISMISSAL)) {
                dismissedIds.add(signal.getProductId());
                if (signal.getOccurredAt().isAfter(since)) {
                    rejectionWeights.put(signal.getProductId(), decay(signal.getOccurredAt(), now));
                }
            }
            for (var signal : interactions.findRecentCategorySignals(email, since, PageRequest.of(0, 500))) {
                double weight = (signal.getType() == ProductInteraction.Type.CART_ADD ? 3 : 1) * decay(signal.getOccurredAt(), now);
                if (addSignal(categoryScores, counts, signal.getCategory(), signal.getType().name(), weight)) {
                    anchorWeights.merge(signal.getProductId(), weight, Double::sum);
                }
            }
            for (var signal : interactions.findWishlistSignals(email, since, PageRequest.of(0, 200))) {
                double weight = signal.getOccurredAt() == null ? 1 : 4 * decay(signal.getOccurredAt(), now);
                if (addSignal(categoryScores, counts, signal.getCategory(), "WISHLIST", weight)) {
                    anchorWeights.merge(signal.getProductId(), weight, Double::sum);
                }
            }
            for (var signal : preferences.findTop200ByUser_EmailAndTypeAndOccurredAtAfterOrderByOccurredAtDescIdDesc(
                    email, ShoppingPreference.Type.SEARCH, since)) {
                latestSearches.putIfAbsent(signal.getCategory(), signal);
                addSignal(categoryScores, counts, signal.getCategory(), "SEARCH", 2 * decay(signal.getOccurredAt(), now));
            }
        }

        double maxScore = categoryScores.values().stream().mapToDouble(Double::doubleValue).max().orElse(1);
        var candidates = inventory.findInStockProducts().stream()
            .filter(product -> !orderedIds.contains(product.getId()) && !dismissedIds.contains(product.getId()))
            .toList();
        boolean personalized = candidates.stream()
            .anyMatch(product -> categoryScores.containsKey(product.getCategory()));
        var references = new HashSet<>(anchorWeights.keySet());
        references.addAll(rejectionWeights.keySet());
        var anchors = new HashMap<String, List<InterestRanking.Anchor>>();
        var rejected = new HashMap<String, List<InterestRanking.Anchor>>();
        var referenceProducts = references.isEmpty() ? List.<Product>of() : products.findAllById(references);
        for (var product : referenceProducts) {
            if (rejectionWeights.containsKey(product.getId())) {
                rejected.computeIfAbsent(product.getCategory(), key -> new ArrayList<>())
                    .add(InterestRanking.anchor(product, rejectionWeights.get(product.getId())));
            } else if (!dismissedIds.contains(product.getId())) {
                anchors.computeIfAbsent(product.getCategory(), key -> new ArrayList<>())
                    .add(InterestRanking.anchor(product, anchorWeights.get(product.getId())));
            }
        }
        var ranked = candidates.stream().filter(product -> !personalized || categoryScores.containsKey(product.getCategory()))
            .filter(product -> withinRange(product, latestSearches.get(product.getCategory())))
            .map(product -> {
                double fit = usePreferenceFit ? InterestRanking.fit(product, latestSearches.get(product.getCategory()),
                    anchors.getOrDefault(product.getCategory(), List.of()), rejected.getOrDefault(product.getCategory(), List.of())) : 0;
                return new RankedProduct(product, score(product, categoryScores, maxScore) + 0.75 * fit);
            })
            .sorted(Comparator.comparingDouble(RankedProduct::score).reversed().thenComparing(entry -> entry.product().getId()))
            .map(RankedProduct::product)
            .toList();
        var seenCategories = new HashSet<String>();
        var categoryLeaders = ranked.stream().filter(product -> seenCategories.add(product.getCategory())).toList();
        var interests = categoryScores.entrySet().stream()
            .sorted(Map.Entry.<String, Double>comparingByValue().reversed().thenComparing(Map.Entry.comparingByKey()))
            .map(entry -> {
                String category = entry.getKey();
                var search = latestSearches.get(category);
                var budget = search == null ? null : search.getBudget();
                var minimumPrice = search == null ? null : search.getMinimumPrice();
                return new Interest(category, search == null ? null : search.getQuery(), budget, minimumPrice,
                    entry.getValue(), (budget != null || minimumPrice != null) && !seenCategories.contains(category));
            }).toList();
        var picks = personalized ? Stream.concat(categoryLeaders.stream(), ranked.stream()).distinct().limit(limit).toList()
            : usePreferenceFit ? ColdStartRanking.select(ranked, limit) : ranked.stream().limit(limit).toList();
        var groups = personalized ? ranked.stream()
            .collect(Collectors.groupingBy(Product::getCategory, LinkedHashMap::new, Collectors.toList()))
            .entrySet().stream().map(entry -> new RecommendationGroup(entry.getKey(), entry.getValue().stream()
                .limit(7).map(product -> new ExplainedProduct(ProductView.from(product),
                    InterestRanking.reason(product, latestSearches.get(entry.getKey()),
                        anchors.getOrDefault(entry.getKey(), List.of())))).toList()))
            .toList() : List.<RecommendationGroup>of();
        return new Recommendations(personalized, picks, Set.copyOf(orderedIds), Set.copyOf(dismissedIds), interests, groups);
    }

    private static double decay(Instant occurred, Instant now) {
        return Math.pow(0.5, Math.max(0, ChronoUnit.SECONDS.between(occurred, now)) / HALF_LIFE_SECONDS);
    }

    private static boolean withinRange(Product product, ShoppingPreference search) {
        return search == null || (search.getBudget() == null || product.getPrice().compareTo(search.getBudget()) <= 0)
            && (search.getMinimumPrice() == null || product.getPrice().compareTo(search.getMinimumPrice()) >= 0);
    }

    private static boolean addSignal(Map<String, Double> scores, Map<String, Integer> counts, String category, String type, double weight) {
        if (counts.merge(category + "\u0000" + type, 1, Integer::sum) > 10) return false;
        scores.merge(category, weight, Double::sum);
        return true;
    }
    private double score(Product product, Map<String, Double> categoryScores, double maxScore) {
        double affinity = categoryScores.getOrDefault(product.getCategory(), 0.0) / maxScore;
        double rating = product.getRating() == null ? 0 : product.getRating().doubleValue();
        return 0.7 * affinity + 0.3 * Math.clamp(rating / 5, 0, 1);
    }

    private record RankedProduct(Product product, double score) {}
    public record Interest(String category, String query, BigDecimal budget, BigDecimal minimumPrice, double score,
                           boolean noMatchesInPriceRange) {}
    public record ExplainedProduct(ProductView product, String reason) {}
    public record RecommendationGroup(String category, List<ExplainedProduct> items) {}
    public record Recommendations(boolean personalized, List<Product> products, Set<Long> purchasedProductIds,
                                  Set<Long> dismissedProductIds, List<Interest> interests, List<RecommendationGroup> groups) {}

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
