import { normalizeCatalogQuery } from "./catalogSearch";

export type ShoppingRequest = {
  query: string; category: string; budget?: number; minimumPrice?: number; filters?: Record<string, string[]>;
};

const budgetExpression = /\b(?:under|below|up to|within|at most|budget(?: of)?|max(?:imum)?)\s*[:=]?\s*(?:₹|inr\s*|rs\.?\s*)?([\d,]+(?:\.\d{1,2})?)\s*(k|lakh|lac|thousand)?\b/i;
const aliases: Record<string, string> = {
  phone: "Smartphones", phones: "Smartphones", smartphone: "Smartphones", mobile: "Smartphones",
  laptop: "Laptops", notebook: "Laptops", tablet: "Tablets",
};

export function readShoppingRequest(message: string, categories: string[], previous?: ShoppingRequest): ShoppingRequest {
  const match = message.match(budgetExpression);
  const unit = match?.[2]?.toLowerCase();
  const amount = match ? Number(match[1].replaceAll(",", "")) * (unit === "k" || unit === "thousand" ? 1_000
    : unit === "lakh" || unit === "lac" ? 100_000 : 1) : undefined;
  const budget = amount && amount <= 99_999_999.99 ? Math.round(amount * 100) / 100 : undefined;
  const words = normalizeCatalogQuery(message).match(/[\p{L}\p{N}]+/gu) ?? [];
  const normalized = ` ${words.join(" ")} `;
  const category = [...categories].sort((a, b) => b.length - a.length)
    .find((name) => normalized.includes(` ${name.toLowerCase()} `))
    ?? (/\b(?:phone case|screen protector|charging cable)\b/.test(normalized)
      ? categories.find((name) => name.toLowerCase() === "mobile accessories") : undefined)
    ?? categories.find((name) => words.some((word) => aliases[word]?.toLowerCase() === name.toLowerCase()));
  const body = normalizeCatalogQuery(message.replace(budgetExpression, ""));
  const bareCategory = body.toLowerCase().replace(/^(?:an? |show me |find me )+/g, "").replace(/[.!?]+$/, "");
  const categoryName = category?.toLowerCase();
  const onlyCategory = !!categoryName && (bareCategory === categoryName || aliases[bareCategory]?.toLowerCase() === categoryName);
  const budgetOnly = !!match && !body.replace(/\b(?:make it|keep it|show me|something|cheaper|instead|please|only|it)\b|[\s,.!?]+/gi, "");
  const refining = !!previous && (budgetOnly || /^(?:also|with|without|only)\s/i.test(body));
  const query = onlyCategory ? "" : budgetOnly ? previous?.query ?? "" : refining && previous?.query
    ? `${previous.query} ${body}`.slice(0, 160) : body.slice(0, 160);
  return { category: category ?? (refining ? previous?.category ?? "" : ""),
    budget: budget ?? (refining ? previous?.budget : undefined), query };
}
