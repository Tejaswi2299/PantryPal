export type ParsedReceiptItem = {
  raw_name: string;
  normalized_name: string;
  quantity: number | null;
  unit: string | null;
  line_price: number | null;
};

const STORE_PATTERNS: Array<{ store: string; pattern: RegExp }> = [
  { store: "Costco", pattern: /\bcostco\b/i },
  { store: "Walmart", pattern: /\bwalmart\b/i },
  { store: "Target", pattern: /\btarget\b/i },
  { store: "Kroger", pattern: /\bkroger\b/i },
  { store: "Whole Foods", pattern: /\bwhole\s+foods\b/i },
  { store: "Trader Joe's", pattern: /\btrader\s+joe'?s\b/i },
  { store: "Aldi", pattern: /\baldi\b/i },
  { store: "H-E-B", pattern: /\bh[-\s]?e[-\s]?b\b/i },
  { store: "Publix", pattern: /\bpublix\b/i },
  { store: "Safeway", pattern: /\bsafeway\b/i },
  { store: "Albertsons", pattern: /\balbertsons\b/i },
  { store: "Meijer", pattern: /\bmeijer\b/i },
  { store: "Sam's Club", pattern: /\bsam'?s\s+club\b/i },
];

const STOP_KEYWORDS = [
  "subtotal",
  "sub total",
  "tax",
  "total",
  "balance due",
  "approved",
  "purchase",
  "visa",
  "mastercard",
  "amex",
  "discover",
  "debit",
  "credit",
  "aid",
  "tran id",
  "amount",
  "fsa",
  "change",
  "cash back",
  "total number of items sold",
  "thank you",
  "op#:",
  "name:",
];

const EXCLUSION_KEYWORDS = [
  "address",
  "auth",
  "approval",
  "barcode",
  "bottom of basket",
  "cashier",
  "change",
  "customer copy",
  "date",
  "department",
  "download",
  "email",
  "feed",
  "highway",
  "lane",
  "lewisville",
  "member",
  "membership",
  "order",
  "payment",
  "phone",
  "points",
  "register",
  "receipt",
  "rewards",
  "seat",
  "store",
  "terminal",
  "time",
  "transaction",
  "website",
  "www",
];

const NON_GROCERY_KEYWORDS = [
  "airpods",
  "apparel",
  "battery",
  "book",
  "case",
  "charger",
  "clothing",
  "cosmetic",
  "electronics",
  "gift card",
  "headphones",
  "home goods",
  "iphone",
  "ipad",
  "keyboard",
  "light bulb",
  "makeup",
  "monitor",
  "phone",
  "printer",
  "shampoo",
  "soap",
  "toy",
  "usb",
];

const GROCERY_KEYWORDS = [
  "apple",
  "avocado",
  "banana",
  "beans",
  "beef",
  "berries",
  "bread",
  "broccoli",
  "butter",
  "carrot",
  "cereal",
  "cheese",
  "chicken",
  "cilantro",
  "coffee",
  "corn",
  "cucumber",
  "egg",
  "flour",
  "garlic",
  "grape",
  "greens",
  "lettuce",
  "milk",
  "mushroom",
  "oat",
  "onion",
  "orange",
  "pasta",
  "pepper",
  "pork",
  "potato",
  "rice",
  "salmon",
  "spinach",
  "strawberry",
  "tomato",
  "tortilla",
  "turkey",
  "water",
  "yogurt",
];

const UNIT_MAP: Record<string, string> = {
  ct: "count",
  count: "count",
  counts: "count",
  pc: "count",
  pcs: "count",
  ea: "count",
  each: "count",
  box: "box",
  boxes: "box",
  bag: "bag",
  bags: "bag",
  bottle: "bottle",
  bottles: "bottle",
  pack: "pack",
  packs: "pack",
  pk: "pack",
  can: "can",
  cans: "can",
  jar: "jar",
  jars: "jar",
  cup: "cup",
  cups: "cup",
  loaf: "loaf",
  loaves: "loaf",
  oz: "oz",
  lb: "lb",
  lbs: "lb",
  g: "g",
  gr: "g",
  gram: "g",
  grams: "g",
  kg: "kg",
  ml: "ml",
  l: "l",
  liter: "l",
  liters: "l",
  gal: "gallon",
  gallon: "gallon",
  gallons: "gallon",
};

const UNIT_PATTERN =
  "boxes|box|bags|bag|bottles|bottle|packs|pack|pk|cans|can|jars|jar|cups|cup|loaves|loaf|ct|count|counts|pcs|pc|ea|each|oz|lb|lbs|g|gr|gram|grams|kg|ml|l|liter|liters|gal|gallon|gallons";

function normalize(value: string) {
  return value.toLowerCase().replace(/\s+/g, " ").trim();
}

export function detectReceiptStore(ocrText: string): string | null {
  for (const { store, pattern } of STORE_PATTERNS) {
    if (pattern.test(ocrText)) return store;
  }

  return null;
}

function extractPrice(line: string): number | null {
  const normalized = line.replace(/,/g, ".");
  const matches = normalized.match(/\$?\d+\.\d{2}\s*[A-Z]?/g);
  if (!matches?.length) return null;
  const last = matches[matches.length - 1].replace("$", "").replace(/[^\d.]/g, "");
  const price = Number.parseFloat(last);
  return Number.isNaN(price) ? null : price;
}

function stripLeadingSku(line: string) {
  return line
    .replace(/^[A-Z\s#*-]*\d{3,10}\s+/i, "")
    .replace(/^[A-Z]\s+\d{3,10}\s+/i, "")
    .trim();
}

function extractQuantityAndUnit(line: string): { quantity: number | null; unit: string | null } {
  const match = normalize(line).match(new RegExp(`\\b(\\d+(?:\\.\\d+)?)\\s*(${UNIT_PATTERN})\\b`));
  if (!match) return { quantity: null, unit: null };

  const qty = Number.parseFloat(match[1]);
  const unit = UNIT_MAP[match[2]] ?? match[2];

  return {
    quantity: Number.isNaN(qty) ? null : qty,
    unit,
  };
}

function cleanName(line: string) {
  return line
    .replace(/,/g, ".")
    .replace(/\$?\d+\.\d{2}\s*[A-Z]?/g, " ")
    .replace(new RegExp(`\\b\\d+(?:\\.\\d+)?\\s*(${UNIT_PATTERN})\\b`, "gi"), " ")
    .replace(/^[A-Z\s#*-]*\d{3,10}\s+/i, " ")
    .replace(/\b\d{5,}\b/g, " ")
    .replace(/\b\d+\s*@\s*\d+\.\d{2}\b/g, " ")
    .replace(/[^\w\s-]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

function isStopLine(line: string) {
  const n = normalize(line);
  return STOP_KEYWORDS.some((keyword) => n.includes(keyword));
}

function isExcludedLine(line: string) {
  const n = normalize(line);
  if (!n) return true;
  if (EXCLUSION_KEYWORDS.some((keyword) => n.includes(keyword))) return true;
  if (NON_GROCERY_KEYWORDS.some((keyword) => n.includes(keyword))) return true;

  const alphaCount = (n.match(/[a-z]/g) ?? []).length;
  if (alphaCount < 3) return true;

  return false;
}

function hasGroceryEvidence(name: string, price: number | null) {
  const normalizedName = normalize(name);
  if (!normalizedName || price === null) return false;

  if (GROCERY_KEYWORDS.some((keyword) => normalizedName.includes(keyword))) {
    return true;
  }

  const words = normalizedName.split(" ").filter(Boolean);
  if (words.length > 3) return false;
  if (words.some((word) => word.length < 2 || /^\d+$/.test(word))) return false;

  // OCR often abbreviates produce and packaged food names. A short priced line can stay
  // only when it does not look like receipt metadata or a known non-food purchase.
  return words.length > 0;
}

export function parseReceiptText(ocrText: string): ParsedReceiptItem[] {
  const lines = ocrText
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

  const kept: ParsedReceiptItem[] = [];
  const seen = new Set<string>();

  for (const originalLine of lines) {
    if (isStopLine(originalLine)) break;
    if (isExcludedLine(originalLine)) continue;

    const withoutSku = stripLeadingSku(originalLine);
    const line_price = extractPrice(withoutSku);
    const { quantity, unit } = extractQuantityAndUnit(withoutSku);
    const normalized_name = cleanName(withoutSku);

    if (!hasGroceryEvidence(normalized_name, line_price)) continue;

    const key = `${normalized_name}|${quantity ?? ""}|${unit ?? ""}|${line_price ?? ""}`;
    if (seen.has(key)) continue;
    seen.add(key);

    kept.push({
      raw_name: originalLine,
      normalized_name,
      quantity,
      unit,
      line_price,
    });
  }

  return kept;
}
