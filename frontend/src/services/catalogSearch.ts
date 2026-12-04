import type { Product } from "./productService";

export function normalizeCatalogQuery(value: string) {
  return value.toLowerCase().trim().replace(/\s+/g, " ")
    .replace(/\bsun\s*glass(?:es|is|s)?\b/g, "sunglasses");
}

export function phonePlatform(product: Product) {
  if (normalizeCatalogQuery(product.category) !== "smartphones") return undefined;
  const text = normalizeCatalogQuery(`${product.name} ${product.description ?? ""}`);
  if (/\biphone\b/i.test(product.name)) return "iPhone";
  if (/\bandroid\b/.test(text) || /^(?:samsung|google pixel|oneplus|oppo|realme|vivo|xiaomi|redmi|poco|motorola|nothing)\b/.test(text)) return "Android";
}

export function comparablePrice(a: Product, b: Product) {
  return Math.min(a.price, b.price) >= 0.6 * Math.max(a.price, b.price);
}

const mixedCategoryKinds: Record<string, [RegExp, string][]> = {
  "mobile accessories": [
    [/\b(?:case|cover)\b/, "case"],
    [/\b(?:airpods|earbuds|headphones|headset|earphones)\b/, "audio headset"],
    [/\b(?:echo|homepod|speaker)\b/, "speaker"],
    [/\b(?:screen protector|tempered glass)\b/, "screen protector"],
    [/\b(?:power bank|battery pack)\b/, "power bank"],
    [/\b(?:charger|charging pad|charging stand)\b/, "charger"],
    [/\b(?:cable|adapter)\b/, "cable or adapter"],
  ],
  furniture: [
    [/\b(?:sofa|couch|loveseat)\b/, "sofa"],
    [/\b(?:chair|stool)\b/, "seat"],
    [/\b(?:table|desk)\b/, "table"],
    [/\bbed\b/, "bed"],
  ],
};

function sameProductKind(a: Product, b: Product) {
  const kinds = mixedCategoryKinds[normalizeCatalogQuery(a.category)];
  if (!kinds) return true;
  const kind = (product: Product) => kinds.find(([pattern]) => pattern.test(normalizeCatalogQuery(product.name)))?.[1];
  return kind(a) === kind(b);
}

export function comparisonPlatform(picks: Product[]) {
  const phones = picks.filter((product) => normalizeCatalogQuery(product.category) === "smartphones");
  const lead = phones[0] && phonePlatform(phones[0]);
  if (lead && phones.every((product) => phonePlatform(product) === lead)) return lead === "iPhone" ? "Android" : "iPhone";
}

function isIphoneSearch(query: string) {
  return /\biphones?\b/.test(query) && !/\b(?:cases?|covers?|chargers?|cables?|accessories|protectors?|skins?|adapters?|mounts?)\b/.test(query);
}

function iphoneGeneration(product: Product) {
  const model = normalizeCatalogQuery(product.name).match(/\biphone\s+(\d+|x[rs]?|se)\b/);
  return model ? Number(model[1]) || (model[1].startsWith("x") ? 10 : 0) : 0;
}

export function shortlistRelatedProducts(catalog: Product[], picks: Product[], limit = 4) {
  const selected = new Set(picks.map((product) => product.id));
  const competitor = comparisonPlatform(picks);
  const anchors = new Map<string, Product[]>();
  for (const pick of picks) {
    const category = normalizeCatalogQuery(pick.category);
    anchors.set(category, [...(anchors.get(category) ?? []), pick]);
  }

  const candidates = catalog.flatMap((product) => {
    const category = normalizeCatalogQuery(product.category);
    const peers = anchors.get(category);
    if (!peers || selected.has(product.id) || product.availableQuantity <= 0) return [];
    const comparable = category === "smartphones" && competitor
      ? phonePlatform(product) === competitor && comparablePrice(product, peers[0]) ? [peers[0]] : []
      : peers.filter((peer) => comparablePrice(product, peer) && sameProductKind(product, peer));
    if (!comparable.length) return [];
    const similarity = Math.max(...comparable.map((peer) => {
      const priceFit = 1 - Math.abs(peer.price - product.price) / Math.max(1, peer.price, product.price);
      const colorFit = peer.color && peer.color.toLowerCase() === product.color?.toLowerCase() ? 1 : 0;
      return 0.55 * priceFit + 0.10 * colorFit;
    }));
    const rating = Math.min(5, Math.max(0, product.rating ?? 0)) / 5;
    return [{ product, category, score: similarity + 0.35 * rating }];
  }).sort((a, b) => b.score - a.score || a.product.price - b.product.price || a.product.id - b.product.id);

  const categories = new Set<string>();
  const distinctCategories = candidates.filter(({ category }) => {
    if (categories.has(category)) return false;
    categories.add(category);
    return true;
  });
  const leadingIds = new Set(distinctCategories.map(({ product }) => product.id));
  return [...distinctCategories, ...candidates.filter(({ product }) => !leadingIds.has(product.id))]
    .slice(0, limit).map(({ product }) => product);
}

export function rankCatalogSearch(products: Product[], query: string, recentIds: number[]) {
  const iphoneSearch = isIphoneSearch(query);
  const broadIphoneSearch = /^(?:(?:the|best|top|apple) )*iphones?$/.test(query);
  const words = (broadIphoneSearch ? "iphone" : query).split(" ").filter(Boolean);
  const categorySearch = products.some((product) => normalizeCatalogQuery(product.category) === query);
  const candidates = products.filter((product) => {
    if (iphoneSearch && phonePlatform(product) !== "iPhone") return false;
    if (categorySearch) return normalizeCatalogQuery(product.category) === query;
    const text = normalizeCatalogQuery([product.name, product.category, product.color, product.description].join(" "));
    return words.every((word) => text.includes(word));
  });
  const maxPrice = Math.max(1, ...candidates.map((product) => product.price));
  const score = (product: Product) => {
    const name = normalizeCatalogQuery(product.name);
    const relevance = categorySearch ? (name.includes(query) ? 1 : 0.9) : name === query ? 1 : name.includes(query) ? 0.85
      : 0.5 + 0.25 * words.filter((word) => name.includes(word)).length / Math.max(1, words.length);
    const quality = Math.min(5, Math.max(0, product.rating ?? 0)) / 5;
    const position = recentIds.indexOf(product.id);
    const interest = position < 0 ? 0 : 1 / (position + 1);
    return 0.65 * relevance + 0.20 * quality + 0.10 * interest + 0.05 * (1 - product.price / maxPrice);
  };
  return candidates.sort((a, b) => Number(b.availableQuantity > 0) - Number(a.availableQuantity > 0)
    || (broadIphoneSearch ? (b.rating ?? 0) - (a.rating ?? 0) || iphoneGeneration(b) - iphoneGeneration(a) : 0)
    || score(b) - score(a) || a.price - b.price || a.id - b.id);
}
