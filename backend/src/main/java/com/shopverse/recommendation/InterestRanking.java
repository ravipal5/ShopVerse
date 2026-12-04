package com.shopverse.recommendation;

import com.shopverse.product.entity.Product;

import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;

final class InterestRanking {
    private static final Pattern NON_WORD = Pattern.compile("[^\\p{L}\\p{N}]+");
    private static final Pattern SPACE = Pattern.compile(" ");
    private static final Pattern INCH = Pattern.compile("\\b(\\d+(?:\\.\\d+)?)\\s*[- ]?inch(?:es)?\\b", Pattern.CASE_INSENSITIVE);
    private static final Pattern CAPACITY = Pattern.compile("\\b\\d+\\s*(?:GB|TB)\\b", Pattern.CASE_INSENSITIVE);
    private static final Set<String> SEARCH_FILLER = Set.of("i", "want", "show", "find", "with", "and", "for", "a", "the", "me", "best");
    private static final Map<String, Pattern> FACETS = Map.of(
        "brand", Pattern.compile("^brand$"),
        "type", Pattern.compile("^product type$"),
        "processor", Pattern.compile("processor|chip"),
        "screen", Pattern.compile("display|screen"),
        "storage", Pattern.compile("storage"),
        "memory", Pattern.compile("memory|ram"));
    static final Set<String> FILTERS = Set.of("brand", "type", "processor", "screen", "storage", "memory", "color");

    private InterestRanking() {}

    static double fit(Product product, ShoppingPreference search, List<Anchor> anchors, List<Anchor> dismissed) {
        var candidate = new Traits(product);
        double score = 0;
        if (search != null) {
            score += 0.35 * searchFit(candidate, search);
            score += 0.45 * search.getFilters().entrySet().stream()
                .mapToDouble(entry -> entry.getValue().stream().anyMatch(value -> candidate.matches(entry.getKey(), value)) ? 1 : 0)
                .average().orElse(0);
        }
        double totalWeight = 0;
        double similarity = 0;
        for (var anchor : anchors) {
            totalWeight += anchor.weight();
            similarity += anchor.weight() * candidate.compare(anchor.traits()).positiveFit();
        }
        if (totalWeight > 0) score += 0.45 * similarity / totalWeight;
        double penalty = 0;
        for (var rejected : dismissed) {
            var match = candidate.compare(rejected.traits());
            if (match.sharedAttributes() >= 2) penalty = Math.max(penalty, 0.30 * rejected.weight() * match.positiveFit());
        }
        return score - penalty;
    }

    private static double searchFit(Traits candidate, ShoppingPreference search) {
        String category = normalize(search.getCategory());
        return SPACE.splitAsStream(normalize(search.getQuery()))
            .filter(term -> !term.isBlank() && !SEARCH_FILLER.contains(term) && !contains(category, term))
            .mapToDouble(term -> contains(candidate.name, term) ? 1 : contains(candidate.text, term) ? 0.6 : 0)
            .average().orElse(0);
    }

    static Anchor anchor(Product product, double weight) {
        return new Anchor(new Traits(product), weight);
    }

    static String reason(Product product, ShoppingPreference search, List<Anchor> anchors) {
        var candidate = new Traits(product);
        if (search != null) {
            var filters = search.getFilters();
            var match = List.of("storage", "memory", "processor", "screen", "brand", "color", "type").stream()
                .filter(key -> filters.getOrDefault(key, List.of()).stream().anyMatch(value -> candidate.matches(key, value)))
                .findFirst().map(key -> switch (key) {
                    case "screen" -> "screen size";
                    case "type" -> "product type";
                    default -> key;
                });
            boolean priceRange = search.getBudget() != null || search.getMinimumPrice() != null;
            if (match.filter("storage"::equals).isPresent()
                && CAPACITY.matcher(candidate.specification("storage")).results().limit(2).count() > 1) {
                return priceRange ? "Fits your price range and lists your preferred storage as an option."
                    : "Lists your preferred storage as an option.";
            }
            if (match.isPresent()) return priceRange
                ? "Matches your " + (search.getMinimumPrice() == null ? "budget" : "price range")
                    + " and preferred " + match.get() + "."
                : "Matches your preferred " + match.get() + ".";
            if (priceRange) return search.getMinimumPrice() == null ? "Fits your budget." : "Fits your price range.";
            if (searchFit(candidate, search) >= 0.6) return "Matches what you searched for.";
        }
        var closest = anchors.stream().map(anchor -> candidate.compare(anchor.traits()))
            .max(java.util.Comparator.comparingDouble(Similarity::positiveFit));
        if (closest.isPresent()) {
            var match = closest.get();
            if (match.specification()) return "Shares specifications with products you explored.";
            if (match.brand()) return "A brand you’ve explored.";
            if (match.color()) return "A color you’ve explored.";
            if (match.price() >= 0.85) return "Similar price to products you explored.";
        }
        return "From a category you’ve explored.";
    }

