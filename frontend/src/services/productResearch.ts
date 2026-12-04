import type { Product } from "./productService";

export type ProductResearch = {
  label: string;
  url: string;
  summary?: string;
  specs?: { label: string; value: string }[];
  note?: string;
  guide?: boolean;
};

const yoga920: ProductResearch = {
  label: "Lenovo Product Specifications Reference",
  url: "https://psref.lenovo.com/syspool/Sys/PDF/Lenovo_Laptops/Yoga_920_13IKB/Yoga_920_13IKB_Spec.PDF",
  specs: [
    { label: "Design", value: "Convertible with a 360° hinge and laptop, tablet, tent, and stand modes" },
    { label: "Display", value: "13.9-inch IPS touchscreen, available in Full HD or 4K" },
    { label: "Processor", value: "Intel Core i5-8250U or i7-8550U, depending on configuration" },
    { label: "Graphics", value: "Integrated Intel UHD Graphics 620" },
    { label: "Memory", value: "Up to 16 GB DDR4. The memory is soldered." },
    { label: "Storage", value: "PCIe M.2 SSD" },
    { label: "Battery", value: "70 Wh. Lenovo reported up to 15.5 hours for Full HD and 10.8 hours for 4K in its benchmark." },
    { label: "Ports", value: "Two USB-C ports, one USB-A port, and a headset jack" },
    { label: "Wireless", value: "Wi-Fi 802.11ac and Bluetooth 4.1" },
    { label: "Camera and audio", value: "720p camera, JBL stereo speakers, and dual microphones" },
    { label: "Chassis", value: "Aluminum cover and base, starting at 1.37 kg" },
    { label: "Security and pen", value: "Fingerprint reader. Active Pen 2 availability varies by package." },
  ],
  note: "Lenovo lists multiple configurations for this model family. The ShopVerse listing does not identify the exact CPU, RAM, SSD capacity, or display variant.",
};

const iphone13Pro: ProductResearch = {
  label: "Apple iPhone 13 Pro technical specifications",
  url: "https://support.apple.com/en-us/111871",
  specs: [
    { label: "Processor", value: "Apple A15 Bionic" },
    { label: "Display", value: "6.1-inch OLED, 2532 × 1170, with adaptive refresh up to 120 Hz" },
    { label: "Storage options", value: "128 GB, 256 GB, 512 GB, or 1 TB" },
    { label: "Rear cameras", value: "Three 12 MP cameras: wide, ultrawide, and telephoto, plus LiDAR" },
    { label: "Video", value: "Dolby Vision HDR recording up to 4K at 60 frames per second" },
    { label: "Battery and charging", value: "Apple rated video playback at up to 22 hours. Lightning and MagSafe charging are supported." },
    { label: "Build and security", value: "Stainless-steel frame, IP68 rating under lab conditions, and Face ID" },
  ],
  note: "Apple lists multiple storage capacities. The ShopVerse listing does not identify the exact capacity or battery condition.",
};

const sources: Record<string, ProductResearch> = {
  lenovoyoga920: yoga920,
  iphone13pro: iphone13Pro,
  iphone5s: {
    label: "Apple iPhone 5s technical specifications", url: "https://support.apple.com/en-us/111973",
    specs: [{ label: "Processor", value: "Apple A7 with M7 motion coprocessor" },
      { label: "Display", value: "4-inch Retina display, 1136 × 640 pixels" },
      { label: "Storage options", value: "16 GB, 32 GB or 64 GB" },
      { label: "Weight", value: "112 g" }],
    note: "The listing does not identify the exact storage capacity or regional model.",
  },
  realmec35: {
    label: "Realme C35 specifications", url: "https://www.realme.com/in/realme-c35/specs",
    specs: [{ label: "Battery and charging", value: "5,000 mAh typical capacity, 4,890 mAh minimum, and 18 W charging" },
      { label: "Ports", value: "USB-C and a 3.5 mm headphone jack" },
      { label: "Cards", value: "Two nano-SIM slots and a separate microSD slot" },
      { label: "Software at launch", value: "Realme UI R Edition based on Android 11" }],
  },
  iphonex: {
    label: "Apple iPhone X specifications", url: "https://support.apple.com/en-gb/111864",
    specs: [{ label: "Display and processor", value: "5.8-inch OLED display and A11 Bionic chip" },
      { label: "Storage options", value: "64 GB or 256 GB" },
      { label: "Cameras", value: "Two 12 MP rear cameras with wide and telephoto lenses" },
      { label: "Battery and security", value: "Qi wireless charging and Face ID" }],
    note: "Confirm storage capacity and battery condition for the unit on sale.",
  },
  applemacbookpro14inchspacegrey: {
    label: "Apple 14-inch MacBook Pro specifications", url: "https://support.apple.com/en-us/111902",
    specs: [{ label: "Model family", value: "14-inch MacBook Pro (2021), consistent with the M1 Pro chip in this listing" },
      { label: "Display", value: "14.2-inch Liquid Retina XDR with adaptive refresh up to 120 Hz" },
      { label: "Memory", value: "The M1 Pro family offered 16 GB or 32 GB unified memory" },
      { label: "Battery", value: "Apple reported up to 11 hours of wireless browsing in its benchmark" }],
    note: "Confirm the exact CPU, memory, SSD capacity, and battery condition for this unit.",
  },
  samsunggalaxys10: {
    label: "Samsung Galaxy S10 model specifications", url: "https://news.samsung.com/us/samsung-galaxy-s10-more-screen-cameras-unpacked-2019/",
    specs: [{ label: "Display", value: "6.1-inch Quad HD+ Dynamic AMOLED" },
      { label: "Rear cameras", value: "Three cameras with wide, ultrawide, and telephoto views" },
      { label: "Design", value: "In-display fingerprint reader" }],
    note: "Samsung sold different S10 versions. Check the model number and configuration for this listing.",
  },
};

