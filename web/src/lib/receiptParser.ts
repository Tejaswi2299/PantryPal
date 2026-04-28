export type ParsedReceiptItem = {
  raw_name: string;
  normalized_name: string;
  quantity: number | null;
  unit: string | null;
  line_price: number | null;
};

const STORE_PATTERNS: Array<{ store: string; pattern: RegExp }> = [
  { store: "Costco", pattern: /\bcostco\b/i },
  { store: "Costco", pattern: /\bwholesale\b[\s\S]{0,160}\b(member|warehouse|bottom of basket)\b/i },
  { store: "Walmart", pattern: /\bwalmart\b/i },
  { store: "Target", pattern: /\btarget\b/i },
  { store: "Kroger", pattern: /\bkroger\b/i },
  { store: "Ralphs", pattern: /\bralphs\b/i },
  { store: "Fred Meyer", pattern: /\bfred\s+meyer\b/i },
  { store: "King Soopers", pattern: /\bking\s+soopers\b/i },
  { store: "Food 4 Less", pattern: /\bfood\s*4\s*less\b/i },
  { store: "Whole Foods", pattern: /\bwhole\s+foods\b/i },
  { store: "Sprouts", pattern: /\bsprouts\b/i },
  { store: "Trader Joe's", pattern: /\btrader\s+joe'?s\b/i },
  { store: "Aldi", pattern: /\baldi\b/i },
  { store: "H-E-B", pattern: /\bh[-\s]?e[-\s]?b\b/i },
  { store: "Publix", pattern: /\bpublix\b/i },
  { store: "Safeway", pattern: /\bsafeway\b/i },
  { store: "Albertsons", pattern: /\balbertsons\b/i },
  { store: "Vons", pattern: /\bvons\b/i },
  { store: "Jewel-Osco", pattern: /\bjewel[-\s]?osco\b/i },
  { store: "Food Lion", pattern: /\bfood\s+lion\b/i },
  { store: "Harris Teeter", pattern: /\bharris\s+teeter\b/i },
  { store: "Meijer", pattern: /\bmeijer\b/i },
  { store: "Wegmans", pattern: /\bwegmans\b/i },
  { store: "ShopRite", pattern: /\bshop\s*rite\b/i },
  { store: "Stop & Shop", pattern: /\bstop\s*&?\s*shop\b/i },
  { store: "Giant", pattern: /\bgiant\b/i },
  { store: "Giant Eagle", pattern: /\bgiant\s+eagle\b/i },
  { store: "Hy-Vee", pattern: /\bhy[-\s]?vee\b/i },
  { store: "WinCo", pattern: /\bwinco\b/i },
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
  "blanket",
  "book",
  "case",
  "charger",
  "cleaner",
  "clothing",
  "cosmetic",
  "detergent",
  "electronics",
  "furniture",
  "gift card",
  "headphones",
  "home goods",
  "iphone",
  "ipad",
  "keyboard",
  "lamp",
  "light bulb",
  "makeup",
  "monitor",
  "napkin",
  "paper towel",
  "paper towels",
  "phone",
  "printer",
  "screen protector",
  "shampoo",
  "socks",
  "soap",
  "storage bin",
  "tissue",
  "toilet paper",
  "toothpaste",
  "towel",
  "toy",
  "usb",
  "vitamin",
];

const GROCERY_KEYWORDS = [
  "almond",
  "apple",
  "avocado",
  "bacon",
  "banana",
  "beans",
  "beef",
  "berries",
  "blueberries",
  "bread",
  "broccoli",
  "butter",
  "cabbage",
  "carrot",
  "cereal",
  "cheese",
  "chicken",
  "cilantro",
  "clusters",
  "coffee",
  "coconut",
  "corn",
  "cream",
  "croissant",
  "cucumber",
  "dates",
  "egg",
  "fish",
  "flour",
  "fruit",
  "garlic",
  "grape",
  "greens",
  "ham",
  "kiwi",
  "juice",
  "lettuce",
  "mango",
  "meat",
  "milk",
  "mushroom",
  "oat",
  "onion",
  "orange",
  "pasta",
  "pepper",
  "pork",
  "potato",
  "produce",
  "protein",
  "raspberries",
  "rice",
  "sausage",
  "salmon",
  "sauce",
  "spinach",
  "strawberry",
  "sugar",
  "tea",
  "tomato",
  "tortilla",
  "turkey",
  "vegetable",
  "walnut",
  "water",
  "yogurt",
];

const GROCERY_ABBREVIATIONS = [
  "appl",
  "avo",
  "bananrs",
  "bnana",
  "brd",
  "chk",
  "chkn",
  "grn",
  "org",
  "veg",
  "yog",
];

const GROCERY_DEPARTMENT_WORDS = [
  "bakery",
  "dairy",
  "deli",
  "frozen",
  "meat",
  "organic",
  "produce",
  "seafood",
];

const PRIVATE_LABEL_WORDS = [
  "365",
  "aldi",
  "archer farms",
  "best choice",
  "costco",
  "freshness guaranteed",
  "good and gather",
  "great value",
  "heb",
  "kirkland",
  "kirkland signature",
  "kroger",
  "ks",
  "market pantry",
  "members mark",
  "member's mark",
  "signature select",
  "simple truth",
  "target",
  "trader joes",
  "trader joe s",
  "walmart",
];

const DESCRIPTOR_WORDS = [
  "alk",
  "fresh",
  "mixed",
  "naturally",
  "natures",
  "og",
  "org",
  "organic",
  "pure",
  "0g",
  "rady",
  "ready",
  "whole",
  "wholesale",
];

const CANONICAL_NAME_RULES: Array<{ canonical: string; pattern: RegExp }> = [
  { canonical: "almond", pattern: /\balh?m?onds?\b|\balhonds?\b|\balmonds?\b/i },
  { canonical: "apple", pattern: /\bapples?\b/i },
  { canonical: "avocado", pattern: /\bavos?\b|\bavocados?\b/i },
  { canonical: "banana", pattern: /\bbanan[ar]s?\b|\bbananas?\b|\bbnana\b/i },
  { canonical: "bread", pattern: /\bbread\b|\bbrd\b/i },
  { canonical: "broccoli", pattern: /\bbroccoli\b/i },
  { canonical: "butter", pattern: /\bbutter\b/i },
  { canonical: "carrot", pattern: /\bcarrot[a-z]*\b|\bcarrots?\b/i },
  { canonical: "cereal", pattern: /\bcereal\b/i },
  { canonical: "cheese", pattern: /\bcheese\b/i },
  { canonical: "chicken", pattern: /\bchicken\b|\bchkn\b|\bchk\b/i },
  { canonical: "coconut milk", pattern: /\bcoconut\s+milk\b/i },
  { canonical: "coconut water", pattern: /\bcoconut\s+(water|watr|atr)\b/i },
  { canonical: "croissant", pattern: /\bcroiss[a-z]*\b/i },
  { canonical: "cucumber", pattern: /\bcucumbers?\b/i },
  { canonical: "dates", pattern: /\bdates?\b/i },
  { canonical: "egg", pattern: /\beggs?\b/i },
  { canonical: "grape", pattern: /\bgrapes?\b/i },
  { canonical: "granola clusters", pattern: /\b[a-z]*clusters?\b/i },
  { canonical: "kiwi", pattern: /\bkiwi\b/i },
  { canonical: "lettuce", pattern: /\blettuce\b/i },
  { canonical: "mango", pattern: /\bmangos?\b|\bmangoes\b/i },
  { canonical: "mixed pepper", pattern: /\b(hixed|mixed)\s+peppers?\b|\bpeppers?\b/i },
  { canonical: "milk", pattern: /\bmilk\b/i },
  { canonical: "natures fruit", pattern: /\bnatures?\s*fru[i1]?t\b|\bfruit\b/i },
  { canonical: "onion", pattern: /\bonions?\b/i },
  { canonical: "orange", pattern: /\boranges?\b/i },
  { canonical: "apple", pattern: /\b(cosmic|cohic)\b/i },
  { canonical: "pasta", pattern: /\bpasta\b/i },
  { canonical: "potato", pattern: /\bpotatoes?\b/i },
  { canonical: "protein", pattern: /\bprotein\b/i },
  { canonical: "raspberries", pattern: /\braspberries\b|\braspberry\b/i },
  { canonical: "rice", pattern: /\brice\b/i },
  { canonical: "salmon", pattern: /\bsalmon\b/i },
  { canonical: "spinach", pattern: /\bspinach\b/i },
  { canonical: "blueberries", pattern: /\bblueberries\b|\bblues\b|\bblue\b/i },
  { canonical: "strawberry", pattern: /\bstrawberries\b|\bstrawberry\b/i },
  { canonical: "tomato", pattern: /\btomatoes?\b/i },
  { canonical: "tortilla", pattern: /\btortillas?\b/i },
  { canonical: "walnut", pattern: /\bwalnuts?\b/i },
  { canonical: "hot sauce", pattern: /\bcholula\b|\bhot\s+sauce\b/i },
  { canonical: "yogurt", pattern: /\byogurts?\b|\byog\b/i },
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

function keywordInText(text: string, keyword: string) {
  const escaped = keyword.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|\\W)${escaped}(?=$|\\W)`, "i").test(text);
}

export function detectReceiptStore(ocrText: string): string | null {
  for (const { store, pattern } of STORE_PATTERNS) {
    if (pattern.test(ocrText)) return store;
  }

  return null;
}

function toIsoDate(year: number, month: number, day: number) {
  if (year < 2000 || year > 2099 || month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }

  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }

  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function normalizeYear(yearText: string) {
  const year = Number.parseInt(yearText, 10);
  if (Number.isNaN(year)) return null;
  return yearText.length === 2 ? 2000 + year : year;
}

const MONTH_INDEX: Record<string, number> = {
  jan: 1,
  feb: 2,
  mar: 3,
  apr: 4,
  may: 5,
  jun: 6,
  jul: 7,
  aug: 8,
  sep: 9,
  sept: 9,
  oct: 10,
  nov: 11,
  dec: 12,
};

export function detectReceiptDate(ocrText: string): string | null {
  const text = ocrText.replace(/\s+/g, " ");

  const isoMatch = text.match(/\b(20\d{2})[-/.](\d{1,2})[-/.](\d{1,2})\b/);
  if (isoMatch) {
    const date = toIsoDate(
      Number.parseInt(isoMatch[1], 10),
      Number.parseInt(isoMatch[2], 10),
      Number.parseInt(isoMatch[3], 10)
    );
    if (date) return date;
  }

  const numericMatch = text.match(/\b(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})\b/);
  if (numericMatch) {
    const year = normalizeYear(numericMatch[3]);
    if (year) {
      const date = toIsoDate(
        year,
        Number.parseInt(numericMatch[1], 10),
        Number.parseInt(numericMatch[2], 10)
      );
      if (date) return date;
    }
  }

  const monthNameMatch = text.match(
    /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+(\d{1,2}),?\s+(\d{2,4})\b/i
  );
  if (monthNameMatch) {
    const year = normalizeYear(monthNameMatch[3]);
    const month = MONTH_INDEX[monthNameMatch[1].toLowerCase()];
    if (year && month) {
      const date = toIsoDate(year, month, Number.parseInt(monthNameMatch[2], 10));
      if (date) return date;
    }
  }

  return null;
}

function extractPrice(line: string): number | null {
  const normalized = line.replace(/,/g, ".");
  const matches = normalized.match(/\$?\d+\.\d{1,2}\s*[A-Z]?/g);
  if (!matches?.length) return null;
  const last = matches[matches.length - 1].replace("$", "").replace(/[^\d.]/g, "");
  const price = Number.parseFloat(last);
  return Number.isNaN(price) ? null : price;
}

function normalizeOcrLine(line: string) {
  return line
    .replace(/\b0G\b/gi, "OG")
    .replace(/[|_[\]~]+/g, " ")
    .replace(/([A-Za-z])(\d)/g, "$1 $2")
    .replace(/(\d)([A-Za-z])/g, "$1 $2")
    .replace(/\b([A-Za-z]+)\s+(\d+(?:\.\d+)?)\s*(lb|lbs|l6|1b|ib|le|l8)\b/gi, "$1 $2 lb")
    .replace(/\b([A-Za-z]+)\s+(\d+(?:\.\d+)?)\s*(oz|0z|o2)\b/gi, "$1 $2 oz")
    .replace(/\b([A-Za-z]+)\s+(\d+(?:\.\d+)?)\s*(ct|c t)\b/gi, "$1 $2 ct")
    .replace(/\s+/g, " ")
    .trim();
}

function stripLeadingSku(line: string) {
  return line
    .replace(/^[A-Z\s#*-]*\d{3,10}\s+/i, "")
    .replace(/^[A-Z]\s+\d{3,10}\s+/i, "")
    .trim();
}

function extractQuantityAndUnit(line: string): { quantity: number | null; unit: string | null } {
  const match = normalize(normalizeOcrLine(line)).match(
    new RegExp(`\\b(\\d+(?:\\.\\d+)?)\\s*(${UNIT_PATTERN}|l6|1b|ib|le|l8|0z|o2)\\b`)
  );
  if (!match) {
    const multiBuyCount = extractMultiBuyCount(line);
    if (multiBuyCount !== null) {
      return {
        quantity: multiBuyCount,
        unit: "count",
      };
    }

    const leadingCount = extractLeadingCount(line);
    return {
      quantity: leadingCount,
      unit: leadingCount === null ? null : "count",
    };
  }

  const qty = Number.parseFloat(match[1]);
  const unit = UNIT_MAP[match[2]] ?? normalizeOcrUnit(match[2]);

  return {
    quantity: Number.isNaN(qty) ? null : qty,
    unit,
  };
}

function extractMultiBuyCount(line: string) {
  const normalizedLine = normalizeOcrLine(line);
  const patterns = [
    /\bqty\s*[:#]?\s*([2-9]\d?)\b/i,
    /\b([2-9]\d?)\s*@\s*\$?\d+\.\d{1,2}\b/i,
    /\b([2-9]\d?)\s+(?:for|\/)\s+\$?\d+\.\d{1,2}\b/i,
    /^([2-9]\d?)\s+(?=[A-Za-z])/i,
  ];

  for (const pattern of patterns) {
    const match = normalizedLine.match(pattern);
    if (!match) continue;

    const quantity = Number.parseInt(match[1], 10);
    if (!Number.isNaN(quantity)) return quantity;
  }

  return null;
}

function extractLeadingCount(line: string) {
  const normalizedLine = normalizeOcrLine(line);
  const match = normalizedLine.match(/^(?:[A-Z]\s+)?([2-9])\s+(?:[A-Z]\s+)?\d{3,10}\b/i);
  if (!match) return null;

  const quantity = Number.parseInt(match[1], 10);
  return Number.isNaN(quantity) ? null : quantity;
}

function normalizeOcrUnit(unit: string) {
  const normalizedUnit = unit.toLowerCase();
  if (["l6", "1b", "ib", "le", "l8"].includes(normalizedUnit)) return "lb";
  if (["0z", "o2"].includes(normalizedUnit)) return "oz";
  return normalizedUnit;
}

function cleanName(line: string) {
  const baseName = normalizeOcrLine(line)
    .replace(/,/g, ".")
    .replace(/\bqty\s*[:#]?\s*\d{1,2}\b/gi, " ")
    .replace(/\b\d{1,2}\s*@\s*\$?\d+\.\d{1,2}\b/gi, " ")
    .replace(/\b\d{1,2}\s+(?:for|\/)\s+\$?\d+\.\d{1,2}\b/gi, " ")
    .replace(/\$?\d+\.\d{1,2}\s*[A-Z]?/g, " ")
    .replace(new RegExp(`\\b\\d+(?:\\.\\d+)?\\s*(${UNIT_PATTERN}|l6|1b|ib|le|l8|0z|o2)\\b`, "gi"), " ")
    .replace(/^\d{1,2}\s+(?=[A-Za-z])/, " ")
    .replace(/^[A-Z\s#*-]*\d{3,10}\s+/i, " ")
    .replace(/\b\d{5,}\b/g, " ")
    .replace(/\b\d+\s*@\s*\d+\.\d{2}\b/g, " ")
    .replace(/[^\w\s-]/g, " ")
    .replace(/\b[a-z]\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();

  return normalizeCanonicalName(baseName);
}

function removePrivateLabelWords(name: string) {
  let cleaned = ` ${name} `;

  for (const label of [...PRIVATE_LABEL_WORDS, ...DESCRIPTOR_WORDS]) {
    const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    cleaned = cleaned.replace(new RegExp(`\\b${escaped}\\b`, "gi"), " ");
  }

  return normalize(cleaned);
}

function normalizeCanonicalName(name: string) {
  const withoutPrivateLabel = removePrivateLabelWords(name);

  for (const rule of CANONICAL_NAME_RULES) {
    if (rule.pattern.test(withoutPrivateLabel)) return rule.canonical;
  }

  return withoutPrivateLabel;
}

function isStopLine(line: string) {
  const n = normalize(line);
  return STOP_KEYWORDS.some((keyword) => keywordInText(n, keyword));
}

function isExcludedLine(line: string) {
  const n = normalize(line);
  if (!n) return true;
  if (EXCLUSION_KEYWORDS.some((keyword) => keywordInText(n, keyword))) return true;
  if (NON_GROCERY_KEYWORDS.some((keyword) => keywordInText(n, keyword))) return true;

  const alphaCount = (n.match(/[a-z]/g) ?? []).length;
  if (alphaCount < 3) return true;

  return false;
}

function groceryScore(name: string, originalLine: string) {
  const normalizedName = normalize(name);
  const normalizedLine = normalize(normalizeOcrLine(originalLine));
  const words = normalizedName.split(" ").filter(Boolean);

  let score = 0;

  if (GROCERY_KEYWORDS.some((keyword) => keywordInText(normalizedName, keyword))) {
    score += 4;
  }

  if (GROCERY_ABBREVIATIONS.some((keyword) => words.includes(keyword))) {
    score += 2;
  }

  if (GROCERY_DEPARTMENT_WORDS.some((keyword) => keywordInText(normalizedLine, keyword))) {
    score += 2;
  }

  if (new RegExp(`\\b\\d+(?:\\.\\d+)?\\s*(${UNIT_PATTERN}|l6|1b|ib|le|l8|0z|o2)\\b`, "i").test(normalizeOcrLine(originalLine))) {
    score += 1;
  }

  if (words.length > 4) score -= 2;
  if (words.some((word) => word.length < 2 || /^\d+$/.test(word))) score -= 2;
  if (NON_GROCERY_KEYWORDS.some((keyword) => keywordInText(normalizedName, keyword))) score -= 5;

  return score;
}

function hasGroceryEvidence(name: string, originalLine: string, price: number | null) {
  const normalizedName = normalize(name);
  if (!normalizedName) return false;

  const score = groceryScore(normalizedName, originalLine);
  return price === null ? score >= 4 : score >= 2;
}

export function parseReceiptText(ocrText: string): ParsedReceiptItem[] {
  const lines = ocrText
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

  const kept: ParsedReceiptItem[] = [];
  const byGroceryLine = new Map<string, ParsedReceiptItem>();

  for (const originalLine of lines) {
    if (isStopLine(originalLine)) break;
    if (isExcludedLine(originalLine)) continue;

    const withoutSku = normalizeOcrLine(stripLeadingSku(originalLine));
    const line_price = extractPrice(withoutSku);
    const extracted = extractQuantityAndUnit(withoutSku);
    const quantity = extracted.quantity ?? 1;
    const unit = extracted.unit ?? "count";
    const normalized_name = cleanName(withoutSku);

    if (!hasGroceryEvidence(normalized_name, originalLine, line_price)) continue;

    const key = `${normalized_name}|${unit}|${line_price ?? ""}`;
    const existing = byGroceryLine.get(key);

    if (existing) {
      existing.quantity = (existing.quantity ?? 1) + quantity;
      existing.raw_name = `${existing.raw_name} | ${originalLine}`;
      continue;
    }

    const item = {
      raw_name: originalLine,
      normalized_name,
      quantity,
      unit,
      line_price,
    };

    byGroceryLine.set(key, item);
    kept.push(item);
  }

  return kept;
}