    record Anchor(Traits traits, double weight) {}

    private record Similarity(boolean brand, boolean color, boolean specification, double price) {
        int sharedAttributes() { return (brand ? 1 : 0) + (color ? 1 : 0) + (specification ? 1 : 0); }
        double positiveFit() { return 0.25 * (brand ? 1 : 0) + 0.15 * (color ? 1 : 0)
            + 0.35 * (specification ? 1 : 0) + 0.25 * price; }
    }

    private static final class Traits {
        private final String name;
        private final String rawName;
        private final String text;
        private final String color;
        private final String brand;
        private final double price;
        private final Map<String, String> specifications;

        Traits(Product product) {
            rawName = product.getName();
            name = normalize(rawName);
            color = normalize(product.getColor());
            price = product.getPrice().doubleValue();
            specifications = product.getSpecifications();
            brand = normalize(specification("brand"));
            text = normalize(product.getName() + " " + (product.getDescription() == null ? "" : product.getDescription())
                + " " + color + " " + String.join(" ", specifications.values()));
        }

        private String specification(String field) {
            var pattern = FACETS.get(field);
            return specifications.entrySet().stream().filter(entry -> pattern.matcher(normalize(entry.getKey())).find())
                .map(Map.Entry::getValue).reduce("", (left, right) -> left + " " + right);
        }

        boolean matches(String field, String value) {
            String wanted = normalize(value);
            if (field.equals("color") && !color.isBlank()) return contains(color, wanted);
            if (field.equals("brand") && !brand.isBlank()) return contains(brand, wanted);
            if (field.equals("screen")) {
                return contains(normalize(INCH.matcher(specification(field)).replaceAll("$1 in")), wanted)
                    || contains(normalize(INCH.matcher(rawName).replaceAll("$1 in")), wanted);
            }
            String listed = field.equals("color") ? "" : normalize(specification(field));
            return contains(listed.isBlank() ? text : listed, wanted);
        }

        Similarity compare(Traits anchor) {
            boolean brandMatch = !brand.isBlank() && !anchor.brand.isBlank() ? brand.equals(anchor.brand)
                : contains(name, anchor.brand) || contains(anchor.name, brand);
            boolean specificationMatch = specifications.entrySet().stream()
                .filter(entry -> !Set.of("brand", "product type", "color", "rating basis").contains(normalize(entry.getKey())))
                .anyMatch(entry -> {
                    String value = normalize(entry.getValue());
                    return !value.isBlank() && anchor.specifications.entrySet().stream().anyMatch(other ->
                        normalize(other.getKey()).equals(normalize(entry.getKey())) && normalize(other.getValue()).equals(value));
                });
            return new Similarity(brandMatch, !color.isBlank() && color.equals(anchor.color), specificationMatch,
                1 - Math.abs(price - anchor.price) / Math.max(1, Math.max(price, anchor.price)));
        }
    }

    private static boolean contains(String haystack, String needle) {
        return !needle.isBlank() && (" " + haystack + " ").contains(" " + needle + " ");
    }

    private static String normalize(String value) {
        return value == null ? "" : NON_WORD.matcher(value.toLowerCase(Locale.ROOT)).replaceAll(" ").strip();
    }
}
