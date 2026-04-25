type ParsedReceiptItem = {
  raw_name: string;
  normalized_name: string;
  quantity: number | null;
  unit: string | null;
  line_price: number | null;
};

const STOP_KEYWORDS = [
  "subtotal",
  "tax",
  "total",
  "approved",
  "purchase",
  "visa",
  "aid",
  "tran id",
  "amount",
  "fsa",
  "change",
  "total number of items sold",
  "thank you",
  "op#:",
  "name:",
];

const EXCLUSION_KEYWORDS = [
  "lewisville",
  "highway",
  "member",
  "bottom of basket",
  "cashier",
  "lane",
  "register",
  "receipt",
  "store",
  "date",
  "time",
  "customer copy",
  "order",
  "payment",
  "approval",
  "auth",
  "seat",
  "feed",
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

function normalize(value: string) {
  return value.toLowerCase().replace(/\s+/g, " ").trim();
}

function extractPrice(line: string): number | null {
  const normalized = line.replace(/,/g, ".");
  const matches = normalized.match(/\$?\d+\.\d{2}/g);
  if (!matches?.length) return null;
  const last = matches[matches.length - 1].replace("$", "");
  const price = Number.parseFloat(last);
  return Number.isNaN(price) ? null : price;
}

function stripLeadingSku(line: string) {
  // removes patterns like:
  // E 940 COCONUT MILK 12.69
  // 96716 OR SPINACH 4.39
  // £60357 MIXED PEPPER 6.69
  return line
    .replace(/^[A-Z£€\[\]\-_\s]*\d{3,8}\s+/i, "")
    .replace(/^[A-Z]\s+\d{3,8}\s+/i, "")
    .trim();
}

function extractQuantityAndUnit(line: string): { quantity: number | null; unit: string | null } {
  const normalized = normalize(line);

  const match = normalized.match(
    /\b(\d+(?:\.\d+)?)\s*(boxes|box|bags|bag|bottles|bottle|packs|pack|pk|cans|can|jars|jar|cups|cup|loaves|loaf|ct|count|counts|pcs|pc|ea|each|oz|lb|lbs|g|gr|gram|grams|kg|ml|l|liter|liters|gal|gallon|gallons)\b/
  );

  if (!match) {
    return { quantity: null, unit: null };
  }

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
    .replace(/\$?\d+\.\d{2}/g, " ")
    .replace(
      /\b\d+(?:\.\d+)?\s*(boxes|box|bags|bag|bottles|bottle|packs|pack|pk|cans|can|jars|jar|cups|cup|loaves|loaf|ct|count|counts|pcs|pc|ea|each|oz|lb|lbs|g|gr|gram|grams|kg|ml|l|liter|liters|gal|gallon|gallons)\b/gi,
      " "
    )
    .replace(/^[A-Z£€\[\]\-_\s]*\d{3,8}\s+/i, " ")
    .replace(/[^\w\s-]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

function isStopLine(line: string) {
  const n = normalize(line);
  return STOP_KEYWORDS.some((k) => n.includes(k));
}

function isExcludedLine(line: string) {
  const n = normalize(line);
  if (!n) return true;
  if (EXCLUSION_KEYWORDS.some((k) => n.includes(k))) return true;

  const alphaCount = (n.match(/[a-z]/g) ?? []).length;
  if (alphaCount < 3) return true;

  return false;
}

function looksLikeGroceryName(name: string) {
  if (!name) return false;
  if (name.length < 2) return false;

  const words = name.split(" ").filter(Boolean);
  if (words.length === 0) return false;

  // reject lines that are still mostly garbage
  if (/^(approved|amount|tran|seat|feed|visa|aid|member|store)$/i.test(name)) {
    return false;
  }

  return true;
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

    if (!looksLikeGroceryName(normalized_name)) continue;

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