function categoryGuide(category: string): ProductResearch | undefined {
  if (category === "sunglasses") return {
    guide: true, label: "FDA guide to choosing sunglasses",
    url: "https://www.fda.gov/consumers/consumer-updates/tips-stay-safe-sun-sunscreen-sunglasses",
    summary: "For sun protection, look for UV400 or a label that specifies 100% UV protection. Check the frame dimensions for fit.",
    note: "This is general buying guidance. Check the product label for this pair’s UV rating.",
  };
  if (category === "groceries") return {
    guide: true, label: "FDA guide to nutrition labels",
    url: "https://www.fda.gov/food/nutrition-facts-label/how-understand-and-use-nutrition-facts-label",
    summary: "Check the package size, ingredients, and serving size. Use the same serving size when comparing nutrition values between products.",
    note: "Verify the exact ingredients and allergen information on the actual package.",
  };
  if (/\b(?:shirts|tops|dresses)\b/.test(category)) return {
    guide: true, label: "FTC guide to garment care labels",
    url: "https://www.ftc.gov/business-guidance/resources/clothes-captioning-complying-care-labeling-rule",
    summary: "Check the size chart, fabric composition, and garment care label. Washing or dry-cleaning instructions can differ by fabric.",
    note: "These are general checks for clothing. Follow the care label for this item.",
  };
}

export function productSourceSearch(product: Product) {
  return `https://duckduckgo.com/?${new URLSearchParams({ q: `${product.name} ${product.category} specifications` })}`;
}

function titleKey(value: string) {
  return value.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
}

export function knownProductResearch(product: Product): ProductResearch | undefined {
  const category = product.category.toLowerCase();
  const key = titleKey(product.name);
  if ((category === "laptops" || category === "smartphones") && Object.hasOwn(sources, key)) return sources[key];
}

export async function researchProduct(product: Product, signal: AbortSignal): Promise<ProductResearch | undefined> {
  const known = knownProductResearch(product);
  if (known) return known;
  const category = product.category.toLowerCase();
  const key = titleKey(product.name);
  if (category === "sunglasses") return categoryGuide(category);
  const name = product.name.trim();
  const fallback = categoryGuide(category);
  if (name.length > 140 || name.includes("|") || key === titleKey(product.category)) return fallback;
  const modelName = name.replace(/\s+(?:space gr[ae]y|rose gold|black|silver|white)$/i, "");
  const parameters = new URLSearchParams({
    action: "query", prop: "extracts", exintro: "1", explaintext: "1", exchars: "850",
    format: "json", formatversion: "2", origin: "*", generator: "search", gsrlimit: "5",
    gsrsearch: modelName.replace(/[^\p{L}\p{N} ]/gu, " "),
  });
  try {
    const response = await fetch(`https://en.wikipedia.org/w/api.php?${parameters}`, {
      signal: AbortSignal.any([signal, AbortSignal.timeout(3500)]), credentials: "omit", referrerPolicy: "no-referrer",
    });
    if (!response.ok) return fallback;
    const data: { query?: { pages?: { title?: string; pageid?: number; extract?: string }[] } } = await response.json();
    const article = data.query?.pages?.find((page) => {
      const articleKey = titleKey(page.title?.replace(/\s*\((?:smartphone|mobile phone|laptop|computer)\)$/i, "") ?? "");
      return (articleKey === key || (modelName !== name && articleKey === titleKey(modelName)))
        && Number.isSafeInteger(page.pageid) && page.extract?.trim();
    });
    if (!article) return fallback;
    return {
      label: "Wikipedia product background",
      url: `https://en.wikipedia.org/?curid=${article.pageid}`,
      summary: article.extract?.trim(),
      note: "This overview describes the product generally. Confirm configuration-specific details with the manufacturer.",
    };
  } catch {
    return fallback;
  }
}
