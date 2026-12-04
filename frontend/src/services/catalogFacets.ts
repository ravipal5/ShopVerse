import type { getCatalogMetadata } from "./catalogMetadata";
import { knownProductResearch } from "./productResearch";
import type { Product } from "./productService";

export const detailFacets = [
  ["brand", "Brand"], ["type", "Product type"], ["processor", "Processor"],
  ["screen", "Screen size"], ["storage", "Storage options"], ["memory", "Memory options"],
] as const;

export type DetailFacet = typeof detailFacets[number][0];

export function productFacetValues(product: Product, getMetadata?: typeof getCatalogMetadata): Record<DetailFacet, string[]> {
  const metadata = getMetadata?.(product);
  const specs = Object.entries({
    ...Object.fromEntries((knownProductResearch(product)?.specs ?? []).map(({ label, value }) => [label, value])),
    ...product.specifications,
  }).map(([label, value]) => ({ label, value }));
  const spec = (pattern: RegExp) => specs.filter(({ label }) => pattern.test(label)).map(({ value }) => value).join(" ");
  const description = product.description ?? "";
  const screen = /^(?:laptops|smartphones|tablets)$/i.test(product.category)
    ? `${spec(/display/i)} ${product.name} ${description}` : "";
  const processor = `${spec(/processor|chip/i)} ${description}`;
  const sizes = (value: string) => [...value.matchAll(/\b(\d+)\s*(GB|TB)\b/gi)]
    .map((match) => `${match[1]} ${match[2].toUpperCase()}`);
  const listedProcessor = product.specifications?.Processor;
  return {
    brand: product.specifications?.Brand ? [product.specifications.Brand] : metadata?.brand ? [metadata.brand] : [],
    type: [...new Set([product.specifications?.["Product type"], ...(metadata?.tags ?? [])].filter((tag): tag is string => !!tag
      && tag.toLowerCase() !== product.category.toLowerCase() && tag.toLowerCase() !== metadata?.brand?.toLowerCase()))],
    processor: listedProcessor ? [listedProcessor.replace(/^Apple\s+/i, "")] : [...new Set((processor.match(/\b(?:Apple\s+)?(?:A\d+\s+Bionic|A\d+(?=\s+(?:with|chip))|M\d+(?:\s+(?:Pro|Max|Ultra))?)\b|\bIntel\s+Core\s+i[3579](?:-\w+)?\b|\bAMD\s+Ryzen\s+[3579]\b/gi) ?? [])
      .map((name) => name.replace(/^Apple\s+/i, "").replace(/^(Intel Core i[3579])-\w+$/i, "$1")))],
    screen: [...new Set([...screen.matchAll(/\b(\d{1,2}(?:\.\d+)?)\s*[- ]?inch\b/gi)].map((match) => `${match[1]} in`))],
    storage: sizes(spec(/storage/i)),
    memory: sizes(spec(/^memory$/i)),
  };
}
