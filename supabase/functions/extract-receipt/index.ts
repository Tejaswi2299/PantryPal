type StorageType = "shelf" | "refrigerated" | "frozen";
type FreshnessState = "fresh" | "expiring_soon" | "needs_review";

type ReceiptExtractionItem = {
  raw_name: string;
  normalized_name: string;
  quantity: number | null;
  unit: string | null;
  line_price: number | null;
  category: string | null;
  storage_type: StorageType | null;
  freshness_state: FreshnessState | null;
  ai_confidence: number;
};

const PROMPT_VERSION = "receipt-grocery-v2";
const DEFAULT_MODEL = "gemini-2.5-flash-lite";
const MAX_BASE64_IMAGE_LENGTH = 5_000_000;

type SupabaseRestConfig = {
  url: string;
  key: string;
};

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders,
      "Content-Type": "application/json",
    },
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asString(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function asBoolean(value: unknown): boolean | null {
  return typeof value === "boolean" ? value : null;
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

function cleanName(value: string) {
  return value
    .replace(/\b(?:ks|kirkland|great value|good and gather|simple truth|organic|org|og)\b/gi, " ")
    .replace(/[^\w\s&'-]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

function parseJsonFromText(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    const firstBrace = text.indexOf("{");
    const lastBrace = text.lastIndexOf("}");
    if (firstBrace >= 0 && lastBrace > firstBrace) {
      return JSON.parse(text.slice(firstBrace, lastBrace + 1));
    }

    throw new Error("Gemini did not return valid JSON.");
  }
}

function getCandidateText(payload: unknown) {
  if (!isRecord(payload) || !Array.isArray(payload.candidates)) return "";
  const firstCandidate = payload.candidates[0];
  if (!isRecord(firstCandidate)) return "";
  const content = firstCandidate.content;
  if (!isRecord(content) || !Array.isArray(content.parts)) return "";

  return content.parts
    .map((part) => (isRecord(part) ? asString(part.text) : null))
    .filter((part): part is string => Boolean(part))
    .join("\n")
    .trim();
}

function getSupabaseRestConfig(): SupabaseRestConfig | null {
  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

  if (!url || !key) return null;
  return { url: url.replace(/\/$/, ""), key };
}

function getSupabaseHeaders(config: SupabaseRestConfig) {
  return {
    apikey: config.key,
    Authorization: `Bearer ${config.key}`,
    "Content-Type": "application/json",
  };
}

async function readCachedExtraction(imageHash: string) {
  const config = getSupabaseRestConfig();
  if (!config) return null;

  try {
    const url = `${config.url}/rest/v1/receipt_extraction_cache?image_hash=eq.${encodeURIComponent(
      imageHash
    )}&select=extraction`;
    const response = await fetch(url, {
      headers: getSupabaseHeaders(config),
    });

    if (!response.ok) return null;

    const rows = await response.json();
    const extraction = Array.isArray(rows) && isRecord(rows[0]) ? rows[0].extraction : null;
    if (!isRecord(extraction)) return null;

    await touchCachedExtraction(imageHash, config);
    return {
      ...extraction,
      source: "gemini-edge-cache",
      cache_hit: true,
    };
  } catch (error) {
    console.warn("Receipt extraction cache read skipped:", error);
    return null;
  }
}

async function touchCachedExtraction(imageHash: string, config = getSupabaseRestConfig()) {
  if (!config) return;

  try {
    await fetch(
      `${config.url}/rest/v1/receipt_extraction_cache?image_hash=eq.${encodeURIComponent(imageHash)}`,
      {
        method: "PATCH",
        headers: {
          ...getSupabaseHeaders(config),
          Prefer: "return=minimal",
        },
        body: JSON.stringify({
          last_used_at: new Date().toISOString(),
        }),
      }
    );
  } catch (error) {
    console.warn("Receipt extraction cache touch skipped:", error);
  }
}

async function writeCachedExtraction(
  imageHash: string | null,
  extraction: ReturnType<typeof normalizeExtraction>,
  model: string
) {
  const config = getSupabaseRestConfig();
  if (!config || !imageHash || extraction.items.length === 0) return;

  try {
    await fetch(`${config.url}/rest/v1/receipt_extraction_cache?on_conflict=image_hash`, {
      method: "POST",
      headers: {
        ...getSupabaseHeaders(config),
        Prefer: "resolution=merge-duplicates,return=minimal",
      },
      body: JSON.stringify({
        image_hash: imageHash,
        prompt_version: PROMPT_VERSION,
        model,
        extraction,
        item_count: extraction.items.length,
        store_name: extraction.store_name,
        purchase_date: extraction.purchase_date,
        confidence: extraction.confidence,
        updated_at: new Date().toISOString(),
        last_used_at: new Date().toISOString(),
      }),
    });
  } catch (error) {
    console.warn("Receipt extraction cache write skipped:", error);
  }
}

function normalizeExtraction(json: unknown, imageHash: string | null, rawText: string) {
  if (!isRecord(json)) {
    throw new Error("Gemini returned a non-object extraction.");
  }

  const rawItems = Array.isArray(json.items) ? json.items : [];
  const diagnostics: string[] = [];
  const items = rawItems
    .map((rawItem): ReceiptExtractionItem | null => {
      if (!isRecord(rawItem)) return null;
      if (asBoolean(rawItem.is_grocery) === false) return null;

      const rawName =
        asString(rawItem.raw_name) ??
        asString(rawItem.receipt_name) ??
        asString(rawItem.name) ??
        asString(rawItem.canonical_name);
      const normalizedName =
        cleanName(
          asString(rawItem.normalized_name) ??
            asString(rawItem.canonical_name) ??
            asString(rawItem.general_name) ??
            rawName ??
            ""
        );
      const confidence = clampConfidence(rawItem.ai_confidence ?? rawItem.confidence, 0.65);

      if (!rawName || !normalizedName || confidence < 0.45) return null;

      return {
        raw_name: rawName,
        normalized_name: normalizedName,
        quantity: asNumber(rawItem.quantity),
        unit: asString(rawItem.unit)?.toLowerCase() ?? null,
        line_price: asNumber(rawItem.line_price ?? rawItem.price),
        category: asString(rawItem.category)?.toLowerCase() ?? null,
        storage_type: normalizeStorageType(rawItem.storage_type),
        freshness_state: normalizeFreshnessState(rawItem.freshness_state),
        ai_confidence: confidence,
      };
    })
    .filter((item): item is ReceiptExtractionItem => Boolean(item));

  if (items.length < rawItems.length) {
    diagnostics.push("Low-confidence or non-grocery AI items were filtered out.");
  }
  if (items.length === 0) {
    diagnostics.push("No confident grocery items were returned by AI.");
  }

  const responseDiagnostics = Array.isArray(json.diagnostics)
    ? json.diagnostics.map(asString).filter((item): item is string => Boolean(item))
    : [];

  return {
    source: "gemini-edge",
    prompt_version: PROMPT_VERSION,
    image_hash: imageHash,
    store_name: asString(json.store_name),
    purchase_date: asString(json.purchase_date),
    total_amount: asNumber(json.total_amount),
    confidence: clampConfidence(json.confidence, items.length > 0 ? 0.7 : 0),
    diagnostics: [...responseDiagnostics, ...diagnostics],
    items,
    raw_text: rawText,
  };
}

function getPrompt() {
  return `
You are PantryPal's receipt intelligence engine. Extract structured grocery inventory from the receipt image only.

Return JSON only with this exact shape:
{
  "store_name": string | null,
  "purchase_date": "YYYY-MM-DD" | null,
  "total_amount": number | null,
  "confidence": number,
  "diagnostics": string[],
  "items": [
    {
      "raw_name": string,
      "normalized_name": string,
      "quantity": number | null,
      "unit": "count" | "lb" | "oz" | "g" | "kg" | "ml" | "l" | "pack" | "box" | "bag" | "bottle" | "can" | "jar" | null,
      "line_price": number | null,
      "category": "fruits" | "vegetables" | "snacks" | "dairy" | "proteins" | "grains" | "beverages" | "pantry" | "other" | null,
      "storage_type": "shelf" | "refrigerated" | "frozen" | null,
      "freshness_state": "fresh" | "expiring_soon" | "needs_review",
      "ai_confidence": number,
      "is_grocery": boolean
    }
  ]
}

Rules:
- Include grocery, food, beverage, produce, bakery, dairy, meat, frozen food, spices, sauces, and pantry staples.
- Exclude electronics, household goods, pharmacy, toiletries, pet supplies, fees, taxes, discounts, payment lines, loyalty lines, and store footer/header noise.
- Do not invent items. If a product line is not visible or not readable, omit it.
- Convert private label and receipt abbreviations into general grocery names, e.g. "KS ALMOND" -> "almond", "ORG BANANAS" -> "bananas".
- Preserve quantity only when explicitly visible. For loose produce, capture visible weight such as 0.73 lb. For repeated line items, each line can be separate or combined only when the receipt clearly repeats the same item.
- If only one purchase line is visible and no weight/count is shown, use quantity 1 and unit "count".
- Use purchase_date from the receipt, not today's date. If the date is unreadable, return null.
- For freshness_state, use conservative US food-safety style storage guidance from purchase_date. If unsure, choose "needs_review".
- Respond with valid JSON and no markdown.
`;
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (request.method !== "POST") {
    return jsonResponse({ error: "Method not allowed." }, 405);
  }

  try {
    const body = await request.json();
    const image = isRecord(body) && isRecord(body.image) ? body.image : null;
    const data = image ? asString(image.data) : null;
    const mimeType = image ? asString(image.mimeType) ?? "image/jpeg" : "image/jpeg";
    const imageHash = isRecord(body) ? asString(body.image_hash ?? body.imageHash) : null;

    if (!data) {
      return jsonResponse({ error: "Missing receipt image data." }, 400);
    }

    if (!mimeType.startsWith("image/")) {
      return jsonResponse({ error: "Receipt upload must be an image." }, 400);
    }

    if (data.length > MAX_BASE64_IMAGE_LENGTH) {
      return jsonResponse(
        { error: "Receipt image is too large after compression. Try a smaller photo." },
        413
      );
    }

    if (imageHash) {
      const cachedExtraction = await readCachedExtraction(imageHash);
      if (cachedExtraction) {
        return jsonResponse(cachedExtraction);
      }
    }

    const apiKey = Deno.env.get("GEMINI_API_KEY");
    if (!apiKey) {
      return jsonResponse({ error: "Missing GEMINI_API_KEY Edge Function secret." }, 500);
    }

    const model = Deno.env.get("GEMINI_MODEL") || DEFAULT_MODEL;
    const geminiResponse = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [
            {
              role: "user",
              parts: [
                { text: getPrompt() },
                {
                  inline_data: {
                    mime_type: mimeType,
                    data,
                  },
                },
              ],
            },
          ],
          generationConfig: {
            temperature: 0.05,
            topP: 0.8,
            responseMimeType: "application/json",
          },
        }),
      }
    );

    if (!geminiResponse.ok) {
      const errorText = await geminiResponse.text();
      return jsonResponse(
        { error: `Gemini request failed with ${geminiResponse.status}.`, detail: errorText },
        502
      );
    }

    const geminiPayload = await geminiResponse.json();
    const candidateText = getCandidateText(geminiPayload);

    if (!candidateText) {
      return jsonResponse({ error: "Gemini returned no receipt extraction text." }, 502);
    }

    const parsedJson = parseJsonFromText(candidateText);
    const extraction = normalizeExtraction(parsedJson, imageHash, candidateText);
    await writeCachedExtraction(imageHash, extraction, model);

    return jsonResponse(extraction);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown extraction error.";
    return jsonResponse({ error: message }, 500);
  }
});
