import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.SHOPVERSE_PLAYWRIGHT || "playwright");
const home = process.env.SHOPVERSE_HOME_URL || "http://localhost:5173/";
const cutoff = 5;
const scenarios = [
  {
    name: "First visit",
    searches: [],
    judgments: {
      TOP_PICKS: { "Apple MacBook Pro 14 Inch Space Grey – 512 GB": 2, "iPhone 13 Pro – 128 GB": 1 },
    },
  },
  {
    name: "Three interests",
    searches: ["Sunglasses", "Laptops", "iPhone 13 Pro"],
    judgments: {
      TOP_PICKS: { "Lenovo Yoga 920": 2, "iPhone 13 Pro – 128 GB": 2, "Classic Sun Glasses": 1 },
      ALTERNATIVES: { "New DELL XPS 13 9300 Laptop": 2, "Black Sun Glasses": 2, "iPhone 13 Pro – 256 GB": 1 },
    },
  },
];

function dcg(grades) {
  return grades.slice(0, cutoff).reduce((total, grade, index) => total + (2 ** grade - 1) / Math.log2(index + 2), 0);
}

const browser = await chromium.launch({ executablePath: process.env.SHOPVERSE_BROWSER_EXECUTABLE });
try {
  const summaries = { TOP_PICKS: [], ALTERNATIVES: [] };
  for (const scenario of scenarios) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    try {
      const page = await context.newPage();
      await page.route("**/api/recommendations/homepage-activity", (route) => route.fulfill({ status: 204 }));
      for (const query of scenario.searches) {
        const url = new URL(home);
        url.searchParams.set("q", query);
        await page.goto(url.href);
        await page.getByText(/^[1-9]\d* products?$/).waitFor();
        await page.getByRole("link", { name: "Back to homepage" }).click();
      }
      await page.goto(home);
      for (const [placement, judgments] of Object.entries(scenario.judgments)) {
        const cards = page.locator(`article[data-homepage-placement="${placement}"]`);
        await cards.first().waitFor();
        const ranking = (await cards.locator("h3 a").allTextContents()).slice(0, cutoff).map((name) => name.trim());
        const grades = ranking.map((name) => judgments[name] ?? 0);
        const hit = grades.some((grade) => grade > 0) ? 1 : 0;
        const ndcg = dcg(grades) / dcg(Object.values(judgments).sort((first, second) => second - first));
        summaries[placement].push({ hit, ndcg });
        console.log(`${scenario.name} / ${placement}: ${ranking.length} cards, Hit@5 ${hit}, NDCG@5 ${ndcg.toFixed(3)}`);
      }
    } finally {
      await context.close();
    }
  }
  console.table(Object.entries(summaries).map(([placement, results]) => ({
    placement,
    cases: results.length,
    "Hit Rate@5": (results.reduce((sum, item) => sum + item.hit, 0) / results.length).toFixed(3),
    "NDCG@5": (results.reduce((sum, item) => sum + item.ndcg, 0) / results.length).toFixed(3),
  })));
} finally {
  await browser.close();
}
