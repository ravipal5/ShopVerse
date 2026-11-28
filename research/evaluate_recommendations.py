"""Run a deterministic, offline comparison on synthetic ShopVerse-like data."""

import argparse
from collections import Counter
from dataclasses import dataclass
from math import log2
from random import Random
from statistics import mean


CATEGORIES = 8
PRODUCTS_PER_CATEGORY = 12
CUTOFF_DAY = 60
INTERACTION_WINDOW = 30
INTERACTION_WEIGHTS = {"PRODUCT_VIEW": 1, "CART_ADD": 3}
MODELS = ("top-rated", "purchase-only", "interaction-aware")


@dataclass(frozen=True)
class Product:
    id: int
    category: int
    rating: float
    in_stock: bool


@dataclass(frozen=True)
class Event:
    day: int
    product_id: int
    kind: str


def generate_catalog(rng):
    return [
        Product(category * PRODUCTS_PER_CATEGORY + index, category,
                round(rng.uniform(3.2, 5), 2), rng.random() > 0.1)
        for category in range(CATEGORIES)
        for index in range(PRODUCTS_PER_CATEGORY)
    ]


def generate_history(rng, catalog, has_prior_purchase):
    primary, secondary = rng.sample(range(CATEGORIES), 2)
    by_category = [
        [product.id for product in catalog if product.category == category]
        for category in range(CATEGORIES)
    ]

    def choose_category():
        if rng.random() < 0.7:
            return rng.choices([primary, secondary], weights=[3, 1])[0]
        return rng.randrange(CATEGORIES)

    events = [
        Event(rng.randrange(10, CUTOFF_DAY), rng.choice(by_category[choose_category()]),
              rng.choices(["PRODUCT_VIEW", "CART_ADD"], weights=[4, 1])[0])
        for _ in range(rng.randint(8, 20))
    ]
    ordered = set()
    if has_prior_purchase:
        prior_category = choose_category()
        ordered = set(rng.sample(by_category[prior_category], rng.randint(1, 3)))
        events.extend(Event(rng.randrange(10, CUTOFF_DAY), product_id, "PURCHASE")
                      for product_id in sorted(ordered))

    # Simulate future orders independently of the ranking output. Out-of-stock
    # and previously ordered items are ineligible under the same rules for all models.
    future_order = set()
    for day in rng.sample(range(CUTOFF_DAY, CUTOFF_DAY + 14), 3):
        category = choose_category()
        candidates = [product_id for product_id in by_category[category]
                      if catalog[product_id].in_stock and product_id not in ordered | future_order]
        if candidates:
            product_id = rng.choice(candidates)
            future_order.add(product_id)
            events.append(Event(day, product_id, "PURCHASE"))
    return events


def rank(catalog, history, eligible, model, k):
    category_points = Counter()
    interaction_counts = Counter()
    for event in history:
        category = catalog[event.product_id].category
        if model != "top-rated" and event.kind == "PURCHASE":
            category_points[category] += 5
        if (model == "interaction-aware" and event.kind in INTERACTION_WEIGHTS
                and event.day >= CUTOFF_DAY - INTERACTION_WINDOW):
            interaction_counts[category, event.kind] += 1
    for (category, kind), count in interaction_counts.items():
        category_points[category] += INTERACTION_WEIGHTS[kind] * min(count, 10)

    max_points = max(category_points.values(), default=1)

    def scoring_key(product_id):
        product = catalog[product_id]
        affinity = category_points[product.category] / max_points
        score = 0.7 * affinity + 0.3 * (product.rating / 5)
        return -score, product_id

    return sorted(eligible, key=scoring_key)[:k]


def metrics(ranked, relevant, k):
    hits = [position for position, product_id in enumerate(ranked, start=1) if product_id in relevant]
    discounted_gain = sum(1 / log2(position + 1) for position in hits)
    ideal_gain = sum(1 / log2(position + 1) for position in range(1, min(k, len(relevant)) + 1))
    return len(hits) / k, len(hits) / len(relevant), discounted_gain / ideal_gain


def evaluate(seed, users, k):
    rng = Random(seed)
    catalog = generate_catalog(rng)
    stocked = {product.id for product in catalog if product.in_stock}
    scores = {cohort: {model: [] for model in MODELS} for cohort in ("all", "new", "returning")}
    coverage = {model: set() for model in MODELS}

    for user_index in range(users):
        returning = user_index % 2 == 0
        events = generate_history(rng, catalog, returning)
        history = [event for event in events if event.day < CUTOFF_DAY]
        ordered = {event.product_id for event in history if event.kind == "PURCHASE"}
        eligible = stocked - ordered
        relevant = {event.product_id for event in events
                    if event.day >= CUTOFF_DAY and event.kind == "PURCHASE"} & eligible
        if not relevant:
            continue
        for model in MODELS:
            ranked = rank(catalog, history, eligible, model, k)
            result = metrics(ranked, relevant, k)
            scores["all"][model].append(result)
            scores["returning" if returning else "new"][model].append(result)
            coverage[model].update(ranked)

    print(f"Synthetic experiment | seed={seed} | users={users} | catalog={len(catalog)} | in stock={len(stocked)}")
    print(f"History: days < {CUTOFF_DAY}; held-out purchases: days {CUTOFF_DAY}–{CUTOFF_DAY + 13}")
    print(f"{'Cohort':<11} {'Model':<19} {'Users':>5} {'P@' + str(k):>8} {'R@' + str(k):>8} {'NDCG@' + str(k):>8} {'Coverage':>9}")
    for cohort, models in scores.items():
        for model, rows in models.items():
            if not rows:
                continue
            precision, recall, ndcg = map(mean, zip(*rows))
            cover = f"{len(coverage[model]) / len(stocked):.4f}" if cohort == "all" else "—"
            print(f"{cohort:<11} {model:<19} {len(rows):>5} {precision:>8.4f} "
                  f"{recall:>8.4f} {ndcg:>8.4f} {cover:>9}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--seed", type=int, default=2026)
    parser.add_argument("--users", type=int, default=300)
    parser.add_argument("--k", type=int, default=4)
    args = parser.parse_args()
    if args.users < 2 or not 1 <= args.k <= 20:
        parser.error("--users must be at least 2 and --k must be between 1 and 20")
    evaluate(args.seed, args.users, args.k)


if __name__ == "__main__":
    main()
