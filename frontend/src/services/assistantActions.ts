import type { Product } from "./productService";

const actionableWords = [
  "sort", "order", "price", "low", "high", "lowest", "highest", "cheapest", "rating", "compare",
  "first", "second", "third", "fourth", "product", "details", "specifications", "cart", "checkout",
  "add", "buy", "battery", "storage", "memory", "display", "processor", "reviews",
  "search", "wishlist", "settings", "address", "orders",
];

function near(a: string, b: string) {
  if (a === b) return true;
  if (/\d/.test(a + b) || Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  if (a.length === b.length) return a.slice(i + 1) === b.slice(i + 1)
    || (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2));
  return a.length > b.length ? a.slice(i + 1) === b.slice(i) : a.slice(i) === b.slice(i + 1);
}

export function normalizeAssistantCommand(input: string) {
  return input.trim().toLowerCase().replace(/\b1s\b/g, "1st").replace(/\bad(?=\s+to\b)/g, "add")
    .replace(/\b[a-z]{3,}\b/g, (word) => {
      if (actionableWords.includes(word)) return word;
      const matches = actionableWords.filter((known) => known.length >= 4 && near(word, known));
      return matches.length === 1 ? matches[0] : word;
    });
}

export function requestedSort(text: string): { value: string; label: string } | null | undefined {
  if (!/\b(?:sort|order by)\b/.test(text) && !/\b(?:lowest|highest|cheapest)\b.*\bfirst\b/.test(text)) return;
  if (/\b(?:rating|rated|ratings)\b/.test(text)) return { value: "rating", label: "highest rated" };
  if (/\b(?:low to high|ascending|cheapest|lowest|price low|lower price)\b/.test(text)) return { value: "price-low", label: "price, low to high" };
  if (/\b(?:high to low|descending|highest price|most expensive|price high)\b/.test(text)) return { value: "price-high", label: "price, high to low" };
  if (/\bz\s*(?:-|to| )\s*a\b/.test(text)) return { value: "name-za", label: "name, Z to A" };
  if (/\ba\s*(?:-|to| )\s*z\b|\b(?:name|alphabetical)\b/.test(text)) return { value: "name-az", label: "name, A to Z" };
  if (/\bcolou?r\b/.test(text)) return { value: "color", label: "color" };
  if (/\b(?:featured|relevance|default)\b/.test(text)) return { value: "featured", label: "featured" };
  if (/\bprice\b/.test(text)) return { value: "price-low", label: "price, low to high" };
  return null;
}

const ordinals: Record<string, number> = { first: 1, top: 1, second: 2, third: 3, fourth: 4, fifth: 5 };

export function requestedPosition(text: string) {
  const named = text.match(/\b(first|top|second|third|fourth|fifth)\b/);
  if (named) return ordinals[named[1]] - 1;
  const numbered = text.match(/\b(\d{1,2})(?:st|nd|rd|th)\b|\b(?:product|item|result|match|number|cart|details)\s*#?\s*(\d{1,2})\b|\b(\d{1,2})\s+(?:product|item|result|match)\b/);
  return numbered ? Number(numbered[1] ?? numbered[2] ?? numbered[3]) - 1 : undefined;
}

export function shorthandAddPosition(text: string) {
  const match = text.match(/^(?:please\s+)?add\s+([1-9]\d?)\s*(?:add\s+)?(?:to\s+(?:my\s+)?cart)?[.!?]?$/);
  return match ? Number(match[1]) - 1 : undefined;
}

export function partialProductMatches(text: string, catalog: Product[]) {
  const query = text.toLowerCase().replace(/\b(?:please|add|in|into|to|my|the|cart|buy|and|now)\b/g, " ")
    .match(/[a-z0-9]+/g) ?? [];
  if (!query.some((word) => word.length >= 3)) return [];
  return catalog.filter((product) => {
    const name: string[] = product.name.toLowerCase().match(/[a-z0-9]+/g) ?? [];
    return query.every((word) => name.includes(word));
  });
}

export function namedProduct(input: string, catalog: Product[]) {
  const words = input.toLowerCase().match(/[a-z0-9]+/g) ?? [];
  const matches = catalog.filter((product) => {
    const name: string[] = product.name.toLowerCase().match(/[a-z0-9]+/g) ?? [];
    return name.length > 0 && name.some((word) => word.length >= 3)
      && words.some((_, index) => name.every((word, offset) => {
        const candidate = words[index + offset];
        return candidate && (name.length === 1 || word.length < 3 ? word === candidate : near(word, candidate));
      }));
  });
  return matches.length === 1 ? matches[0] : undefined;
}
