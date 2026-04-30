import { supabase } from "./supabase";
import type { ParsedReceiptItem } from "./receiptParser";

type StorageType = "shelf" | "refrigerated" | "frozen";
type FreshnessState = "fresh" | "expiring_soon" | "needs_review";

export type AiReceiptItem = ParsedReceiptItem & {
  category?: string | null;
  storage_type?: StorageType | null;
  freshness_state?: FreshnessState | null;
  ai_confidence?: number | null;
};

export type AiReceiptExtraction = {
  source: string;
  store_name: string | null;
  purchase_date: string | null;
  total_amount: number | null;
  confidence: number;
  diagnostics: string[];
  items: AiReceiptItem[];
  raw_text: string;
  image_hash?: string | null;
  prompt_version?: string | null;
};

const AI_CACHE_VERSION = "v1";
const AI_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const AI_IMAGE_MAX_SIDE = 1800;
const AI_IMAGE_JPEG_QUALITY = 0.86;

type CachedAiExtraction = {
  savedAt: number;
  extraction: AiReceiptExtraction;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asString(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function asNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value !== "string") return null;

  const parsed = Number.parseFloat(value.replace(/[$,]/g, ""));
  return Number.isFinite(parsed) ? parsed : null;
}

function clampConfidence(value: unknown, fallback = 0.65) {
  const parsed = asNumber(value);
  if (parsed === null) return fallback;
  return Math.max(0, Math.min(1, parsed > 1 ? parsed / 100 : parsed));
}

function normalizeStorageType(value: unknown): StorageType | null {
  const normalized = asString(value)?.toLowerCase().replace(/\s+/g, "_");
  if (normalized === "shelf" || normalized === "refrigerated" || normalized === "frozen") {
    return normalized;
  }

  return null;
}

function normalizeFreshnessState(value: unknown): FreshnessState | null {
  const normalized = asString(value)?.toLowerCase().replace(/\s+/g, "_");
  if (normalized === "fresh" || normalized === "expiring_soon" || normalized === "needs_review") {
    return normalized;
  }

  return null;
}

function getCacheKey(imageHash: string) {
  return `pantrypal:ai-receipt:${AI_CACHE_VERSION}:${imageHash}`;
}

function readCachedExtraction(imageHash: string): AiReceiptExtraction | null {
  try {
    const cachedText = window.localStorage.getItem(getCacheKey(imageHash));
    if (!cachedText) return null;

    const cached = JSON.parse(cachedText) as CachedAiExtraction;
    if (!cached.savedAt || Date.now() - cached.savedAt > AI_CACHE_TTL_MS) {
      window.localStorage.removeItem(getCacheKey(imageHash));
      return null;
    }

    if (!cached.extraction?.items?.length) return null;
    return cached.extraction;
  } catch {
    return null;
  }
}

function writeCachedExtraction(imageHash: string, extraction: AiReceiptExtraction) {
  try {
    const cached: CachedAiExtraction = {
      savedAt: Date.now(),
      extraction,
    };
    window.localStorage.setItem(getCacheKey(imageHash), JSON.stringify(cached));
  } catch {
    // Local cache is a best-effort AI usage reducer. It should never block receipt intake.
  }
}

async function blobToBase64(blob: Blob) {
  return await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error ?? new Error("Failed to read receipt image."));
    reader.onload = () => {
      const result = String(reader.result ?? "");
      resolve(result.includes(",") ? result.split(",")[1] : result);
    };
    reader.readAsDataURL(blob);
  });
}

async function optimizeReceiptImageForAi(imageSource: Blob | File): Promise<{ blob: Blob; mimeType: string }> {
  const fallbackMimeType = imageSource.type || "image/jpeg";

  if (!fallbackMimeType.startsWith("image/") || typeof createImageBitmap !== "function") {
    return { blob: imageSource, mimeType: fallbackMimeType };
  }

  try {
    const bitmap = await createImageBitmap(imageSource);
    const longestSide = Math.max(bitmap.width, bitmap.height);
    const scale = longestSide > AI_IMAGE_MAX_SIDE ? AI_IMAGE_MAX_SIDE / longestSide : 1;
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;

    const ctx = canvas.getContext("2d");
    if (!ctx) {
      bitmap.close();
      return { blob: imageSource, mimeType: fallbackMimeType };
    }

    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(bitmap, 0, 0, width, height);
    bitmap.close();

    const optimizedBlob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", AI_IMAGE_JPEG_QUALITY)
    );

    return optimizedBlob
      ? { blob: optimizedBlob, mimeType: "image/jpeg" }
      : { blob: imageSource, mimeType: fallbackMimeType };
  } catch (error) {
    console.warn("Receipt AI image optimization skipped:", error);
    return { blob: imageSource, mimeType: fallbackMimeType };
  }
}

