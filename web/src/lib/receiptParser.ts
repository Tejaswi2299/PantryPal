export type ParsedReceiptItem = {
  raw_name: string;
  normalized_name: string;
  quantity: number | null;
  unit: string | null;
  line_price: number | null;
  category?: string | null;
  storage_type?: "shelf" | "refrigerated" | "frozen" | null;
  freshness_state?: "fresh" | "expiring_soon" | "needs_review" | null;
  ai_confidence?: number | null;
};

const STORE_PATTERNS: Array<{ store: string; pattern: RegExp }> = [
  { store: "Costco", pattern: /\bcostco\b/i },
  { store: "Costco", pattern: /\bwholesale\b[\s\S]{0,160}\b(member|warehouse|bottom of basket)\b/i },
  { store: "Costco", pattern: /\b(?:member|menber)\b[\s\S]{0,260}\b(?:bottom|bot+om|baske)\b/i },
  { store: "Costco", pattern: /\b(?:lewisville|warehouse)\s*#?\s*\d{2,5}\b[\s\S]{0,260}\b(?:member|menber)\b/i },
  { store: "India Bazaar", pattern: /\b(?:india|jndia|jminoi?a|eidia|idia|indla|1ndia)\s*(?:bazaar|bazar|bees)\b/i },
  { store: "India Bazaar", pattern: /\bjndiabazaar\b/i },
  { store: "India Bazaar", pattern: /\b(?:india|jndia|eidia|idia|bazaar|bazar|aar)\b[\s\S]{0,100}\bvalle?y?\s+ranch\b/i },
  { store: "Patel Brothers", pattern: /\bpatel\s+brothers?\b/i },
  { store: "Apna Bazaar", pattern: /\bapna\s+ba[zs]aar\b/i },
  { store: "Subzi Mandi", pattern: /\bsub[sz]i\s+mandi\b/i },
  { store: "Desi Bazaar", pattern: /\bdesi\s+ba[zs]aar\b/i },
  { store: "Walmart", pattern: /\bwalmar(?:t)?\b/i },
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
  { store: "Kaufland", pattern: /\bkaufland\b/i },
  { store: "Lidl", pattern: /\blidl\b/i },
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
  { store: "Giant Eagle", pattern: /\bgiant\s+eagle\b/i },
  { store: "Giant", pattern: /\bgiant\b/i },
  { store: "Hy-Vee", pattern: /\bhy[-\s]?vee\b/i },
  { store: "WinCo", pattern: /\bwinco\b/i },
  { store: "Sam's Club", pattern: /\bsam'?s\s+club\b/i },
];

const STOP_KEYWORDS = [
  "subtotal",
  "sub total",
  "tax",
  "total",
  "na uhradu",
  "celkom",
  "spolu",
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
  "refund",
  "receipt",
  "return",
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
  "cat food",
  "dog food",
  "dog treat",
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
  "paper plate",
  "paper plates",
  "pet food",
  "pet toy",
  "phone",
  "plastic cup",
  "plastic cups",
  "printer",
  "screen protector",
  "shampoo",
  "socks",
  "soap",
  "storage bin",
  "tissue",
  "toilet paper",
  "toothpaste",
  "trash bag",
  "trash bags",
  "towel",
  "toy",
  "usb",
  "vitamin",
];

const GROCERY_KEYWORDS = [
  "almond",
  "apple",
  "atta",
  "avocado",
  "bacon",
  "banana",
  "basmati",
  "beans",
  "beef",
  "berries",
  "blueberries",
  "bread",
  "broccoli",
  "buns",
  "butter",
  "cabbage",
  "calzone",
  "carrot",
  "cereal",
  "cheese",
  "chicken",
  "chips",
  "cilantro",
  "clusters",
  "coffee",
  "coconut",
  "collard",
  "corn",
  "cream",
  "cracker",
  "croissant",
  "cumin",
  "curd",
  "cucumber",
  "dahi",
  "dates",
  "dal",
  "dressing",
  "egg",
  "fish",
  "flour",
  "fruit",
  "garlic",
  "gongura",
  "grape",
  "greens",
  "ghee",
  "ham",
  "kiwi",
  "juice",
  "lemon",
  "lettuce",
  "lime",
  "mango",
  "masala",
  "meat",
  "milk",
  "mint",
  "mixture",
  "moong",
  "mushroom",
  "noodle",
  "noodles",
  "oat",
  "onion",
  "orange",
  "paneer",
  "papad",
  "pasta",
  "peanut",
  "pepper",
  "pickle",
  "pork",
  "potato",
  "produce",
  "protein",
  "radish",
  "raspberries",
  "rice",
  "salt",
  "sausage",
  "salmon",
  "sauce",
  "spice",
  "spinach",
  "steak",
  "snack",
  "strawberry",
  "sugar",
  "tea",
  "tomato",
  "tortilla",
  "toor",
  "turkey",
  "turmeric",
  "urad",
  "vegetable",
  "walnut",
  "water",
  "chlieb",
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
  "chn",
  "gnd",
  "grn",
  "org",
  "ssg",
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
  "toastow",
  "whole",
  "wholesale",
];

const CANONICAL_NAME_RULES: Array<{ canonical: string; pattern: RegExp }> = [
  { canonical: "almond", pattern: /\balh?m?onds?\b|\balhonds?\b|\balmonds?\b/i },
  { canonical: "apple", pattern: /\bapples?\b/i },
  { canonical: "atta flour", pattern: /\batta\b|\bchapati\s+flou?r\b/i },
  { canonical: "avocado", pattern: /\bavos?\b|\bavocados?\b/i },
  { canonical: "banana", pattern: /\bbanan[ary]s?\b|\bbananas?\b|\bbnana\b|\bbanany\b/i },
  { canonical: "bacon", pattern: /\bbacon\b/i },
  { canonical: "basmati rice", pattern: /\bbasmati\b/i },
  { canonical: "black pepper", pattern: /\bblack\s+pepper\b|\bpepper\s+powder\b/i },
  { canonical: "bread", pattern: /\bbread\b|\bbrd\b/i },
  { canonical: "broccoli", pattern: /\bbroccoli\b/i },
  { canonical: "buns", pattern: /\bbuns?\b/i },
  { canonical: "butter", pattern: /\bbutter\b/i },
  { canonical: "cabbage", pattern: /\bcabbages?\b/i },
  { canonical: "calzone", pattern: /\bcalzone\b/i },
  { canonical: "carrot", pattern: /\bcarrot[a-z]*\b|\bcarrots?\b/i },
  { canonical: "cereal", pattern: /\bcereal\b/i },
  { canonical: "chips", pattern: /\bchips?\b/i },
  { canonical: "coffee", pattern: /\bcoffee\b/i },
  { canonical: "cracker", pattern: /\bcrackers?\b/i },
  { canonical: "cream cheese", pattern: /\bcream\s+cheese\b/i },
  { canonical: "cheese", pattern: /\bcheese\b/i },
  { canonical: "chicken", pattern: /\bchicken\b|\bchkn\b|\bchk\b|\bchn\b/i },
  { canonical: "cilantro", pattern: /\bcilantro\b|\b[a-z]*g[il1]{0,2}antro[a-z]*\b/i },
  { canonical: "coconut milk", pattern: /\bcoconut\s+milk\b/i },
  { canonical: "coconut water", pattern: /\bcoconut\s+(water|watr|atr)\b/i },
  { canonical: "collard greens", pattern: /\bcollards?\b|\bcollard\s+greens?\b/i },
  { canonical: "corn", pattern: /\bcorn\b/i },
  { canonical: "croissant", pattern: /\bcroiss[a-z]*\b/i },
  { canonical: "cucumber", pattern: /\bcucumbers?\b/i },
  { canonical: "cumin", pattern: /\bcumin\b|\bjeera\b/i },
  { canonical: "dates", pattern: /\bdates?\b/i },
  { canonical: "toor dal", pattern: /\btoor\s+d[ae]l\b|\btuvar\s+d[ae]l\b|\btur\s+d[ae]l\b/i },
  { canonical: "urad dal", pattern: /\burad\s+d[ae]l\b/i },
  { canonical: "moong dal", pattern: /\bmoong\s+d[ae]l\b/i },
  { canonical: "dal", pattern: /\bd[ae]l\b|\blentils?\b/i },
  { canonical: "egg", pattern: /\beggs?\b/i },
  { canonical: "flour", pattern: /\bflour\b/i },
  { canonical: "ghee", pattern: /\bghee\b/i },
  { canonical: "grape", pattern: /\bgrapes?\b/i },
  { canonical: "ground beef", pattern: /\bground\s+beef\b|\bgnd\s+beef\b|\bgnd\s*b\b/i },
  { canonical: "gongura leaves", pattern: /\b(?:gongura|gon\s*gura|ngura)\s+leaves?\b/i },
  { canonical: "granola clusters", pattern: /\b[a-z]*clusters?\b/i },
  { canonical: "ham", pattern: /\bham\b/i },
  { canonical: "juice", pattern: /\bjuice\b/i },
  { canonical: "kiwi", pattern: /\bkiwi\b/i },
  { canonical: "lemon", pattern: /\blemons?\b/i },
  { canonical: "lettuce", pattern: /\blettuce\b/i },
  { canonical: "lime", pattern: /\blimes?\b/i },
  { canonical: "mango", pattern: /\bmangos?\b|\bmangoes\b/i },
  { canonical: "masala", pattern: /\bmasala\b|\bgaram\s+masala\b/i },
  { canonical: "mixed pepper", pattern: /\b(hixed|mixed)\s+peppers?\b|\bpeppers?\b/i },
  { canonical: "milk", pattern: /\bmilk\b/i },
  { canonical: "mineral water", pattern: /\bmiticka\b|\bminer(?:al)?\s+water\b/i },
  { canonical: "mint leaves", pattern: /\bmint\s+leaves?\b|\bmnt\s*leaves?\b|\bmntleaves\b/i },
  { canonical: "mushroom", pattern: /\bmushrooms?\b/i },
  { canonical: "noodles", pattern: /\bnoodles?\b|\bmaggi\b/i },
  { canonical: "andhra mixture", pattern: /\bandhra\s+mixture[a-z]*\b|\bmixtureirozhi\b/i },
  { canonical: "natures fruit", pattern: /\bnatures?\s*fru[i1]?t\b|\bfruit\b/i },
  { canonical: "onion", pattern: /\bonions?\b/i },
  { canonical: "orange", pattern: /\boranges?\b/i },
  { canonical: "apple", pattern: /\b(cosmic|cohic)\b/i },
  { canonical: "paneer", pattern: /\bpaneer\b/i },
  { canonical: "papad", pattern: /\bpapad\b|\bpappad\b|\bpapadam\b/i },
  { canonical: "pasta", pattern: /\bpasta\b/i },
  { canonical: "pickle", pattern: /\bpickle\b|\bachar\b/i },
  { canonical: "potato", pattern: /\bpotato(?:es)?s?\b/i },
  { canonical: "protein", pattern: /\bprotein\b/i },
  { canonical: "radish", pattern: /\bredkvicky\b|\bradishes?\b/i },
  { canonical: "raspberries", pattern: /\braspberries\b|\braspberry\b/i },
  { canonical: "rice", pattern: /\brice\b/i },
  { canonical: "rice", pattern: /\bsona\s+masoo?ri\b|\bidli\s+rice\b/i },
  { canonical: "salad dressing", pattern: /\bfrench\s+drsng\b|\bdressing\b/i },
  { canonical: "sausage", pattern: /\bsausages?\b|\bssg\b/i },
  { canonical: "salmon", pattern: /\bsalmon\b/i },
  { canonical: "spinach", pattern: /\bspinach\b/i },
  { canonical: "steak", pattern: /\bsteaks?\b|\bny\s+(?:strip|steak)\b/i },
  { canonical: "blueberries", pattern: /\bblueberries\b|\bblues\b|\bblue\b/i },
  { canonical: "strawberry", pattern: /\bstrawberries\b|\bstrawberry\b/i },
  { canonical: "strawberry", pattern: /\bjahody\b/i },
  { canonical: "sea salt", pattern: /\bsea\s*salt\b|\bseasalt\b/i },
  { canonical: "smores", pattern: /\bsmores\b|\bs'?mores\b/i },
  { canonical: "sour cream", pattern: /\bsour\s+cream\b/i },
  { canonical: "sugar", pattern: /\bsugar\b/i },
  { canonical: "tea", pattern: /\btea\b/i },
  { canonical: "tea", pattern: /\blipton\b/i },
  { canonical: "tomato", pattern: /\btomato(?:es)?s?\b/i },
  { canonical: "tortilla", pattern: /\btortillas?\b/i },
  { canonical: "turmeric", pattern: /\bturmeric\b|\bhaldi\b/i },
  { canonical: "bread", pattern: /\bchlieb\b/i },
  { canonical: "cereal", pattern: /\bchocapic\b/i },
  { canonical: "coffee", pattern: /\bespresso\w*\b|\bkava\b/i },
  { canonical: "cucumber", pattern: /\buhorka\b/i },
  { canonical: "raspberries", pattern: /\bmaliny\b/i },
  { canonical: "walnut", pattern: /\bwalnuts?\b/i },
  { canonical: "hot sauce", pattern: /\bcholula\b|\bhot\s+sauce\b/i },
  { canonical: "yogurt", pattern: /\byogurts?\b|\byog\b|\bcurd\b|\bdahi\b/i },
];

const UNIT_MAP: Record<string, string> = {
  ct: "count",
  count: "count",
  counts: "count",
  pc: "count",
  pcs: "count",
  ea: "count",
  each: "count",
  dz: "dozen",
  dozen: "dozen",
  poun: "lb",
  pound: "lb",
  pounds: "lb",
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
  "boxes|box|bags|bag|bottles|bottle|packs|pack|pk|cans|can|jars|jar|cups|cup|loaves|loaf|ct|count|counts|pcs|pc|ea|each|dz|dozen|poun|pound|pounds|oz|lb|lbs|g|gr|gram|grams|kg|ml|l|liter|liters|gal|gallon|gallons";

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

  const europeanContext = /\b(kaufland|lidl|datum|cas|blok|pokl)\b/i.test(text);
  const europeanNumericMatch = text.match(/\b(\d{1,2})[-.](\d{1,2})[-.](\d{2,4})\b/);
  if (europeanContext && europeanNumericMatch) {
    const year = normalizeYear(europeanNumericMatch[3]);
    if (year) {
      const date = toIsoDate(
        year,
        Number.parseInt(europeanNumericMatch[2], 10),
        Number.parseInt(europeanNumericMatch[1], 10)
      );
      if (date) return date;
    }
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

function extractPriceValues(line: string) {
  const normalized = line.replace(/,/g, ".");
  const matches = normalized.match(/\$?\d+\.\d{1,2}\s*[A-Z]?/g);
  if (!matches?.length) return [];

  return matches
    .map((match) => Number.parseFloat(match.replace("$", "").replace(/[^\d.]/g, "")))
    .filter((price) => !Number.isNaN(price));
}

export function detectReceiptTotal(ocrText: string): number | null {
  const lines = ocrText
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

  const candidates: Array<{ price: number; score: number; index: number }> = [];

  for (let index = 0; index < lines.length; index += 1) {
    const line = normalizeOcrLine(lines[index]).replace(/,/g, ".");
    const normalizedLine = normalize(line);

    if (
      !normalizedLine ||
      /\b(sub\s*total|subtotal|tax|fsa|change|items?\s+sold|hotovost|vratit|zaloha|zaokruhlenie)\b/i.test(normalizedLine)
    ) {
      continue;
    }

    const hasTotalCue = /\b(grand\s+total|total|amount\s+due|balance\s+due|amount|na\s+uhradu|celkom|spolu)\b/i.test(normalizedLine);
    if (!hasTotalCue) continue;

    let score = 0;
    if (/\b(amount\s+due|balance\s+due|grand\s+total|na\s+uhradu)\b/i.test(normalizedLine)) score = 130;
    else if (/\b(celkom|spolu)\b/i.test(normalizedLine)) score = 125;
    else if (/\bamount\b/i.test(normalizedLine)) score = 120;
    else if (/\btotal\b/i.test(normalizedLine)) score = 90;

    if (/\$/.test(line)) score += 6;

    const nextLine = lines[index + 1] ? normalizeOcrLine(lines[index + 1]).replace(/,/g, ".") : "";
    const prices = extractPriceValues(line);
    for (const price of prices) {
      candidates.push({
        price,
        score: price > 1000 ? score - 60 : score,
        index,
      });
    }

    const nextPrices = extractPriceValues(nextLine);
    if (prices.length === 0 && nextPrices.length > 0 && !/\b(tax|change|fsa)\b/i.test(normalize(nextLine))) {
      for (const price of nextPrices) {
        candidates.push({
          price,
          score: price > 1000 ? score - 70 : score - 8,
          index,
        });
      }
    }
  }

  candidates.sort((a, b) => b.score - a.score || b.index - a.index);
  return candidates[0]?.price ?? null;
}

function extractPrice(line: string): number | null {
  const prices = extractPriceValues(line);
  return prices.length > 0 ? prices[prices.length - 1] : null;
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
    .replace(/^(?:[\s[\]({|$#*.-]|\p{Sc})*(?:[A-Z]\s+)?\d{3,10}\s+/iu, "")
    .replace(/^[A-Z]\s+\d{3,10}\s+/i, "")
    .trim();
}

function extractQuantityAndUnit(line: string): { quantity: number | null; unit: string | null } {
  const looseWeight = extractLooseWeightQuantity(line);
  if (looseWeight) return looseWeight;

  const noisyGramQuantity = extractNoisyGramQuantity(line);
  if (noisyGramQuantity) return noisyGramQuantity;

  const eachCount = extractEachCount(line);
  if (eachCount !== null) {
    return {
      quantity: eachCount,
      unit: "count",
    };
  }

  const match = normalize(normalizeOcrLine(line)).match(
    new RegExp(`\\b(\\d+(?:\\.\\d+)?)\\s*(${UNIT_PATTERN}|l6|1b|ib|le|l8|0z|o2)\\b`)
  );
  if (!match) {
    const standaloneUnit = extractStandaloneUnit(line);
    if (standaloneUnit) return standaloneUnit;

    if (hasEachCue(line)) {
      return {
        quantity: 1,
        unit: "count",
      };
    }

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

  let qty = Number.parseFloat(match[1]);
  const unit = UNIT_MAP[match[2]] ?? normalizeOcrUnit(match[2]);
  if (unit === "kg" && !match[1].includes(".") && qty > 20) {
    qty = qty / 1000;
  }

  return {
    quantity: Number.isNaN(qty) ? null : qty,
    unit,
  };
}

function extractNoisyGramQuantity(line: string): { quantity: number; unit: string } | null {
  const normalizedLine = normalizeOcrLine(line);
  const match = normalizedLine.match(/\b([1-9]\d{1,3})6\b/i);
  if (!match || !/\b(each|eachy|eacn|esch|escn|mixture|mix|salt|flour|rice)\b/i.test(normalizedLine)) {
    return null;
  }

  const quantity = Number.parseInt(match[1], 10);
  if (Number.isNaN(quantity)) return null;

  return { quantity, unit: "g" };
}

function extractStandaloneUnit(line: string): { quantity: number; unit: string } | null {
  const normalizedLine = normalize(normalizeOcrLine(line));
  const match = normalizedLine.match(
    /\b(dz|dozen|pk|pack|packs|bag|bags|box|boxes|loaf|loaves|bottle|bottles|can|cans|jar|jars)\b/i
  );
  if (!match) return null;

  const unit = UNIT_MAP[match[1].toLowerCase()] ?? normalizeOcrUnit(match[1]);
  return { quantity: 1, unit };
}

function extractLooseWeightQuantity(line: string): { quantity: number; unit: string } | null {
  const normalizedLine = normalizeOcrLine(line);
  const match = normalizedLine.match(
    /\b(\d+(?:\.\d+)?)\s*(lb|lbs|l6|1b|ib|le|l8|poun|pound|pounds)\b/i
  );
  if (!match) {
    return extractNoisyPoundQuantity(normalizedLine);
  }

  let quantity = Number.parseFloat(match[1]);
  if (Number.isNaN(quantity)) return null;

  const unit = normalizeOcrUnit(match[2]);
  const unitText = match[2].toLowerCase();
  const rawQuantity = match[1];

  if (["poun", "pound", "pounds"].includes(unitText) && !rawQuantity.includes(".") && quantity >= 10) {
    quantity = quantity / 100;
  }

  return { quantity, unit };
}

function extractNoisyPoundQuantity(line: string): { quantity: number; unit: string } | null {
  if (!/\b(gura|leaves|tomato|round|\/\s*lb|poun|pound|pounds)\b/i.test(line)) {
    return null;
  }

  const noisyWeightMatch = line.match(/\b(?:\d\s+)?(\d{3})[a-z0-9\s]{0,8}@\s*\$?\d{1,2}(?:[.,]?\d{0,2})?/i);
  if (!noisyWeightMatch) return null;

  const quantity = Number.parseFloat(`0.${noisyWeightMatch[1]}`);
  if (Number.isNaN(quantity)) return null;

  return { quantity, unit: "lb" };
}

function hasEachCue(line: string) {
  const normalizedLine = normalizeOcrLine(line);
  return (
    /\b(?:ea|each|eachy|eacn|esch|escn)\??\b/i.test(normalizedLine) ||
    /\([^)]*each[^)]*\)/i.test(normalizedLine) ||
    /\b[a-z]{4,}ea\b/i.test(normalizedLine) ||
    /\b[a-z]?\d{1,2}\s*(?:each|eachy|eacn|esch|escn)\b/i.test(normalizedLine)
  );
}

function extractEachCount(line: string) {
  const normalizedLine = normalizeOcrLine(line);
  const patterns = [
    /\b([2-9]\d?)\s*(?:ea|each|eachy|eacn|esch|escn)\b/i,
    /\b[a-z]([2-9]\d?)\s*(?:ea|each|eachy|eacn|esch|escn)\b/i,
    /\b(?:ea|each|eachy|eacn|esch|escn)\b[^0-9\n]{0,18}([2-9]\d?)\b/i,
  ];

  for (const pattern of patterns) {
    const match = normalizedLine.match(pattern);
    if (!match) continue;

    const quantity = Number.parseInt(match[1], 10);
    if (!Number.isNaN(quantity)) return quantity;
  }

  return null;
}

function extractMultiBuyCount(line: string) {
  const normalizedLine = normalizeOcrLine(line);
  const patterns = [
    /\bqty\s*[:#]?\s*([2-9]\d?)\b/i,
    /\b([2-9]\d?)\s*@\s*\$?\d+\.\d{1,2}\b/i,
    /\b([2-9]\d?)\s+\d{3,10}\s*[a-z]?\s*\d?\s*@/i,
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
  if (["l6", "1b", "ib", "le", "l8", "poun", "pound", "pounds"].includes(normalizedUnit)) return "lb";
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
    .replace(/\b(lb|lbs|l6|1b|ib|le|l8|oz|0z|o2|ct|count|counts|ea|each|dz|dozen)\b/gi, " ")
    .replace(/^\d{1,2}\s+(?=[A-Za-z])/, " ")
    .replace(/^(?:[\s[\]({|$#*.-]|\p{Sc})*(?:[A-Z]\s+)?\d{3,10}\s+/iu, " ")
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

function isWeakParsedGroceryItem(
  name: string,
  originalLine: string,
  quantity: number | null,
  unit: string | null,
  price: number | null
) {
  const normalizedName = normalize(name);
  const normalizedLine = normalize(normalizeOcrLine(originalLine));
  const hasStructuredEvidence = price !== null || (quantity !== null && unit !== null);

  if (/\bleaves?\b/i.test(normalizedName) && !/^(mint leaves|gongura leaves)$/.test(normalizedName)) {
    return true;
  }

  if (normalizedName === "salt" && !hasStructuredEvidence && !/\b(sea|iodized|tata)\b/i.test(normalizedLine)) {
    return true;
  }

  return false;
}

function isQuantityContinuationLine(line: string) {
  const normalizedLine = normalizeOcrLine(line);
  const normalizedText = normalize(normalizedLine);

  if (!normalizedText) return false;
  if (isStopLine(normalizedLine)) return false;
  if (hasGroceryEvidence(cleanName(normalizedLine), normalizedLine, extractPrice(normalizedLine))) {
    return false;
  }
  if (extractLooseWeightQuantity(normalizedLine)) return true;
  if (/\b([2-9]\d?)\s+\d{3,10}\s*[a-z]?\s*\d?\s*@/i.test(normalizedLine)) return true;
  if (/^\d{3,10}\s*\([^)]*each[^)]*\)/i.test(normalizedLine)) return true;
  if (/\b(?:ea|each|eachy|eacn|esch|escn)\??\b/i.test(normalizedLine) && !hasGroceryEvidence(cleanName(normalizedLine), normalizedLine, extractPrice(normalizedLine))) {
    return true;
  }

  const alphaCount = (normalizedText.match(/[a-z]/g) ?? []).length;
  const digitCount = (normalizedText.match(/\d/g) ?? []).length;
  return alphaCount <= 6 && digitCount >= 2 && (extractPrice(normalizedLine) !== null || hasEachCue(normalizedLine));
}

function buildReceiptLineContext(lines: string[], index: number) {
  const context = [lines[index]];

  for (let offset = 1; offset <= 2; offset += 1) {
    const nextLine = lines[index + offset];
    if (!nextLine || !isQuantityContinuationLine(nextLine)) break;
    context.push(nextLine);
  }

  return context.join(" ");
}

export function parseReceiptText(ocrText: string): ParsedReceiptItem[] {
  const lines = ocrText
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

  const kept: ParsedReceiptItem[] = [];
  const byGroceryLine = new Map<string, ParsedReceiptItem>();

  for (let index = 0; index < lines.length; index += 1) {
    const originalLine = lines[index];
    if (isStopLine(originalLine)) break;
    if (isExcludedLine(originalLine)) continue;

    const contextLine = buildReceiptLineContext(lines, index);
    const withoutSku = normalizeOcrLine(stripLeadingSku(originalLine));
    const contextWithoutSku = normalizeOcrLine(stripLeadingSku(contextLine));
    const line_price = extractPrice(contextWithoutSku);
    const extracted = extractQuantityAndUnit(contextWithoutSku);
    const quantity = extracted.quantity;
    const unit = extracted.unit;
    const normalized_name = cleanName(withoutSku);

    if (!hasGroceryEvidence(normalized_name, contextLine, line_price)) continue;
    if (isWeakParsedGroceryItem(normalized_name, contextLine, quantity, unit, line_price)) continue;

    const key = `${normalized_name}|${unit}|${line_price ?? ""}`;
    const existing = byGroceryLine.get(key);

    if (existing) {
      existing.quantity = (existing.quantity ?? 1) + (quantity ?? 1);
      existing.unit = existing.unit ?? unit ?? "count";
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
