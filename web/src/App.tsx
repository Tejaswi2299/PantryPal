import { useEffect, useMemo, useState, type ReactNode } from "react";
import Tesseract from "tesseract.js";
import { supabase } from "./lib/supabase";
import { extractReceiptWithGemini, getReceiptImageHash } from "./lib/aiReceiptExtractor";
import {
  detectReceiptDate,
  detectReceiptStore,
  detectReceiptTotal,
  parseReceiptText,
  type ParsedReceiptItem,
} from "./lib/receiptParser";

type AuthMode = "signin" | "signup";
type Page = "home" | "freshness" | "storage" | "categories" | "receipts" | "history" | "settings";

type PantryLot = {
  id: string;
  display_name: string;
  source_store: string | null;
  purchased_at: string | null;
  quantity_original: number | null;
  quantity_unit: string | null;
  estimated_remaining_pct: number | null;
  freshness_state: "fresh" | "expiring_soon" | "needs_review";
  storage_type: "shelf" | "refrigerated" | "frozen" | null;
  category: string | null;
};

type ReceiptRecord = {
  id: string;
  source_store: string | null;
  image_path: string | null;
  image_hash: string | null;
  purchase_date: string | null;
  total_amount: number | null;
  created_at: string;
  ocr_text: string | null;
};

type ParsedReceiptItemRecord = {
  id: string;
  receipt_id: string;
  raw_name: string;
  normalized_name: string | null;
  quantity: number | null;
  unit: string | null;
  line_price: number | null;
  category?: string | null;
  storage_type?: "shelf" | "refrigerated" | "frozen" | null;
  freshness_state?: "fresh" | "expiring_soon" | "needs_review" | null;
  ai_confidence?: number | null;
};

type ProductReference = {
  id: string;
  canonical_name: string;
  category: string | null;
  default_storage_type: "shelf" | "refrigerated" | "frozen" | null;
  freshness_min_days: number | null;
  freshness_max_days: number | null;
};

const navItems: { key: Page; label: string; icon: string }[] = [
  { key: "home", label: "Dashboard", icon: "D" },
  { key: "freshness", label: "Freshness", icon: "F" },
  { key: "storage", label: "Storage", icon: "S" },
  { key: "categories", label: "Categories", icon: "C" },
  { key: "receipts", label: "Receipts & Sync", icon: "R" },
  { key: "history", label: "History", icon: "H" },
  { key: "settings", label: "Settings", icon: "A" },
];

const freshnessConfig = {
  fresh: { label: "Fresh", dot: "#16a34a", bg: "#f0fdf4", text: "#166534", border: "#bbf7d0" },
  expiring_soon: { label: "Use Soon", dot: "#d97706", bg: "#fffbeb", text: "#92400e", border: "#fde68a" },
  needs_review: { label: "Check Freshness", dot: "#7c3aed", bg: "#f5f3ff", text: "#5b21b6", border: "#ddd6fe" },
};

const storageConfig = {
  shelf: { label: "Shelf", icon: "Shelf" },
  refrigerated: { label: "Refrigerated", icon: "Cold" },
  frozen: { label: "Frozen", icon: "Frozen" },
  unassigned: { label: "Unassigned", icon: "Unassigned" },
};

type PantryCategoryKey =
  | "fruits"
  | "vegetables"
  | "snacks"
  | "dairy"
  | "proteins"
  | "grains"
  | "beverages"
  | "pantry"
  | "other";

const categoryConfig: Array<{ key: PantryCategoryKey; title: string; words: string[] }> = [
  {
    key: "fruits",
    title: "🍎 Fruits",
    words: ["apple", "banana", "berry", "blueberries", "raspberries", "kiwi", "mango", "orange", "lemon", "lime", "dates", "fruit"],
  },
  {
    key: "vegetables",
    title: "🥕 Vegetables",
    words: ["spinach", "carrot", "pepper", "lettuce", "broccoli", "onion", "tomato", "potato", "cabbage", "cucumber", "mushroom", "collard", "radish", "corn", "cilantro", "mint", "gongura", "vegetable"],
  },
  {
    key: "snacks",
    title: "🥨 Snacks",
    words: ["clusters", "granola", "chips", "cracker", "cookie", "snack", "smores", "nuts", "almond", "walnut", "peanut", "mixture", "papad"],
  },
  {
    key: "dairy",
    title: "🥛 Dairy",
    words: ["milk", "cheese", "yogurt", "butter", "cream", "paneer", "curd", "dahi"],
  },
  {
    key: "proteins",
    title: "🍗 Proteins",
    words: ["protein", "chicken", "beef", "pork", "salmon", "fish", "egg", "turkey", "meat", "dal", "lentil", "beans"],
  },
  {
    key: "grains",
    title: "🍞 Grains & Bakery",
    words: ["bread", "croissant", "tortilla", "rice", "pasta", "flour", "atta", "oat", "cereal", "calzone", "noodles"],
  },
  {
    key: "beverages",
    title: "🥥 Beverages",
    words: ["water", "juice", "coffee", "tea", "coconut water", "mineral water"],
  },
  {
    key: "pantry",
    title: "🧂 Pantry & Condiments",
    words: ["salt", "sugar", "sauce", "ghee", "masala", "turmeric", "cumin", "pickle", "spice"],
  },
  {
    key: "other",
    title: "📋 Other",
    words: [],
  },
];

function categorizePantryItem(item: PantryLot): PantryCategoryKey {
  const name = item.display_name.toLowerCase();
  const match = categoryConfig.find(
    (category) => category.key !== "other" && category.words.some((word) => name.includes(word))
  );

  if (match) return match.key;

  const category = item.category?.toLowerCase();
  if (category === "dairy") return "dairy";
  if (["meat", "seafood"].includes(category ?? "")) return "proteins";
  if (category === "bakery") return "grains";
  if (category === "beverage") return "beverages";
  if (category === "pantry") return "pantry";
  if (category === "frozen") return "other";

  return "other";
}

function SummaryCard({
  title,
  value,
  subtitle,
  accent,
  icon,
}: {
  title: string;
  value: string;
  subtitle: string;
  accent: string;
  icon: string;
}) {
  return (
    <div
      style={{
        background: "#fff",
        border: "1px solid #e5e7eb",
        borderRadius: "8px",
        padding: "18px 20px",
        boxShadow: "0 1px 2px rgba(15,23,42,0.04)",
        position: "relative",
        overflow: "hidden",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px" }}>
        <span
          style={{
            width: "8px",
            height: "34px",
            borderRadius: "999px",
            background: accent,
            display: "inline-block",
          }}
        />
        <span style={{ color: "#64748b", fontSize: "12px", fontWeight: 700 }}>{icon}</span>
      </div>
      <p
        style={{
          fontSize: "11px",
          fontWeight: 700,
          letterSpacing: "0.08em",
          textTransform: "uppercase",
          color: "#64748b",
          marginTop: "16px",
        }}
      >
        {title}
      </p>
      <p
        style={{
          fontSize: "38px",
          fontWeight: 800,
          color: "#0f172a",
          lineHeight: 1,
          marginTop: "8px",
        }}
      >
        {value}
      </p>
      <p style={{ fontSize: "12px", color: "#64748b", marginTop: "8px" }}>{subtitle}</p>
    </div>
  );
}

function SectionCard({
  title,
  children,
  action,
}: {
  title: string;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div
      style={{
        background: "#fff",
        border: "1px solid #e5e7eb",
        borderRadius: "8px",
        padding: "20px",
        boxShadow: "0 1px 2px rgba(15,23,42,0.04)",
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          marginBottom: "16px",
        }}
      >
        <h2
          style={{
            fontSize: "13px",
            fontWeight: 800,
            color: "#0f172a",
            letterSpacing: "0.02em",
            textTransform: "uppercase",
          }}
        >
          {title}
        </h2>
        {action}
      </div>
      {children}
    </div>
  );
}

function FreshnessTag({ state }: { state: PantryLot["freshness_state"] }) {
  const cfg = freshnessConfig[state];
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: "5px",
        fontSize: "11px",
        fontWeight: 800,
        padding: "3px 8px",
        background: cfg.bg,
        color: cfg.text,
        border: `1px solid ${cfg.border}`,
        borderRadius: "999px",
      }}
    >
      <span
        style={{
          width: "6px",
          height: "6px",
          borderRadius: "50%",
          background: cfg.dot,
          display: "inline-block",
        }}
      />
      {cfg.label}
    </span>
  );
}

