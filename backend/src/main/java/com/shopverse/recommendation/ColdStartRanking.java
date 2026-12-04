package com.shopverse.recommendation;

import com.shopverse.product.entity.Product;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.regex.Pattern;

final class ColdStartRanking {
    private static final Pattern STORAGE_SUFFIX = Pattern.compile("\\s+[–—-]\\s+\\d+\\s*(?:GB|TB)$", Pattern.CASE_INSENSITIVE);

    private ColdStartRanking() {}

    static List<Product> select(List<Product> candidates, int limit) {
        var selected = new ArrayList<Product>();
        var categories = new HashSet<String>();
        var bands = new HashSet<Integer>();
        var families = new LinkedHashMap<String, Product>();
        var entryPrice = Comparator.comparing(Product::getPrice).thenComparing(Product::getId);
        for (var product : candidates) {
            families.merge(modelFamily(product), product,
                (first, second) -> entryPrice.compare(first, second) <= 0 ? first : second);
        }
        for (int slot = 0; slot < limit; slot++) {
            var next = families.values().stream()
                .max(Comparator.<Product>comparingDouble(product -> {
                    double quality = product.getRating() == null ? 0 : Math.clamp(product.getRating().doubleValue() / 5, 0, 1);
                    return (categories.contains(category(product)) ? 0 : 0.50)
                        + (bands.contains(priceBand(product)) ? 0 : 0.30) + 0.20 * quality;
                }).thenComparing(Product::getId, Comparator.reverseOrder()));
            if (next.isEmpty()) break;
            var product = next.get();
            selected.add(product);
            categories.add(category(product));
            bands.add(priceBand(product));
            families.remove(modelFamily(product));
        }
        return selected;
    }

    private static String category(Product product) {
        return product.getCategory().strip().toLowerCase(Locale.ROOT);
    }

    static String modelFamily(Product product) {
        return category(product) + "|" + STORAGE_SUFFIX.matcher(product.getName().strip()).replaceFirst("").toLowerCase(Locale.ROOT);
    }

    static int priceBand(Product product) {
        double price = product.getPrice().doubleValue();
        if (price < 5_000) return 0;
        if (price < 25_000) return 1;
        if (price < 50_000) return 2;
        if (price < 100_000) return 3;
        return 4;
    }
}
