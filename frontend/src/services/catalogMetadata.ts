import data from "./catalogSourceMetadata.json";
import type { Product } from "./productService";

const byImage: Record<string, { name: string; brand?: string; tags?: string[] }> = data;

export function getCatalogMetadata(product: Product) {
  const entry = product.image ? byImage[product.image] : undefined;
  return entry?.name === product.name ? entry : undefined;
}