function PantryItemList({ items }: { items: PantryLot[] }) {
  if (items.length === 0) {
    return (
      <div
        style={{
          textAlign: "center",
          padding: "28px 16px",
          color: "#94a3b8",
          fontSize: "13px",
          border: "1px dashed #cbd5e1",
          borderRadius: "8px",
          background: "#f8fafc",
        }}
      >
        No items yet
      </div>
    );
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
      {items.map((item) => {
        const storageCfg = storageConfig[
          (item.storage_type ?? "unassigned") as keyof typeof storageConfig
        ];
        return (
          <div
            key={item.id}
            style={{
              background: "#fff",
              border: "1px solid #e5e7eb",
              borderRadius: "8px",
              padding: "14px",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: "12px",
            }}
          >
            <div style={{ flex: 1, minWidth: 0 }}>
              <div
                style={{
                  fontWeight: 600,
                  color: "#0f172a",
                  fontSize: "14px",
                  whiteSpace: "nowrap",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                }}
              >
                {item.display_name}
              </div>
              {item.source_store && (
                <div
                  style={{
                    marginTop: "6px",
                    display: "inline-flex",
                    alignItems: "center",
                    width: "fit-content",
                    fontSize: "11px",
                    color: "#334155",
                    background: "#f8fafc",
                    border: "1px solid #e2e8f0",
                    borderRadius: "999px",
                    padding: "2px 8px",
                    fontWeight: 700,
                  }}
                >
                  {item.source_store}
                </div>
              )}
              <div
                style={{
                  marginTop: "4px",
                  display: "flex",
                  alignItems: "center",
                  gap: "8px",
                  flexWrap: "wrap",
                }}
              >
                <span style={{ fontSize: "11px", color: "#6b7280" }}>
                  {storageCfg.label}
                </span>
              </div>
            </div>
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                alignItems: "flex-end",
                gap: "6px",
                flexShrink: 0,
              }}
            >
              <FreshnessTag state={item.freshness_state} />
              {item.quantity_original != null && (
                <span style={{ fontSize: "11px", color: "#9ca3af" }}>
                  {item.quantity_original} {item.quantity_unit ?? ""}
                </span>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function PageHeader({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle: string;
  action?: ReactNode;
}) {
  return (
    <div
      style={{
        marginBottom: "24px",
        display: "flex",
        justifyContent: "space-between",
        alignItems: "flex-start",
        gap: "16px",
      }}
    >
      <div>
        <h1
          style={{
            fontSize: "26px",
            fontWeight: 800,
            color: "#0f172a",
            letterSpacing: "-0.01em",
            lineHeight: 1.1,
          }}
        >
          {title}
        </h1>
        <p style={{ marginTop: "6px", color: "#64748b", fontSize: "14px" }}>{subtitle}</p>
      </div>
      {action}
    </div>
  );
}

function PrimaryButton({
  onClick,
  disabled,
  children,
}: {
  onClick: () => void;
  disabled?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      style={{
        background: disabled ? "#d1d5db" : "linear-gradient(135deg, #15803d, #166534)",
        color: "#fff",
        border: "none",
        borderRadius: "8px",
        padding: "11px 18px",
        fontSize: "13px",
        fontWeight: 800,
        cursor: disabled ? "not-allowed" : "pointer",
        transition: "opacity 0.15s, transform 0.15s",
        boxShadow: disabled ? "none" : "0 1px 2px rgba(15,23,42,0.12)",
        letterSpacing: "0.01em",
      }}
      onMouseEnter={(e) => {
        if (!disabled) (e.currentTarget as HTMLButtonElement).style.opacity = "0.9";
      }}
      onMouseLeave={(e) => {
        (e.currentTarget as HTMLButtonElement).style.opacity = "1";
      }}
    >
      {children}
    </button>
  );
}

function normalizeProductText(value: string) {
  return value.toLowerCase().replace(/[^\w\s-]/g, " ").replace(/\s+/g, " ").trim();
}

function toTitleCase(value: string) {
  return value.replace(/\w\S*/g, (txt) => txt[0].toUpperCase() + txt.slice(1).toLowerCase());
}

function formatSignatureNumber(value: number | null | undefined) {
  if (value == null) return "";
  const numericValue = Number(value);
  return Number.isNaN(numericValue) ? "" : numericValue.toFixed(2);
}

function getParsedItemSignature(
  item: Pick<ParsedReceiptItemRecord, "normalized_name" | "quantity" | "unit" | "line_price">
) {
  return [
    normalizeProductText(item.normalized_name ?? ""),
    formatSignatureNumber(item.quantity),
    normalizeProductText(item.unit ?? ""),
    formatSignatureNumber(item.line_price),
  ].join("|");
}

function getParsedItemsSignature(
  items: Array<Pick<ParsedReceiptItemRecord, "normalized_name" | "quantity" | "unit" | "line_price">>
) {
  return items.map(getParsedItemSignature).filter(Boolean).sort().join("||");
}

function getPantryLotDedupeKey(item: PantryLot) {
  return [
    normalizeProductText(item.display_name),
    normalizeProductText(item.source_store ?? ""),
    item.purchased_at ?? "",
    formatSignatureNumber(item.quantity_original),
    normalizeProductText(item.quantity_unit ?? ""),
    item.storage_type ?? "",
    item.freshness_state,
  ].join("|");
}

function dedupePantryLots(items: PantryLot[]) {
  const seen = new Set<string>();
  const deduped: PantryLot[] = [];

  for (const item of items) {
    const key = getPantryLotDedupeKey(item);
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push(item);
  }

  return deduped;
}

type PantryLotRow = Omit<PantryLot, "category"> & {
  category?: string | null;
  products_reference?: { category: string | null } | Array<{ category: string | null }> | null;
};

function normalizePantryLotRows(rows: PantryLotRow[]) {
  return rows.map((row) => {
    const { products_reference: productReferenceData, ...pantryLot } = row;
    const productReference = Array.isArray(productReferenceData)
      ? productReferenceData[0]
      : productReferenceData;

    return {
      ...pantryLot,
      category: row.category ?? productReference?.category ?? null,
    };
  }) as PantryLot[];
}

function getReceiptOcrRetryKey(receiptId: string) {
  return `pantrypal:ocr-retry:${OCR_RETRY_VERSION}:${receiptId}`;
}

function shouldRetryReceiptOcr(receipt: ReceiptRecord, items: ParsedReceiptItemRecord[]) {
  if (!receipt.image_path || !receipt.ocr_text?.trim()) return false;
  if (items.length === 0) return false;
  if (receipt.source_store === "Manual Upload") return true;
  if (receipt.total_amount === null || receipt.total_amount === undefined) return true;
  return items.length < 4;
}

function findMatchingProduct(itemName: string, products: ProductReference[]): ProductReference | null {
  const normalizedItem = normalizeProductText(itemName);

  let match =
    products.find(
      (product) => normalizeProductText(product.canonical_name) === normalizedItem
    ) ?? null;
  if (match) return match;

  match =
    products.find((product) =>
      normalizedItem.includes(normalizeProductText(product.canonical_name))
    ) ?? null;
  if (match) return match;

  match =
    products.find((product) =>
      normalizeProductText(product.canonical_name).includes(normalizedItem)
    ) ?? null;

  return match;
}

function daysSincePurchase(purchasedAt: string) {
  const purchased = new Date(`${purchasedAt}T00:00:00`);
  const today = new Date();
  const todayStart = new Date(today.getFullYear(), today.getMonth(), today.getDate());

  return Math.max(
    0,
    Math.floor((todayStart.getTime() - purchased.getTime()) / (1000 * 60 * 60 * 24))
  );
}

function getFreshnessState(
  matchedProduct: ProductReference | null,
  purchasedAt: string
): PantryLot["freshness_state"] {
  if (!matchedProduct?.freshness_max_days) return "needs_review";

  const daysOld = daysSincePurchase(purchasedAt);
  const daysLeft = matchedProduct.freshness_max_days - daysOld;
  const reviewWindow = Math.max(2, Math.ceil(matchedProduct.freshness_max_days * 0.25));

  if (daysLeft < 0) return "needs_review";
  if (daysLeft <= reviewWindow) return "expiring_soon";

  return "fresh";
}

function normalizeStorageTypeValue(value: unknown): PantryLot["storage_type"] {
  return value === "shelf" || value === "refrigerated" || value === "frozen" ? value : null;
}

function normalizeFreshnessStateValue(value: unknown): PantryLot["freshness_state"] | null {
  return value === "fresh" || value === "expiring_soon" || value === "needs_review"
    ? value
    : null;
}

type ReceiptOcrCandidate = {
  label: string;
  image: Blob | File;
  psm: Tesseract.PSM;
};

type ReceiptOcrQuality = "high" | "medium" | "low";

type ReceiptOcrResult = {
  label: string;
  text: string;
  score: number;
  confidence: number;
  parsedItems: ParsedReceiptItem[];
  store: string | null;
  date: string | null;
  total: number | null;
};

type MergedParsedItem = {
  item: ParsedReceiptItem;
  supportCount: number;
  fromBestCandidate: boolean;
};

const activeReceiptOcrIds = new Set<string>();

const RECEIPT_SELECT =
  "id, source_store, image_path, image_hash, purchase_date, total_amount, created_at, ocr_text";
const RECEIPT_ITEM_SELECT =
  "id, receipt_id, raw_name, normalized_name, quantity, unit, line_price, category, storage_type, freshness_state, ai_confidence";

type ReceiptOcrSummary = {
  quality: ReceiptOcrQuality;
  confidenceScore: number;
  diagnostics: string[];
  bestCandidateLabel: string;
  bestCandidateConfidence: number;
};

type ReceiptRecognitionResult = {
  engine: "gemini" | "tesseract";
  engineLabel: string;
  text: string;
  parsedItems: ParsedReceiptItem[];
  summary: ReceiptOcrSummary;
  store: string | null;
  purchaseDate: string | null;
  totalAmount: number | null;
};

const OCR_RETRY_VERSION = "v4";

function analyzeReceiptOcrText(text: string) {
  const parsedItems = parseReceiptText(text);
  const store = detectReceiptStore(text);
  const date = detectReceiptDate(text);
  const total = detectReceiptTotal(text);
  const lineCount = text.split("\n").filter((line) => line.trim()).length;
  const grocerySignal = parsedItems.reduce((score, item) => {
    let itemScore = 14;
    if (item.quantity !== null) itemScore += 5;
    if (item.unit !== null) itemScore += 3;
    if (item.line_price !== null) itemScore += 2;
    return score + itemScore;
  }, 0);

  const metadataSignal = (store ? 45 : 0) + (date ? 12 : 0) + (total ? 8 : 0);
  const lineSignal = Math.min(lineCount, 30) * 0.5;

  return {
    score: grocerySignal + metadataSignal + lineSignal,
    parsedItems,
    store,
    date,
    total,
    lineCount,
  };
}

function canvasToPngBlob(canvas: HTMLCanvasElement) {
  return new Promise<Blob | null>((resolve) => {
    canvas.toBlob((blob) => resolve(blob), "image/png");
  });
}

async function renderReceiptImageVariant(
  imageSource: Blob | File,
  cropMode: "full" | "center-receipt" | "receipt-body" | "item-lines",
  toneMode: "plain" | "balanced" | "crisp" = "balanced"
): Promise<Blob | null> {
  if (typeof document === "undefined" || typeof createImageBitmap === "undefined") {
    return null;
  }

  try {
    const bitmap = await createImageBitmap(imageSource);
    const crop = (() => {
      if (cropMode === "center-receipt") {
        return {
          sx: Math.round(bitmap.width * 0.16),
          sy: Math.round(bitmap.height * 0.01),
          sw: Math.round(bitmap.width * 0.62),
          sh: Math.round(bitmap.height * 0.98),
        };
      }

      if (cropMode === "receipt-body") {
        return {
          sx: Math.round(bitmap.width * 0.13),
          sy: Math.round(bitmap.height * 0.16),
          sw: Math.round(bitmap.width * 0.72),
          sh: Math.round(bitmap.height * 0.78),
        };
      }

      if (cropMode === "item-lines") {
        return {
          sx: Math.round(bitmap.width * 0.11),
          sy: Math.round(bitmap.height * 0.42),
          sw: Math.round(bitmap.width * 0.75),
          sh: Math.round(bitmap.height * 0.36),
        };
      }

      return {
        sx: 0,
        sy: 0,
        sw: bitmap.width,
        sh: bitmap.height,
      };
    })();
    const longestSide = Math.max(crop.sw, crop.sh);
    const targetLongestSide =
      cropMode === "receipt-body" || cropMode === "item-lines"
        ? Math.max(2400, Math.min(longestSide * 3, 3200))
        : longestSide < 1800
          ? 1800
          : Math.min(longestSide, 2400);
    const scale = targetLongestSide / longestSide;
    const width = Math.max(1, Math.round(crop.sw * scale));
    const height = Math.max(1, Math.round(crop.sh * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;

    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return null;

    ctx.filter =
      toneMode === "plain"
        ? "contrast(1.05) brightness(1.02)"
        : toneMode === "crisp"
          ? "grayscale(1) contrast(1.65) brightness(1.12)"
          : "grayscale(1) contrast(1.35) brightness(1.06)";
    ctx.drawImage(bitmap, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, width, height);

    if (toneMode !== "plain") {
      const imageData = ctx.getImageData(0, 0, width, height);
      const { data } = imageData;
      for (let index = 0; index < data.length; index += 4) {
        const gray = data[index] * 0.299 + data[index + 1] * 0.587 + data[index + 2] * 0.114;
        const boosted =
          toneMode === "crisp"
            ? gray > 164
              ? Math.min(255, gray * 1.12)
              : Math.max(0, gray * 0.72)
            : gray > 178
              ? Math.min(255, gray * 1.08)
              : Math.max(0, gray * 0.88);
        data[index] = boosted;
        data[index + 1] = boosted;
        data[index + 2] = boosted;
      }
      ctx.putImageData(imageData, 0, 0);
    }

    return await canvasToPngBlob(canvas);
  } catch (error) {
    console.warn("Receipt image preprocessing skipped:", error);
    return null;
  }
}

async function createReceiptOcrCandidates(imageSource: Blob | File): Promise<ReceiptOcrCandidate[]> {
  const candidates: ReceiptOcrCandidate[] = [
    { label: "original-auto", image: imageSource, psm: Tesseract.PSM.AUTO },
  ];
  const receiptBodyImage = await renderReceiptImageVariant(imageSource, "receipt-body", "plain");
  const itemLinesImage = await renderReceiptImageVariant(imageSource, "item-lines", "plain");
  const centerReceiptImage = await renderReceiptImageVariant(imageSource, "center-receipt", "balanced");

  if (receiptBodyImage) {
    candidates.push({ label: "receipt-body-block", image: receiptBodyImage, psm: Tesseract.PSM.SINGLE_BLOCK });
    candidates.push({ label: "receipt-body-column", image: receiptBodyImage, psm: Tesseract.PSM.SINGLE_COLUMN });
  }

  if (itemLinesImage) {
    candidates.push({ label: "item-lines-block", image: itemLinesImage, psm: Tesseract.PSM.SINGLE_BLOCK });
  }

  if (centerReceiptImage) {
    candidates.push({ label: "center-receipt-auto", image: centerReceiptImage, psm: Tesseract.PSM.AUTO });
  }

  return candidates;
}

function parsedItemQuality(item: ParsedReceiptItem) {
  return (
    (item.quantity !== null ? 5 : 0) +
    (item.unit !== null ? 3 : 0) +
    (item.line_price !== null ? 2 : 0)
  );
}

function getMergedParsedItems(results: ReceiptOcrResult[], bestResult: ReceiptOcrResult): MergedParsedItem[] {
  const bestCandidateNames = new Set(bestResult.parsedItems.map((item) => item.normalized_name));
  const bestByName = new Map<
    string,
    { item: ParsedReceiptItem; quality: number; resultScore: number; candidateLabels: Set<string> }
  >();

  for (const result of results.sort((a, b) => b.score - a.score)) {
    for (const item of result.parsedItems) {
      const quality = parsedItemQuality(item);
      const current = bestByName.get(item.normalized_name);

      if (!current || quality > current.quality || (quality === current.quality && result.score > current.resultScore)) {
        const candidateLabels = current?.candidateLabels ?? new Set<string>();
        candidateLabels.add(result.label);
        bestByName.set(item.normalized_name, { item, quality, resultScore: result.score, candidateLabels });
      } else {
        current.candidateLabels.add(result.label);
      }
    }
  }

  return Array.from(bestByName.values())
    .filter(({ item, candidateLabels }) => {
      const fromBestCandidate = bestCandidateNames.has(item.normalized_name);
      const supportCount = candidateLabels.size;
      const hasStrongLineEvidence =
        item.line_price !== null || (item.quantity !== null && item.unit !== null);

      return fromBestCandidate || (supportCount >= 2 && hasStrongLineEvidence);
    })
    .map(({ item, candidateLabels }) => ({
      item,
      supportCount: candidateLabels.size,
      fromBestCandidate: bestCandidateNames.has(item.normalized_name),
    }));
}

function formatRecoveredOcrLine(item: ParsedReceiptItem) {
  return [
    item.normalized_name,
    item.quantity ?? "",
    item.unit ?? "",
    item.line_price ?? "",
  ]
    .filter((part) => String(part).trim().length > 0)
    .join(" ");
}

function mergeReceiptOcrText(primaryText: string, parsedItems: ParsedReceiptItem[]) {
  if (parsedItems.length === 0) return primaryText;

  const recoveryLines = [
    "",
    "Recovered grocery items:",
    ...parsedItems.map(formatRecoveredOcrLine),
  ];
  const lines = primaryText.split("\n");
  const footerIndex = lines.findIndex((line) =>
    /\b(sub\s*total|subtotal|tax|total|balance\s+due|approved|visa|amount|fsa|change|thank\s+you)\b/i.test(
      line
    )
  );

  if (footerIndex === -1) {
    return [...lines, ...recoveryLines].join("\n");
  }

  return [...lines.slice(0, footerIndex), ...recoveryLines, ...lines.slice(footerIndex)].join("\n");
}

function getReceiptOcrSummary(
  bestResult: ReceiptOcrResult,
  mergedText: string,
  parsedItems: ParsedReceiptItem[]
): ReceiptOcrSummary {
  const store = detectReceiptStore(mergedText);
  const date = detectReceiptDate(mergedText);
  const total = detectReceiptTotal(mergedText);
  const metadataCount = [store, date, total].filter(Boolean).length;
  const quantityItemCount = parsedItems.filter((item) => item.quantity !== null && item.unit !== null).length;
  const pricedItemCount = parsedItems.filter((item) => item.line_price !== null).length;
  const quantityCoverage = parsedItems.length === 0 ? 0 : quantityItemCount / parsedItems.length;
  const priceCoverage = parsedItems.length === 0 ? 0 : pricedItemCount / parsedItems.length;
  const confidenceScore = Math.round(
    Math.min(100, Math.max(0, bestResult.confidence * 0.35 + parsedItems.length * 7 + metadataCount * 9 + quantityCoverage * 20 + priceCoverage * 10))
  );
  let quality: ReceiptOcrQuality = "low";

  if (parsedItems.length >= 6 && metadataCount >= 2 && quantityCoverage >= 0.55 && confidenceScore >= 70) {
    quality = "high";
  } else if (parsedItems.length >= 3 && metadataCount >= 1 && confidenceScore >= 45) {
    quality = "medium";
  }

  const diagnostics: string[] = [];
  if (!store) diagnostics.push("Store was not confidently detected.");
  if (!date) diagnostics.push("Purchase date was not confidently detected.");
  if (parsedItems.length < 4) diagnostics.push("Only a few grocery lines were readable.");
  if (parsedItems.length > 0 && quantityCoverage < 0.5) diagnostics.push("Several item quantities need stronger receipt text.");
  if (bestResult.confidence < 45) diagnostics.push("The receipt image OCR confidence was low.");

  return {
    quality,
    confidenceScore,
    diagnostics,
    bestCandidateLabel: bestResult.label,
    bestCandidateConfidence: bestResult.confidence,
  };
}

function getOcrQualityLabel(quality: ReceiptOcrQuality) {
  if (quality === "high") return "High-confidence scan";
  if (quality === "medium") return "Medium-confidence scan";
  return "Low-confidence scan";
}

function formatAiReceiptText(extraction: Awaited<ReturnType<typeof extractReceiptWithGemini>>) {
  if (!extraction) return "";

  return [
    `AI receipt extraction: Gemini`,
    `Store: ${extraction.store_name ?? "Unknown"}`,
    `Purchase date: ${extraction.purchase_date ?? "Unknown"}`,
    `Receipt total: ${extraction.total_amount ?? "Unknown"}`,
    "",
    "AI grocery items:",
    ...extraction.items.map((item) =>
      [
        item.normalized_name,
        item.quantity ?? "",
        item.unit ?? "",
        item.line_price ?? "",
        `(raw: ${item.raw_name})`,
      ]
        .filter((part) => String(part).trim().length > 0)
        .join(" ")
    ),
    "",
    "AI raw JSON:",
    extraction.raw_text,
  ].join("\n");
}

function getAiReceiptSummary(
  confidence: number,
  parsedItems: ParsedReceiptItem[],
  diagnostics: string[]
): ReceiptOcrSummary {
  const quantityItemCount = parsedItems.filter((item) => item.quantity !== null && item.unit !== null).length;
  const quantityCoverage = parsedItems.length === 0 ? 0 : quantityItemCount / parsedItems.length;
  const confidenceScore = Math.round(Math.max(0, Math.min(100, confidence * 100)));
  let quality: ReceiptOcrQuality = "low";

  if (parsedItems.length >= 4 && quantityCoverage >= 0.5 && confidenceScore >= 75) {
    quality = "high";
  } else if (parsedItems.length >= 2 && confidenceScore >= 55) {
    quality = "medium";
  }

  return {
    quality,
    confidenceScore,
    diagnostics,
    bestCandidateLabel: "gemini",
    bestCandidateConfidence: confidenceScore,
  };
}

function getQuantityCoverage(parsedItems: ParsedReceiptItem[]) {
  if (parsedItems.length === 0) return 0;
  return parsedItems.filter((item) => item.quantity !== null && item.unit !== null).length / parsedItems.length;
}

function getPriceCoverage(parsedItems: ParsedReceiptItem[]) {
  if (parsedItems.length === 0) return 0;
  return parsedItems.filter((item) => item.line_price !== null).length / parsedItems.length;
}

function getReceiptMetadataCount(text: string) {
  return [detectReceiptStore(text), detectReceiptDate(text), detectReceiptTotal(text)].filter(Boolean).length;
}

function shouldSkipAiForStrongOcr(ocrReceipt: {
  text: string;
  parsedItems: ParsedReceiptItem[];
  summary: ReceiptOcrSummary;
}) {
  return (
    ocrReceipt.summary.quality === "high" &&
    ocrReceipt.summary.confidenceScore >= 72 &&
    ocrReceipt.parsedItems.length >= 5 &&
    getReceiptMetadataCount(ocrReceipt.text) >= 2 &&
    getQuantityCoverage(ocrReceipt.parsedItems) >= 0.55 &&
    getPriceCoverage(ocrReceipt.parsedItems) >= 0.6
  );
}

function scoreRecognitionCandidate(
  text: string,
  parsedItems: ParsedReceiptItem[],
  summary: ReceiptOcrSummary
) {
  return (
    parsedItems.length * 12 +
    getReceiptMetadataCount(text) * 10 +
    getQuantityCoverage(parsedItems) * 24 +
    getPriceCoverage(parsedItems) * 16 +
    summary.confidenceScore * 0.35
  );
}

function toTesseractRecognitionResult(
  ocrReceipt: Awaited<ReturnType<typeof recognizeReceipt>>,
  engineLabel = "Local OCR"
): ReceiptRecognitionResult {
  return {
    engine: "tesseract",
    engineLabel,
    text: ocrReceipt.text,
    parsedItems: ocrReceipt.parsedItems,
    summary: ocrReceipt.summary,
    store: detectReceiptStore(ocrReceipt.text),
    purchaseDate: detectReceiptDate(ocrReceipt.text),
    totalAmount: detectReceiptTotal(ocrReceipt.text),
  };
}

async function recognizeReceiptWithAiFallback(imageSource: Blob | File): Promise<ReceiptRecognitionResult> {
  const ocrReceipt = await recognizeReceipt(imageSource);

  if (shouldSkipAiForStrongOcr(ocrReceipt)) {
    return toTesseractRecognitionResult(ocrReceipt, "Local OCR (AI skipped)");
  }

  try {
    const aiExtraction = await extractReceiptWithGemini(imageSource);
    if (aiExtraction && aiExtraction.items.length > 0) {
      const aiText = formatAiReceiptText(aiExtraction);
      const aiSummary = getAiReceiptSummary(
        aiExtraction.confidence,
        aiExtraction.items,
        aiExtraction.diagnostics
      );
      const aiScore = scoreRecognitionCandidate(aiText, aiExtraction.items, aiSummary) + 8;
      const ocrScore = scoreRecognitionCandidate(
        ocrReceipt.text,
        ocrReceipt.parsedItems,
        ocrReceipt.summary
      );

      if (ocrReceipt.parsedItems.length > 0 && ocrScore > aiScore + 12) {
        return toTesseractRecognitionResult(ocrReceipt, "Local OCR");
      }

      return {
        engine: "gemini",
        engineLabel: "Gemini AI",
        text: aiText,
        parsedItems: aiExtraction.items,
        summary: aiSummary,
        store: aiExtraction.store_name,
        purchaseDate: aiExtraction.purchase_date,
        totalAmount: aiExtraction.total_amount,
      };
    }
  } catch (error) {
    console.warn("Gemini receipt extraction failed; using local OCR:", error);
  }

  return toTesseractRecognitionResult(ocrReceipt, "Local OCR");
}

async function recognizeReceipt(imageSource: Blob | File) {
  const candidates = await createReceiptOcrCandidates(imageSource);
  const worker = await Tesseract.createWorker("eng");
  const results: ReceiptOcrResult[] = [];

  try {
    for (const candidate of candidates) {
      await worker.setParameters({
        tessedit_pageseg_mode: candidate.psm,
        preserve_interword_spaces: "1",
        user_defined_dpi: "300",
      });

      const result = await worker.recognize(candidate.image);
      const candidateText = result.data.text?.trim() ?? "";
      const analysis = analyzeReceiptOcrText(candidateText);
      const rawConfidence = Number(result.data.confidence);
      const confidence = Number.isFinite(rawConfidence)
        ? Math.max(0, Math.min(100, rawConfidence))
        : 0;
      const candidateScore = analysis.score + confidence * 0.2;

      results.push({
        label: candidate.label,
        text: candidateText,
        score: candidateScore,
        confidence,
        parsedItems: analysis.parsedItems,
        store: analysis.store,
        date: analysis.date,
        total: analysis.total,
      });

      if (candidateScore >= 200 && analysis.parsedItems.length >= 8 && confidence >= 60) {
        break;
      }
    }
  } finally {
    await worker.terminate();
  }

  results.sort((a, b) => b.score - a.score);
  const bestResult =
    results[0] ?? {
      label: "none",
      text: "",
      score: 0,
      confidence: 0,
      parsedItems: [],
      store: null,
      date: null,
      total: null,
    };
  const mergedParsedItems = getMergedParsedItems(results, bestResult);
  const parsedItems = mergedParsedItems.map(({ item }) => item);
  const mergedText = mergeReceiptOcrText(bestResult.text, parsedItems);
  const summary = getReceiptOcrSummary(bestResult, mergedText, parsedItems);

  console.info(
    `Selected OCR candidate: ${bestResult.label} (${bestResult.score}); confidence ${bestResult.confidence}; recovered ${parsedItems.length} grocery item(s)`
  );

  return {
    text: mergedText,
    parsedItems: parsedItems.length > 0 ? parsedItems : bestResult.parsedItems,
    summary,
  };
}

export default function App() {
  const [mode, setMode] = useState<AuthMode>("signup");
  const [page, setPage] = useState<Page>("home");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmNewPassword, setConfirmNewPassword] = useState("");
  const [isPasswordRecovery, setIsPasswordRecovery] = useState(false);
  const [message, setMessage] = useState("Loading...");
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [userId, setUserId] = useState<string | null>(null);

  const [pantryLots, setPantryLots] = useState<PantryLot[]>([]);
  const [loadingPantry, setLoadingPantry] = useState(false);

  const [receipts, setReceipts] = useState<ReceiptRecord[]>([]);
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [receiptUploadMessage, setReceiptUploadMessage] = useState("");
  const [processingReceiptId, setProcessingReceiptId] = useState<string | null>(null);
  const [parsedItemsByReceipt, setParsedItemsByReceipt] = useState<
    Record<string, ParsedReceiptItemRecord[]>
  >({});

  useEffect(() => {
    async function loadSession() {
      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (session?.user) {
        setUserId(session.user.id);
        setUserEmail(session.user.email ?? null);
        setMessage("Signed in.");
      } else {
        setUserId(null);
        setUserEmail(null);
        setPantryLots([]);
        setReceipts([]);
        setParsedItemsByReceipt({});
        setMessage("Not signed in.");
      }
    }

    loadSession();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "PASSWORD_RECOVERY") {
        setIsPasswordRecovery(true);
        setMessage("Choose a new password.");
      }

      if (session?.user) {
        setUserId(session.user.id);
        setUserEmail(session.user.email ?? null);
        if (event !== "PASSWORD_RECOVERY") {
          setMessage("Signed in.");
        }
      } else {
        setUserId(null);
        setUserEmail(null);
        setPantryLots([]);
        setReceipts([]);
        setParsedItemsByReceipt({});
        setMessage("Not signed in.");
      }
    });

    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    async function loadPantry() {
      if (!userId) return;
      setLoadingPantry(true);

      const { data, error } = await supabase
        .from("pantry_lots")
        .select(
          "id, display_name, source_store, purchased_at, quantity_original, quantity_unit, estimated_remaining_pct, freshness_state, storage_type, products_reference(category)"
        )
        .is("archived_at", null)
        .order("created_at", { ascending: false });

      if (error) {
        setMessage(`Failed to load pantry data: ${error.message}`);
        setLoadingPantry(false);
        return;
      }

      const loadedPantryLots = dedupePantryLots(normalizePantryLotRows((data ?? []) as PantryLotRow[]));
      setPantryLots(await applyProductRulesToPantryLots(loadedPantryLots));
      setLoadingPantry(false);
    }

    loadPantry();
  }, [userId]);

  useEffect(() => {
    if (!userId) return;
    void loadReceipts(userId);
  }, [userId]);

  useEffect(() => {
    if (!userId || processingReceiptId) return;

    const pendingReceipt = receipts.find(
      (receipt) => receipt.image_path && !receipt.ocr_text?.trim()
    );

    if (pendingReceipt) {
      void runOcrAndParseForReceipt(pendingReceipt);
    }
  }, [userId, receipts, processingReceiptId]);

  async function ensureProfile(currentUserId: string, currentUserEmail: string | null) {
    const { error } = await supabase.from("profiles").upsert({
      id: currentUserId,
      email: currentUserEmail,
    });

    if (error) {
      console.error("Profile upsert failed:", error.message);
    }
  }

  async function handleAuth() {
    setMessage(mode === "signup" ? "Creating account..." : "Signing in...");

    if (mode === "signup") {
      const { data, error } = await supabase.auth.signUp({ email, password });

      if (error) {
        setMessage(`Signup failed: ${error.message}`);
        return;
      }

      if (data.user) {
        await ensureProfile(data.user.id, data.user.email ?? null);
      }

      setMessage("Signup successful.");
      return;
    }

    const { data, error } = await supabase.auth.signInWithPassword({ email, password });

    if (error) {
      setMessage(`Signin failed: ${error.message}`);
      return;
    }

    if (data.user) {
      await ensureProfile(data.user.id, data.user.email ?? null);
    }

    setMessage("Signed in successfully.");
  }

  async function handleForgotPassword() {
    const trimmedEmail = email.trim();

    if (!trimmedEmail) {
      setMessage("Enter your email first, then request a password reset.");
      return;
    }

    setMessage("Sending password reset email...");

    const { error } = await supabase.auth.resetPasswordForEmail(trimmedEmail, {
      redirectTo: window.location.origin,
    });

    if (error) {
      setMessage(`Password reset failed: ${error.message}`);
      return;
    }

    setMessage("Password reset email sent. Check your inbox.");
  }

  async function handleUpdatePassword() {
    if (newPassword.length < 6) {
      setMessage("Password must be at least 6 characters.");
      return;
    }

    if (newPassword !== confirmNewPassword) {
      setMessage("Passwords do not match.");
      return;
    }

    setMessage("Updating password...");

    const { error } = await supabase.auth.updateUser({ password: newPassword });

    if (error) {
      setMessage(`Password update failed: ${error.message}`);
      return;
    }

    setNewPassword("");
    setConfirmNewPassword("");
    setIsPasswordRecovery(false);
    setMode("signin");
    await supabase.auth.signOut();
    setMessage("Password updated. Sign in with your new password.");
  }

  async function handleSignOut() {
    await supabase.auth.signOut();
    setPage("home");
    setMessage("Signed out.");
  }

  async function handleResetPantry() {
    if (!userId) {
      setMessage("You must be signed in to reset the pantry.");
      return;
    }

    if (pantryLots.length === 0) {
      setMessage("Your pantry is already clear.");
      return;
    }

    const confirmed = window.confirm(
      "Reset Pantry clears all active pantry items from the Freshness and Storage dashboards. Continue?"
    );

    if (!confirmed) return;

    setMessage("Resetting pantry...");

    const { error } = await supabase
      .from("pantry_lots")
      .update({ archived_at: new Date().toISOString() })
      .eq("user_id", userId)
      .is("archived_at", null);

    if (error) {
      setMessage(`Reset pantry failed: ${error.message}`);
      return;
    }

    setPantryLots([]);
    setMessage("Pantry reset. Freshness and storage dashboards are clear.");
  }

  async function handleResetTestData() {
    if (!userId) {
      setMessage("You must be signed in to reset test data.");
      return;
    }

    if (pantryLots.length === 0 && receipts.length === 0) {
      setMessage("There is no receipt or pantry data to clear.");
      return;
    }

    const confirmed = window.confirm(
      "Reset Test Data clears uploaded receipts, parsed receipt items, and pantry dashboard items for this account. Continue?"
    );

    if (!confirmed) return;

    setMessage("Resetting test data...");
    setReceiptUploadMessage("");

    const imagePaths = receipts
      .map((receipt) => receipt.image_path)
      .filter((path): path is string => Boolean(path));

    if (imagePaths.length > 0) {
      const { error: storageError } = await supabase.storage.from("receipts").remove(imagePaths);
      if (storageError) {
        console.warn("Receipt image cleanup skipped:", storageError.message);
      }
    }

    const { error: pantryError } = await supabase
      .from("pantry_lots")
      .delete()
      .eq("user_id", userId);

    if (pantryError) {
      setMessage(`Reset test data failed: ${pantryError.message}`);
      return;
    }

    const { error: receiptsError } = await supabase
      .from("receipts")
      .delete()
      .eq("user_id", userId);

    if (receiptsError) {
      setMessage(`Reset test data failed: ${receiptsError.message}`);
      return;
    }

    const { error: syncJobsError } = await supabase.from("sync_jobs").delete().eq("user_id", userId);
    if (syncJobsError) {
      console.warn("Sync job cleanup skipped:", syncJobsError.message);
    }

    const { error: storeConnectionsError } = await supabase
      .from("store_connections")
      .delete()
      .eq("user_id", userId);
    if (storeConnectionsError) {
      console.warn("Store connection cleanup skipped:", storeConnectionsError.message);
    }

    setReceipts([]);
    setParsedItemsByReceipt({});
    setPantryLots([]);
    setMessage("Test data reset. Upload the receipt again to test from a clean state.");
  }

  async function loadReceiptItems(receiptId: string) {
    const { data, error } = await supabase
      .from("receipt_items")
      .select(RECEIPT_ITEM_SELECT)
      .eq("receipt_id", receiptId)
      .order("created_at", { ascending: true });

    if (error) {
      console.error("Failed to load receipt items:", error.message);
      return [];
    }

    const items = (data ?? []) as ParsedReceiptItemRecord[];
    setParsedItemsByReceipt((prev) => ({
      ...prev,
      [receiptId]: items,
    }));

    return items;
  }

  function updateParsedItemState(
    receiptId: string,
    itemId: string,
    patch: Partial<ParsedReceiptItemRecord>
  ) {
    setParsedItemsByReceipt((prev) => ({
      ...prev,
      [receiptId]: (prev[receiptId] ?? []).map((item) =>
        item.id === itemId ? { ...item, ...patch } : item
      ),
    }));
  }

  async function saveParsedItem(receiptId: string, itemId: string) {
    const item = parsedItemsByReceipt[receiptId]?.find((current) => current.id === itemId);
    if (!item) return;

    const { error } = await supabase
      .from("receipt_items")
      .update({
        normalized_name: item.normalized_name?.trim() || null,
        quantity: item.quantity,
        unit: item.unit?.trim() || null,
        line_price: item.line_price,
      })
      .eq("id", itemId)
      .eq("receipt_id", receiptId);

    if (error) {
      setReceiptUploadMessage(`Failed to save parsed item: ${error.message}`);
      return;
    }

    setReceiptUploadMessage("Parsed item updated.");
  }

  async function applyProductRulesToPantryLots(items: PantryLot[]) {
    if (!userId || items.length === 0) return items;

    const { data: products, error } = await supabase
      .from("products_reference")
      .select(
        "id, canonical_name, category, default_storage_type, freshness_min_days, freshness_max_days"
      );

    if (error) {
      console.warn("Failed to load product rules for pantry classification:", error.message);
      return items;
    }

    const productList = (products ?? []) as ProductReference[];
    const updates: Promise<unknown>[] = [];

    const classifiedItems = items.map((item) => {
      const matchedProduct = findMatchingProduct(item.display_name, productList);
      if (!matchedProduct) return item;

      const purchasedAt = item.purchased_at ?? new Date().toISOString().slice(0, 10);
      const storageType = matchedProduct.default_storage_type ?? item.storage_type;
      const freshnessState = getFreshnessState(matchedProduct, purchasedAt);
      const reviewReason =
        freshnessState === "needs_review"
          ? "Past expected storage timeline; review before using"
          : null;

      if (item.storage_type !== storageType || item.freshness_state !== freshnessState) {
        updates.push(
          (async () => {
            const { error: updateError } = await supabase
              .from("pantry_lots")
              .update({
                product_id: matchedProduct.id,
                storage_type: storageType,
                freshness_state: freshnessState,
                review_reason: reviewReason,
              })
              .eq("id", item.id)
              .eq("user_id", userId);

            if (updateError) {
              console.warn("Failed to apply product rules to pantry lot:", updateError.message);
            }
          })()
        );
      }

      return {
        ...item,
        category: matchedProduct.category,
        storage_type: storageType,
        freshness_state: freshnessState,
      };
    });

    await Promise.all(updates);
    return classifiedItems;
  }

  async function findDuplicateImportedReceipt(
    currentReceiptId: string,
    purchaseDate: string,
    parsedItems: ParsedReceiptItem[]
  ) {
    if (!userId || parsedItems.length === 0) return null;

    const currentSignature = getParsedItemsSignature(parsedItems);
    if (!currentSignature) return null;

    const { data, error } = await supabase
      .from("receipts")
      .select("id, receipt_items(id, receipt_id, raw_name, normalized_name, quantity, unit, line_price)")
      .eq("user_id", userId)
      .eq("purchase_date", purchaseDate)
      .neq("id", currentReceiptId)
      .limit(20);

    if (error) {
      console.warn("Duplicate receipt check failed:", error.message);
      return null;
    }

    for (const candidate of data ?? []) {
      const candidateItems = (candidate.receipt_items ?? []) as ParsedReceiptItemRecord[];
      if (candidateItems.length === 0) continue;
      if (getParsedItemsSignature(candidateItems) === currentSignature) {
        return candidate.id as string;
      }
    }

    return null;
  }

  async function createPantryLotsFromReceiptItems(
    receipt: ReceiptRecord,
    receiptItems: ParsedReceiptItemRecord[]
  ) {
    if (!userId || receiptItems.length === 0) return { count: 0, error: null as string | null };

    const { data: products, error: productsError } = await supabase
      .from("products_reference")
      .select(
        "id, canonical_name, category, default_storage_type, freshness_min_days, freshness_max_days"
      );

    if (productsError) {
      return { count: 0, error: productsError.message };
    }

    const productList = (products ?? []) as ProductReference[];

    const rows = receiptItems.map((item) => {
      const baseName = item.normalized_name?.trim() || item.raw_name.trim();
      const matchedProduct = findMatchingProduct(baseName, productList);
      const purchasedAt = receipt.purchase_date ?? new Date().toISOString().slice(0, 10);
      const aiFreshnessState = normalizeFreshnessStateValue(item.freshness_state);
      const aiStorageType = normalizeStorageTypeValue(item.storage_type);
      const freshnessState = matchedProduct
        ? getFreshnessState(matchedProduct, purchasedAt)
        : aiFreshnessState ?? "needs_review";
      const storageType = matchedProduct?.default_storage_type ?? aiStorageType;
      const reviewReason =
        freshnessState === "needs_review"
          ? matchedProduct
            ? "Past expected storage timeline; review before using"
            : item.ai_confidence !== null && item.ai_confidence !== undefined && item.ai_confidence < 0.65
              ? "AI item classification confidence was low"
              : "No matching product reference rule found"
          : null;

      return {
        user_id: userId,
        product_id: matchedProduct?.id ?? null,
        receipt_item_id: item.id,
        display_name: toTitleCase(matchedProduct?.canonical_name ?? baseName),
        source_type: "receipt" as const,
        source_store: receipt.source_store ?? "Manual Upload",
        receipt_id: receipt.id,
        purchased_at: purchasedAt,
        quantity_original: item.quantity,
        quantity_unit: item.unit,
        estimated_remaining_pct: 100,
        freshness_state: freshnessState,
        storage_type: storageType,
        review_reason: reviewReason,
      };
    });

    const { error: upsertError } = await supabase.from("pantry_lots").upsert(rows, {
      onConflict: "receipt_item_id",
      ignoreDuplicates: false,
    });

    if (upsertError) {
      return { count: 0, error: upsertError.message };
    }

    const { data: refreshedPantry, error: pantryError } = await supabase
      .from("pantry_lots")
      .select(
        "id, display_name, source_store, purchased_at, quantity_original, quantity_unit, estimated_remaining_pct, freshness_state, storage_type, products_reference(category)"
      )
      .is("archived_at", null)
      .order("created_at", { ascending: false });

    if (!pantryError) {
      setPantryLots(dedupePantryLots(normalizePantryLotRows((refreshedPantry ?? []) as PantryLotRow[])));
    }

    return { count: rows.length, error: null };
  }

  async function recoverParsedItemsFromSavedOcr(
    receipt: ReceiptRecord,
    currentItems: ParsedReceiptItemRecord[] = []
  ) {
    if (!userId || !receipt.ocr_text?.trim()) return;

    const parsedItems = parseReceiptText(receipt.ocr_text);
    const detectedStore = detectReceiptStore(receipt.ocr_text);
    const detectedPurchaseDate = detectReceiptDate(receipt.ocr_text);
    const detectedTotalAmount = detectReceiptTotal(receipt.ocr_text);
    const sourceStore = detectedStore ?? receipt.source_store ?? "Manual Upload";
    const purchaseDate =
      detectedPurchaseDate ?? receipt.purchase_date ?? new Date().toISOString().slice(0, 10);

    const hasMetadataUpdate =
      sourceStore !== receipt.source_store ||
      purchaseDate !== receipt.purchase_date ||
      detectedTotalAmount !== receipt.total_amount;
    const parsedSignature = getParsedItemsSignature(parsedItems);
    const currentSignature = getParsedItemsSignature(currentItems);
    const shouldReplaceItems =
      parsedItems.length > 0 &&
      (currentItems.length === 0 ||
        parsedItems.length > currentItems.length ||
        (receipt.source_store === "Manual Upload" && parsedSignature !== currentSignature));

    if (!hasMetadataUpdate && !shouldReplaceItems) return;

    const duplicateReceiptId = await findDuplicateImportedReceipt(
      receipt.id,
      purchaseDate,
      parsedItems
    );

    if (duplicateReceiptId) {
      await supabase.from("receipts").delete().eq("id", receipt.id).eq("user_id", userId);
      return;
    }

    const { error: updateError } = await supabase
      .from("receipts")
      .update({
        source_store: sourceStore,
        purchase_date: purchaseDate,
        total_amount: detectedTotalAmount,
      })
      .eq("id", receipt.id)
      .eq("user_id", userId);

    if (updateError) {
      console.warn("Failed to recover receipt metadata:", updateError.message);
      return;
    }

    if (!shouldReplaceItems) return;

    const { error: archiveError } = await supabase
      .from("pantry_lots")
      .update({ archived_at: new Date().toISOString() })
      .eq("receipt_id", receipt.id)
      .eq("user_id", userId)
      .is("archived_at", null);

    if (archiveError) {
      console.warn("Failed to archive previous pantry lots before reparsing:", archiveError.message);
      return;
    }

    const { error: deleteError } = await supabase
      .from("receipt_items")
      .delete()
      .eq("receipt_id", receipt.id);

    if (deleteError) {
      console.warn("Failed to replace weak parsed receipt items:", deleteError.message);
      return;
    }

    const rows = parsedItems.map((item) => ({
      receipt_id: receipt.id,
      raw_name: item.raw_name,
      normalized_name: item.normalized_name,
      quantity: item.quantity,
      unit: item.unit,
      line_price: item.line_price,
      category: item.category ?? null,
      storage_type: normalizeStorageTypeValue(item.storage_type),
      freshness_state: normalizeFreshnessStateValue(item.freshness_state),
      ai_confidence: item.ai_confidence ?? null,
    }));

    const { error: insertError } = await supabase.from("receipt_items").insert(rows);

    if (insertError) {
      console.warn("Failed to recover parsed receipt items:", insertError.message);
      return;
    }

    const savedItems = await loadReceiptItems(receipt.id);
    await createPantryLotsFromReceiptItems(
      { ...receipt, source_store: sourceStore, purchase_date: purchaseDate },
      savedItems
    );

    setReceiptUploadMessage(
      `Improved a saved receipt and recovered ${parsedItems.length} grocery item(s).`
    );
  }

  async function loadReceipts(currentUserId: string) {
    const { data, error } = await supabase
      .from("receipts")
      .select(RECEIPT_SELECT)
      .eq("user_id", currentUserId)
      .order("created_at", { ascending: false });

    if (error) {
      setReceiptUploadMessage(`Failed to load receipts: ${error.message}`);
      return;
    }

    const loadedReceipts = (data ?? []) as ReceiptRecord[];
    setReceipts(loadedReceipts);

    for (const receipt of loadedReceipts) {
      const items = await loadReceiptItems(receipt.id);
      if (!processingReceiptId && shouldRetryReceiptOcr(receipt, items)) {
        const retryKey = getReceiptOcrRetryKey(receipt.id);
        if (!window.localStorage.getItem(retryKey)) {
          window.localStorage.setItem(retryKey, new Date().toISOString());
          await runOcrAndParseForReceipt(receipt);
          return;
        }
      }

      if (receipt.ocr_text?.trim()) {
        await recoverParsedItemsFromSavedOcr(receipt, items);
      }
    }
  }

  async function runOcrAndParseForReceipt(receipt: ReceiptRecord, fileOverride?: File) {
    if (!userId) {
      setReceiptUploadMessage("You must be signed in.");
      return;
    }

    if (activeReceiptOcrIds.has(receipt.id)) {
      return;
    }

    if (!receipt.image_path && !fileOverride) {
      setReceiptUploadMessage("Receipt image path is missing.");
      return;
    }

    activeReceiptOcrIds.add(receipt.id);
    setProcessingReceiptId(receipt.id);
    setReceiptUploadMessage("Uploading complete. Reading receipt automatically...");

    try {
      let imageSource: Blob | File;

      if (fileOverride) {
        imageSource = fileOverride;
      } else {
        const { data: fileData, error: downloadError } = await supabase.storage
          .from("receipts")
          .download(receipt.image_path!);

        if (downloadError) {
          setReceiptUploadMessage(`Download failed: ${downloadError.message}`);
          setProcessingReceiptId(null);
          return;
        }

        imageSource = fileData;
      }

      const recognizedReceipt = await recognizeReceiptWithAiFallback(imageSource);
      const extractedText = recognizedReceipt.text;
      const detectedStore = recognizedReceipt.store ?? detectReceiptStore(extractedText);
      const detectedPurchaseDate = recognizedReceipt.purchaseDate ?? detectReceiptDate(extractedText);
      const detectedTotalAmount = recognizedReceipt.totalAmount ?? detectReceiptTotal(extractedText);
      const sourceStore = detectedStore ?? receipt.source_store ?? "Manual Upload";
      const purchaseDate =
        detectedPurchaseDate ?? receipt.purchase_date ?? new Date().toISOString().slice(0, 10);

      const { error: updateError } = await supabase
        .from("receipts")
        .update({
          ocr_text: extractedText,
          source_store: sourceStore,
          purchase_date: purchaseDate,
          total_amount: detectedTotalAmount,
        })
        .eq("id", receipt.id)
        .eq("user_id", userId);

      if (updateError) {
        setReceiptUploadMessage(`Saving OCR text failed: ${updateError.message}`);
        setProcessingReceiptId(null);
        return;
      }

      const parsedItems =
        recognizedReceipt.parsedItems.length > 0
          ? recognizedReceipt.parsedItems
          : parseReceiptText(extractedText);
      const duplicateReceiptId = await findDuplicateImportedReceipt(
        receipt.id,
        purchaseDate,
        parsedItems
      );

      if (duplicateReceiptId) {
        if (receipt.image_path) {
          await supabase.storage.from("receipts").remove([receipt.image_path]);
        }

        await supabase.from("receipts").delete().eq("id", receipt.id).eq("user_id", userId);
        await loadReceipts(userId);
        setReceiptUploadMessage(
          `This ${sourceStore} receipt from ${purchaseDate} was already imported, so no duplicate pantry items were added.`
        );
        setProcessingReceiptId(null);
        return;
      }

      const { error: archiveExistingLotsError } = await supabase
        .from("pantry_lots")
        .update({ archived_at: new Date().toISOString() })
        .eq("receipt_id", receipt.id)
        .eq("user_id", userId)
        .is("archived_at", null);

      if (archiveExistingLotsError) {
        setReceiptUploadMessage(
          `Failed to prepare receipt for reprocessing: ${archiveExistingLotsError.message}`
        );
        setProcessingReceiptId(null);
        return;
      }

      const { error: deleteError } = await supabase
        .from("receipt_items")
        .delete()
        .eq("receipt_id", receipt.id);

      if (deleteError) {
        setReceiptUploadMessage(`Failed to clear old parsed items: ${deleteError.message}`);
        setProcessingReceiptId(null);
        return;
      }

      if (parsedItems.length > 0) {
        const rows = parsedItems.map((item) => ({
          receipt_id: receipt.id,
          raw_name: item.raw_name,
          normalized_name: item.normalized_name,
          quantity: item.quantity,
          unit: item.unit,
          line_price: item.line_price,
          category: item.category ?? null,
          storage_type: normalizeStorageTypeValue(item.storage_type),
          freshness_state: normalizeFreshnessStateValue(item.freshness_state),
          ai_confidence: item.ai_confidence ?? null,
        }));

        const { error: insertError } = await supabase.from("receipt_items").insert(rows);

        if (insertError) {
          setReceiptUploadMessage(`Failed to save parsed items: ${insertError.message}`);
          setProcessingReceiptId(null);
          return;
        }

        const { data: savedItems, error: savedItemsError } = await supabase
          .from("receipt_items")
          .select(RECEIPT_ITEM_SELECT)
          .eq("receipt_id", receipt.id)
          .order("created_at", { ascending: true });

        if (savedItemsError) {
          setReceiptUploadMessage(`Failed to load saved parsed items: ${savedItemsError.message}`);
          setProcessingReceiptId(null);
          return;
        }

        const pantryResult = await createPantryLotsFromReceiptItems(
          { ...receipt, source_store: sourceStore, purchase_date: purchaseDate },
          (savedItems ?? []) as ParsedReceiptItemRecord[]
        );

        if (pantryResult.error) {
          setReceiptUploadMessage(`Failed to auto-create pantry lots: ${pantryResult.error}`);
          setProcessingReceiptId(null);
          return;
        }
      }

      await loadReceipts(userId);

      if (parsedItems.length > 0) {
        const storeMessage = detectedStore ? `${detectedStore} was detected` : "store was not detected";
        const dateMessage = detectedPurchaseDate
          ? `purchase date ${detectedPurchaseDate} was detected`
          : "purchase date was not detected";
        const scanLabel = getOcrQualityLabel(recognizedReceipt.summary.quality);
        const diagnosticMessage =
          recognizedReceipt.summary.quality === "high"
            ? ""
            : ` ${recognizedReceipt.summary.diagnostics.slice(0, 2).join(" ")}`;
        setReceiptUploadMessage(
          `${scanLabel} (${recognizedReceipt.summary.confidenceScore}%) via ${recognizedReceipt.engineLabel}: ${storeMessage}, ${dateMessage}, and ${parsedItems.length} grocery item(s) were added to PantryPal.${diagnosticMessage}`
        );
      } else {
        const scanLabel = getOcrQualityLabel(recognizedReceipt.summary.quality);
        const diagnosticMessage = recognizedReceipt.summary.diagnostics.slice(0, 2).join(" ");
        setReceiptUploadMessage(
          `${scanLabel} (${recognizedReceipt.summary.confidenceScore}%) via ${recognizedReceipt.engineLabel}: no grocery items were detected. ${diagnosticMessage} Try a flatter, brighter photo with the full receipt in frame.`
        );
      }
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : "Unknown OCR error";
      setReceiptUploadMessage(`OCR failed: ${errorMessage}`);
    } finally {
      activeReceiptOcrIds.delete(receipt.id);
      setProcessingReceiptId(null);
    }
  }

  async function handleReceiptUpload() {
    if (!userId) {
      setReceiptUploadMessage("You must be signed in.");
      return;
    }

    if (!receiptFile) {
      setReceiptUploadMessage("Please choose a receipt file first.");
      return;
    }

    setReceiptUploadMessage("Checking receipt image...");

    const receiptImageHash = await getReceiptImageHash(receiptFile).catch((error) => {
      console.warn("Receipt duplicate hash check skipped:", error);
      return null;
    });

    if (receiptImageHash) {
      const { data: existingReceipt, error: duplicateHashError } = await supabase
        .from("receipts")
        .select("id, source_store, purchase_date")
        .eq("user_id", userId)
        .eq("image_hash", receiptImageHash)
        .maybeSingle();

      if (duplicateHashError) {
        console.warn("Receipt image hash duplicate check failed:", duplicateHashError.message);
      } else if (existingReceipt) {
        const store = existingReceipt.source_store ?? "this store";
        const date = existingReceipt.purchase_date ?? "an earlier date";
        setReceiptUploadMessage(
          `This exact receipt image was already imported from ${store} on ${date}, so AI was skipped.`
        );
        return;
      }
    }

    setReceiptUploadMessage("Uploading receipt...");

    const fileExt = receiptFile.name.split(".").pop() ?? "jpg";
    const fileName = `${crypto.randomUUID()}.${fileExt}`;
    const filePath = `${userId}/${fileName}`;

    const { error: uploadError } = await supabase.storage
      .from("receipts")
      .upload(filePath, receiptFile, { upsert: false });

    if (uploadError) {
      setReceiptUploadMessage(`Upload failed: ${uploadError.message}`);
      return;
    }

    const { data: insertedReceipt, error: insertError } = await supabase
      .from("receipts")
      .insert({
        user_id: userId,
        source_store: "Manual Upload",
        image_path: filePath,
        image_hash: receiptImageHash,
        purchase_date: new Date().toISOString().slice(0, 10),
      })
      .select(RECEIPT_SELECT)
      .single();

    if (insertError || !insertedReceipt) {
      setReceiptUploadMessage(
        `Receipt record insert failed: ${insertError?.message ?? "Unknown error"}`
      );
      return;
    }

    setReceiptFile(null);
    const input = document.getElementById("receipt-file") as HTMLInputElement | null;
    if (input) input.value = "";

    await runOcrAndParseForReceipt(insertedReceipt as ReceiptRecord, receiptFile);
  }

  const freshItems = useMemo(
    () => pantryLots.filter((item) => item.freshness_state === "fresh"),
    [pantryLots]
  );
  const expiringSoonItems = useMemo(
    () => pantryLots.filter((item) => item.freshness_state === "expiring_soon"),
    [pantryLots]
  );
  const needsReviewItems = useMemo(
    () => pantryLots.filter((item) => item.freshness_state === "needs_review"),
    [pantryLots]
  );
  const shelfItems = useMemo(
    () => pantryLots.filter((item) => item.storage_type === "shelf"),
    [pantryLots]
  );
  const refrigeratedItems = useMemo(
    () => pantryLots.filter((item) => item.storage_type === "refrigerated"),
    [pantryLots]
  );
  const frozenItems = useMemo(
    () => pantryLots.filter((item) => item.storage_type === "frozen"),
    [pantryLots]
  );
  const categorizedItems = useMemo(() => {
    const groups = Object.fromEntries(
      categoryConfig.map((category) => [category.key, [] as PantryLot[]])
    ) as Record<PantryCategoryKey, PantryLot[]>;

    for (const item of pantryLots) {
      groups[categorizePantryItem(item)].push(item);
    }

    return groups;
  }, [pantryLots]);
  const visibleCategoryConfig = useMemo(() => {
    const activeCategories = categoryConfig.filter(
      (category) => categorizedItems[category.key].length > 0
    );

    return activeCategories.length > 0 ? activeCategories : categoryConfig.slice(0, 4);
  }, [categorizedItems]);

  function renderPage() {
    if (loadingPantry) {
      return (
        <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: "200px" }}>
          <div style={{ textAlign: "center" }}>
            <div style={{ fontSize: "32px", marginBottom: "12px" }}>🌿</div>
            <p style={{ color: "#6b7280", fontSize: "14px" }}>Loading pantry data…</p>
          </div>
        </div>
      );
    }

    switch (page) {
      case "home":
        return (
          <div>
            <PageHeader
              title="PantryPal Dashboard"
              subtitle="Track groceries by freshness and storage placement."
              action={
                <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", justifyContent: "flex-end" }}>
                  <button
                    type="button"
                    onClick={handleResetPantry}
                    disabled={pantryLots.length === 0}
                    style={{
                      border: `1px solid ${pantryLots.length === 0 ? "#e5e7eb" : "#fecaca"}`,
                      background: pantryLots.length === 0 ? "#f9fafb" : "#fff",
                      color: pantryLots.length === 0 ? "#9ca3af" : "#b91c1c",
                      borderRadius: "8px",
                      padding: "10px 14px",
                      fontSize: "12px",
                      fontWeight: 800,
                      cursor: pantryLots.length === 0 ? "not-allowed" : "pointer",
                      boxShadow: "none",
                      whiteSpace: "nowrap",
                    }}
                  >
                    Reset Pantry
                  </button>
                  <button
                    type="button"
                    onClick={handleResetTestData}
                    disabled={pantryLots.length === 0 && receipts.length === 0}
                    style={{
                      border: `1px solid ${pantryLots.length === 0 && receipts.length === 0 ? "#e5e7eb" : "#fed7aa"}`,
                      background: pantryLots.length === 0 && receipts.length === 0 ? "#f9fafb" : "#fff7ed",
                      color: pantryLots.length === 0 && receipts.length === 0 ? "#9ca3af" : "#c2410c",
                      borderRadius: "8px",
                      padding: "10px 14px",
                      fontSize: "12px",
                      fontWeight: 800,
                      cursor: pantryLots.length === 0 && receipts.length === 0 ? "not-allowed" : "pointer",
                      boxShadow: "none",
                      whiteSpace: "nowrap",
                    }}
                  >
                    Reset Test Data
                  </button>
                </div>
              }
            />
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
                gap: "16px",
                marginBottom: "28px",
              }}
            >
              <SummaryCard title="Fresh Items" value={String(freshItems.length)} subtitle="Active fresh items" accent="#16a34a" icon="Fresh" />
              <SummaryCard title="Use Soon" value={String(expiringSoonItems.length)} subtitle="Needs attention soon" accent="#d97706" icon="Soon" />
              <SummaryCard title="Check Freshness" value={String(needsReviewItems.length)} subtitle="May be old or uncertain" accent="#7c3aed" icon="Review" />
              <SummaryCard title="Receipts Imported" value={String(receipts.length)} subtitle="Uploaded or synced" accent="#0284c7" icon="Receipts" />
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "20px" }}>
              <SectionCard title="⏳ Use Soon">
                <PantryItemList items={expiringSoonItems} />
              </SectionCard>

              <SectionCard title="📊 Storage Summary">
                <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                  {[
                    { label: "Shelf Items", count: shelfItems.length, color: "#334155" },
                    { label: "Refrigerated Items", count: refrigeratedItems.length, color: "#0284c7" },
                    { label: "Frozen Items", count: frozenItems.length, color: "#7c3aed" },
                  ].map(({ label, count, color }) => (
                    <div
                      key={label}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        padding: "14px 16px",
                        borderRadius: "8px",
                        background: "#f8fafc",
                        border: "1px solid #e5e7eb",
                      }}
                    >
                      <span style={{ fontSize: "13px", color: "#374151", fontWeight: 500 }}>
                        {label}
                      </span>
                      <span
                        style={{
                          fontSize: "20px",
                          fontWeight: 700,
                          color,
                        }}
                      >
                        {count}
                      </span>
                    </div>
                  ))}
                </div>
              </SectionCard>
            </div>
          </div>
        );

      case "freshness":
        return (
          <div>
            <PageHeader title="Freshness Tracker" subtitle="Group items by freshness state." />
            <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(280px, 1fr))", gap: "20px" }}>
              <SectionCard title="🥬 Fresh">
                <PantryItemList items={freshItems} />
              </SectionCard>
              <SectionCard title="⏳ Use Soon">
                <PantryItemList items={expiringSoonItems} />
              </SectionCard>
              <SectionCard title="🔍 Check Freshness">
                <PantryItemList items={needsReviewItems} />
              </SectionCard>
            </div>
          </div>
        );

      case "storage":
        return (
          <div>
            <PageHeader title="Storage Overview" subtitle="Group items by where they belong." />
            <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(280px, 1fr))", gap: "20px" }}>
              <SectionCard title="📦 Shelf">
                <PantryItemList items={shelfItems} />
              </SectionCard>
              <SectionCard title="❄️ Refrigerated">
                <PantryItemList items={refrigeratedItems} />
              </SectionCard>
              <SectionCard title="🧊 Frozen">
                <PantryItemList items={frozenItems} />
              </SectionCard>
            </div>
          </div>
        );

      case "categories":
        return (
          <div>
            <PageHeader
              title="Category Overview"
              subtitle="See what fruits, vegetables, snacks, staples, and other grocery groups you have."
            />
            <div
              style={{
                columnWidth: "340px",
                columnGap: "16px",
              }}
            >
              {visibleCategoryConfig.map((category) => (
                <div
                  key={category.key}
                  style={{
                    breakInside: "avoid",
                    display: "inline-block",
                    marginBottom: "16px",
                    verticalAlign: "top",
                    width: "100%",
                  }}
                >
                  <SectionCard
                    title={`${category.title} (${categorizedItems[category.key].length})`}
                  >
                    <PantryItemList items={categorizedItems[category.key]} />
                  </SectionCard>
                </div>
              ))}
            </div>
          </div>
        );

      case "receipts":
        return (
          <div>
            <PageHeader
              title="Receipts & Sync"
              subtitle="Upload receipts and sync supported grocery accounts."
            />

            <div
              style={{
                display: "grid",
                gridTemplateColumns: "1fr 1fr",
                gap: "20px",
                marginBottom: "20px",
              }}
            >
              <SectionCard title="📤 Receipt Intake">
                <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
                  <label
                    style={{
                      display: "block",
                      border: "1px dashed #cbd5e1",
                      borderRadius: "8px",
                      padding: "20px",
                      textAlign: "center",
                      cursor: "pointer",
                      background: "#f8fafc",
                    }}
                  >
                    <div style={{ fontSize: "12px", color: "#64748b", fontWeight: 800, letterSpacing: "0.08em", textTransform: "uppercase", marginBottom: "6px" }}>Receipt Image</div>
                    <div style={{ fontSize: "13px", color: "#166534", fontWeight: 700 }}>
                      Choose receipt image
                    </div>
                    <div style={{ fontSize: "11px", color: "#9ca3af", marginTop: "4px" }}>
                      PNG, JPG, WEBP supported
                    </div>
                    <input
                      id="receipt-file"
                      type="file"
                      accept="image/png,image/jpeg,image/jpg,image/webp"
                      capture="environment"
                      style={{ display: "none" }}
                      onChange={(e) => setReceiptFile(e.target.files?.[0] ?? null)}
                    />
                  </label>

                  {receiptFile && (
                    <div
                      style={{
                        fontSize: "12px",
                        color: "#6b7280",
                        padding: "8px 12px",
                        background: "#f0fdf4",
                        borderRadius: "8px",
                        border: "1px solid #bbf7d0",
                      }}
                    >
                      Selected: <strong>{receiptFile.name}</strong>
                    </div>
                  )}

                  <PrimaryButton
                    onClick={handleReceiptUpload}
                    disabled={!!processingReceiptId}
                  >
                    {processingReceiptId ? "Processing Receipt..." : "Upload Receipt"}
                  </PrimaryButton>

                  {receiptUploadMessage && (
                    <div
                      style={{
                        fontSize: "12px",
                        color: "#6b7280",
                        padding: "10px 14px",
                        background: "#f9fafb",
                        borderRadius: "10px",
                        border: "1px solid #e5e7eb",
                      }}
                    >
                      {receiptUploadMessage}
                    </div>
                  )}
                </div>
              </SectionCard>

              <SectionCard title="🏪 Store Sync">
                <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                  {["Walmart", "Kroger", "Instacart"].map((store) => (
                    <div
                      key={store}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        padding: "14px 16px",
                        borderRadius: "8px",
                        background: "#f8fafc",
                        border: "1px solid #e5e7eb",
                      }}
                    >
                      <span style={{ fontSize: "13px", color: "#374151", fontWeight: 500 }}>
                        {store}
                      </span>
                      <span
                        style={{
                          fontSize: "11px",
                          fontWeight: 600,
                          padding: "3px 10px",
                          background: "#f3f4f6",
                          color: "#9ca3af",
                          borderRadius: "20px",
                        }}
                      >
                        Not Connected
                      </span>
                    </div>
                  ))}
                </div>
              </SectionCard>
            </div>

            <SectionCard title="🧾 Uploaded Receipts">
              {receipts.length === 0 ? (
                <div
                  style={{
                    textAlign: "center",
                    padding: "40px",
                    color: "#9ca3af",
                    fontSize: "13px",
                    border: "1px dashed #cbd5e1",
                    borderRadius: "8px",
                  }}
                >
                  No receipts uploaded yet
                </div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
                  {receipts.map((receipt) => (
                    <div
                      key={receipt.id}
                      style={{
                        border: "1px solid #e5e7eb",
                        borderRadius: "8px",
                        overflow: "hidden",
                        background: "#fff",
                      }}
                    >
                      <div
                        style={{
                          padding: "16px 20px",
                          borderBottom: "1px solid #e5e7eb",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                        }}
                      >
                        <div>
                          <div style={{ fontWeight: 800, color: "#0f172a", fontSize: "14px" }}>
                            {receipt.source_store ?? "Unknown Source"}
                          </div>
                          <div style={{ fontSize: "11px", color: "#64748b", marginTop: "2px" }}>
                            Purchase Date: {receipt.purchase_date ?? "Not set"}
                          </div>
                          {receipt.total_amount !== null && receipt.total_amount !== undefined && (
                            <div style={{ fontSize: "11px", color: "#64748b", marginTop: "2px" }}>
                              Receipt Total: ${Number(receipt.total_amount).toFixed(2)}
                            </div>
                          )}
                        </div>

                        {processingReceiptId === receipt.id && (
                          <span
                            style={{
                              fontSize: "11px",
                              fontWeight: 700,
                              padding: "4px 10px",
                              background: "#eff6ff",
                              color: "#1d4ed8",
                              borderRadius: "999px",
                            }}
                          >
                            Processing
                          </span>
                        )}
                      </div>

                      <div style={{ padding: "16px 20px" }}>
                          <div
                            style={{
                              fontSize: "11px",
                              fontWeight: 700,
                              color: "#6b7280",
                              letterSpacing: "0.08em",
                              textTransform: "uppercase",
                              marginBottom: "10px",
                            }}
                          >
                            Grocery Items Bought
                          </div>

                          {parsedItemsByReceipt[receipt.id]?.length ? (
                            <div
                              style={{
                                display: "flex",
                                flexDirection: "column",
                                gap: "6px",
                                maxHeight: "260px",
                                overflowY: "auto",
                              }}
                            >
                              {parsedItemsByReceipt[receipt.id].map((item) => (
                                <div
                                  key={item.id}
                                  style={{
                                    display: "grid",
                                    gridTemplateColumns: "minmax(180px, 1fr) 88px 92px 92px",
                                    gap: "10px",
                                    alignItems: "center",
                                    background: "#fff",
                                    border: "1px solid #e5e7eb",
                                    borderRadius: "8px",
                                    padding: "10px 12px",
                                  }}
                                >
                                  <input
                                    value={item.normalized_name ?? ""}
                                    onChange={(event) =>
                                      updateParsedItemState(receipt.id, item.id, {
                                        normalized_name: event.target.value,
                                      })
                                    }
                                    onBlur={() => saveParsedItem(receipt.id, item.id)}
                                    aria-label="Parsed grocery name"
                                    style={{
                                      width: "100%",
                                      minWidth: 0,
                                      border: "1px solid #e5e7eb",
                                      borderRadius: "8px",
                                      padding: "7px 9px",
                                      color: "#0f172a",
                                      fontSize: "12px",
                                      fontWeight: 700,
                                      outline: "none",
                                    }}
                                  />
                                  <input
                                    value={item.quantity ?? ""}
                                    onChange={(event) => {
                                      const value = Number.parseFloat(event.target.value);
                                      updateParsedItemState(receipt.id, item.id, {
                                        quantity: Number.isNaN(value) ? null : value,
                                      });
                                    }}
                                    onBlur={() => saveParsedItem(receipt.id, item.id)}
                                    aria-label="Parsed grocery quantity"
                                    placeholder="Qty"
                                    style={{
                                      minWidth: 0,
                                      border: "1px solid #e5e7eb",
                                      borderRadius: "8px",
                                      padding: "7px 9px",
                                      fontSize: "11px",
                                    }}
                                  />
                                  <input
                                    value={item.unit ?? ""}
                                    onChange={(event) =>
                                      updateParsedItemState(receipt.id, item.id, {
                                        unit: event.target.value,
                                      })
                                    }
                                    onBlur={() => saveParsedItem(receipt.id, item.id)}
                                    aria-label="Parsed grocery unit"
                                    placeholder="Unit"
                                    style={{
                                      minWidth: 0,
                                      border: "1px solid #e5e7eb",
                                      borderRadius: "8px",
                                      padding: "7px 9px",
                                      fontSize: "11px",
                                    }}
                                  />
                                  <input
                                    value={item.line_price ?? ""}
                                    onChange={(event) => {
                                      const value = Number.parseFloat(event.target.value);
                                      updateParsedItemState(receipt.id, item.id, {
                                        line_price: Number.isNaN(value) ? null : value,
                                      });
                                    }}
                                    onBlur={() => saveParsedItem(receipt.id, item.id)}
                                    aria-label="Parsed grocery price"
                                    placeholder="Price"
                                    style={{
                                      minWidth: 0,
                                      border: "1px solid #e5e7eb",
                                      borderRadius: "8px",
                                      padding: "7px 9px",
                                      fontSize: "11px",
                                    }}
                                  />
                                </div>
                              ))}
                            </div>
                          ) : (
                            <span style={{ color: "#9ca3af", fontSize: "12px", fontStyle: "italic" }}>
                              {processingReceiptId === receipt.id
                                ? "Parsing grocery items automatically..."
                                : "No parsed items yet"}
                            </span>
                          )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </SectionCard>
          </div>
        );

      case "history":
        return (
          <div>
            <PageHeader
              title="History"
              subtitle="View older receipts, pantry items, and archived activity."
            />
            <SectionCard title="Recent Activity">
              <div
                style={{
                  textAlign: "center",
                  padding: "40px",
                  color: "#9ca3af",
                  fontSize: "13px",
                  border: "1.5px dashed #d1fae5",
                  borderRadius: "14px",
                }}
              >
                History will be connected after receipts and archive flows are added.
              </div>
            </SectionCard>
          </div>
        );

      case "settings":
        return (
          <div>
            <PageHeader title="Settings" subtitle="Manage account and PantryPal preferences." />
            <SectionCard title="Account">
              <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
                <div
                  style={{
                    padding: "14px 16px",
                    background: "rgba(240,253,244,0.6)",
                    borderRadius: "12px",
                    border: "1px solid #bbf7d0",
                  }}
                >
                  <div
                    style={{
                      fontSize: "11px",
                      color: "#6b7280",
                      fontWeight: 600,
                      letterSpacing: "0.06em",
                      textTransform: "uppercase",
                    }}
                  >
                    Signed in as
                  </div>
                  <div
                    style={{
                      fontSize: "14px",
                      color: "#0f2910",
                      fontWeight: 600,
                      marginTop: "4px",
                    }}
                  >
                    {userEmail}
                  </div>
                </div>
                <div>
                  <PrimaryButton onClick={handleSignOut}>Sign Out</PrimaryButton>
                </div>
              </div>
            </SectionCard>
          </div>
        );

      default:
        return null;
    }
  }

  if (isPasswordRecovery) {
    return (
      <div
        style={{
          minHeight: "100vh",
          background:
            "radial-gradient(circle at top left, rgba(220,252,231,0.9), rgba(248,250,252,1) 45%, rgba(255,255,255,1) 100%)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: "24px",
        }}
      >
        <div
          style={{
            width: "100%",
            maxWidth: "440px",
            background: "rgba(255,255,255,0.78)",
            backdropFilter: "blur(20px)",
            border: "1px solid rgba(255,255,255,0.9)",
            borderRadius: "24px",
            padding: "36px",
            boxShadow: "0 12px 40px rgba(30,70,32,0.08)",
          }}
        >
          <div style={{ textAlign: "center", marginBottom: "24px" }}>
            <div style={{ fontSize: "40px", marginBottom: "10px" }}>ðŸŒ¿</div>
            <h1
              style={{
                fontSize: "32px",
                fontWeight: 800,
                color: "#0f2910",
                fontFamily: "'Georgia', serif",
                letterSpacing: "-0.02em",
              }}
            >
              Set New Password
            </h1>
            <p style={{ marginTop: "8px", color: "#6b7280", fontSize: "14px" }}>{message}</p>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
            <input
              type="password"
              placeholder="New password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              style={{
                width: "100%",
                borderRadius: "12px",
                border: "1px solid #d1d5db",
                padding: "14px 16px",
                fontSize: "14px",
                outline: "none",
              }}
            />

            <input
              type="password"
              placeholder="Confirm new password"
              value={confirmNewPassword}
              onChange={(e) => setConfirmNewPassword(e.target.value)}
              style={{
                width: "100%",
                borderRadius: "12px",
                border: "1px solid #d1d5db",
                padding: "14px 16px",
                fontSize: "14px",
                outline: "none",
              }}
            />

            <PrimaryButton onClick={handleUpdatePassword}>Update Password</PrimaryButton>
          </div>
        </div>
      </div>
    );
  }

  if (!userEmail) {
    return (
      <div
        style={{
          minHeight: "100vh",
          background:
            "radial-gradient(circle at top left, rgba(220,252,231,0.9), rgba(248,250,252,1) 45%, rgba(255,255,255,1) 100%)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: "24px",
        }}
      >
        <div
          style={{
            width: "100%",
            maxWidth: "440px",
            background: "rgba(255,255,255,0.78)",
            backdropFilter: "blur(20px)",
            border: "1px solid rgba(255,255,255,0.9)",
            borderRadius: "24px",
            padding: "36px",
            boxShadow: "0 12px 40px rgba(30,70,32,0.08)",
          }}
        >
          <div style={{ textAlign: "center", marginBottom: "24px" }}>
            <div style={{ fontSize: "40px", marginBottom: "10px" }}>🌿</div>
            <h1
              style={{
                fontSize: "32px",
                fontWeight: 800,
                color: "#0f2910",
                fontFamily: "'Georgia', serif",
                letterSpacing: "-0.02em",
              }}
            >
              PantryPal
            </h1>
            <p style={{ marginTop: "8px", color: "#6b7280", fontSize: "14px" }}>{message}</p>
          </div>

          <div style={{ display: "flex", gap: "8px", marginBottom: "18px" }}>
            <button
              onClick={() => setMode("signup")}
              style={{
                flex: 1,
                borderRadius: "12px",
                border: "1px solid #d1fae5",
                padding: "12px 16px",
                background: mode === "signup" ? "#166534" : "#fff",
                color: mode === "signup" ? "#fff" : "#166534",
                fontWeight: 700,
                cursor: "pointer",
              }}
            >
              Sign Up
            </button>
            <button
              onClick={() => setMode("signin")}
              style={{
                flex: 1,
                borderRadius: "12px",
                border: "1px solid #d1fae5",
                padding: "12px 16px",
                background: mode === "signin" ? "#166534" : "#fff",
                color: mode === "signin" ? "#fff" : "#166534",
                fontWeight: 700,
                cursor: "pointer",
              }}
            >
              Sign In
            </button>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
            <input
              type="email"
              placeholder="Email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              style={{
                width: "100%",
                borderRadius: "12px",
                border: "1px solid #d1d5db",
                padding: "14px 16px",
                fontSize: "14px",
                outline: "none",
              }}
            />

            <input
              type="password"
              placeholder="Password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              style={{
                width: "100%",
                borderRadius: "12px",
                border: "1px solid #d1d5db",
                padding: "14px 16px",
                fontSize: "14px",
                outline: "none",
              }}
            />

            <PrimaryButton onClick={handleAuth}>
              {mode === "signup" ? "Create Account" : "Sign In"}
            </PrimaryButton>

            {mode === "signin" && (
              <button
                type="button"
                onClick={handleForgotPassword}
                style={{
                  border: "none",
                  background: "transparent",
                  color: "#166534",
                  cursor: "pointer",
                  fontSize: "13px",
                  fontWeight: 700,
                  padding: "4px 0",
                  textAlign: "center",
                }}
              >
                Forgot password?
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      style={{
        minHeight: "100vh",
        background:
          "radial-gradient(circle at top left, rgba(220,252,231,0.6), rgba(248,250,252,1) 45%, rgba(255,255,255,1) 100%)",
      }}
    >
      <div style={{ display: "flex", minHeight: "100vh" }}>
        <aside
          style={{
            width: "264px",
            padding: "24px 18px",
            borderRight: "1px solid #e5e7eb",
            background: "#fff",
            backdropFilter: "blur(18px)",
          }}
        >
          <div style={{ marginBottom: "28px" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
              <div style={{ width: "34px", height: "34px", borderRadius: "8px", background: "#166534", color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", fontSize: "14px", fontWeight: 900 }}>PP</div>
              <div>
                <h1
                  style={{
                    fontSize: "28px",
                    fontWeight: 800,
                    color: "#0f2910",
                    fontFamily: "'Georgia', serif",
                    letterSpacing: "-0.02em",
                  }}
                >
                  PantryPal
                </h1>
                <p style={{ fontSize: "12px", color: "#64748b", marginTop: "2px" }}>{userEmail}</p>
              </div>
            </div>
          </div>

          <nav style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
            {navItems.map((item) => {
              const active = page === item.key;
              return (
                <button
                  key={item.key}
                  onClick={() => setPage(item.key)}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "10px",
                    width: "100%",
                    borderRadius: "14px",
                    border: active ? "1px solid rgba(22,101,52,0.15)" : "1px solid transparent",
                    background: active ? "linear-gradient(135deg, #166534, #15803d)" : "transparent",
                    color: active ? "#fff" : "#374151",
                    padding: "12px 14px",
                    fontSize: "13px",
                    fontWeight: active ? 700 : 600,
                    cursor: "pointer",
                    textAlign: "left",
                    transition: "all 0.15s ease",
                  }}
                >
                  <span style={{ width: "22px", height: "22px", borderRadius: "6px", background: active ? "#dcfce7" : "#f1f5f9", color: active ? "#166534" : "#64748b", display: "inline-flex", alignItems: "center", justifyContent: "center", fontSize: "11px", fontWeight: 900 }}>{item.icon}</span>
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </aside>

        <main style={{ flex: 1, padding: "28px 32px", overflow: "auto" }}>{renderPage()}</main>
      </div>
    </div>
  );
}