function normalizeExtraction(response: unknown, fallbackImageHash: string | null): AiReceiptExtraction | null {
  if (!isRecord(response)) return null;

  const rawItems = Array.isArray(response.items) ? response.items : [];
  const items = rawItems
    .map((rawItem): AiReceiptItem | null => {
      if (!isRecord(rawItem)) return null;

      const rawName =
        asString(rawItem.raw_name) ??
        asString(rawItem.receipt_name) ??
        asString(rawItem.name) ??
        asString(rawItem.canonical_name);
      const normalizedName =
        asString(rawItem.normalized_name) ??
        asString(rawItem.canonical_name) ??
        asString(rawItem.general_name) ??
        rawName;

      if (!rawName || !normalizedName) return null;

      const confidence = clampConfidence(rawItem.ai_confidence ?? rawItem.confidence, 0.65);

      return {
        raw_name: rawName,
        normalized_name: normalizedName.toLowerCase(),
        quantity: asNumber(rawItem.quantity),
        unit: asString(rawItem.unit)?.toLowerCase() ?? null,
        line_price: asNumber(rawItem.line_price ?? rawItem.price),
        category: asString(rawItem.category)?.toLowerCase() ?? null,
        storage_type: normalizeStorageType(rawItem.storage_type),
        freshness_state: normalizeFreshnessState(rawItem.freshness_state),
        ai_confidence: confidence,
      } satisfies AiReceiptItem;
    })
    .filter((item): item is AiReceiptItem => Boolean(item));

  return {
    source: asString(response.source) ?? "gemini-edge",
    store_name: asString(response.store_name),
    purchase_date: asString(response.purchase_date),
    total_amount: asNumber(response.total_amount),
    confidence: clampConfidence(response.confidence, items.length > 0 ? 0.7 : 0),
    diagnostics: Array.isArray(response.diagnostics)
      ? response.diagnostics.map(asString).filter((item): item is string => Boolean(item))
      : [],
    items,
    raw_text: asString(response.raw_text) ?? JSON.stringify(response),
    image_hash: asString(response.image_hash) ?? fallbackImageHash,
    prompt_version: asString(response.prompt_version),
  };
}

export async function getReceiptImageHash(imageSource: Blob | File) {
  if (!crypto.subtle) {
    throw new Error("Browser crypto is not available for receipt duplicate checks.");
  }

  const buffer = await imageSource.arrayBuffer();
  const digest = await crypto.subtle.digest("SHA-256", buffer);

  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

export async function extractReceiptWithGemini(
  imageSource: Blob | File
): Promise<AiReceiptExtraction | null> {
  const imageHash = await getReceiptImageHash(imageSource).catch((error) => {
    console.warn("Receipt image hash unavailable; continuing without AI cache:", error);
    return null;
  });

  if (imageHash) {
    const cachedExtraction = readCachedExtraction(imageHash);
    if (cachedExtraction) return cachedExtraction;
  }

  const optimizedImage = await optimizeReceiptImageForAi(imageSource);
  const imageData = await blobToBase64(optimizedImage.blob);

  const { data, error } = await supabase.functions.invoke<unknown>("extract-receipt", {
    body: {
      image: {
        data: imageData,
        mimeType: optimizedImage.mimeType,
      },
      image_hash: imageHash,
    },
  });

  if (error) {
    throw new Error(error.message);
  }

  const extraction = normalizeExtraction(data, imageHash);
  if (!extraction?.items.length) return null;

  if (imageHash) {
    writeCachedExtraction(imageHash, extraction);
  }

  return extraction;
}
