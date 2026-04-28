import { useEffect, useMemo, useState, type ReactNode } from "react";
import Tesseract from "tesseract.js";
import { supabase } from "./lib/supabase";
import { detectReceiptDate, detectReceiptStore, parseReceiptText } from "./lib/receiptParser";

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
};

type ReceiptRecord = {
  id: string;
  source_store: string | null;
  image_path: string | null;
  purchase_date: string | null;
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
  expiring_soon: { label: "Expiring Soon", dot: "#d97706", bg: "#fffbeb", text: "#92400e", border: "#fde68a" },
  needs_review: { label: "Needs Review", dot: "#7c3aed", bg: "#f5f3ff", text: "#5b21b6", border: "#ddd6fe" },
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
  | "other";

const categoryConfig: Array<{ key: PantryCategoryKey; title: string; words: string[] }> = [
  {
    key: "fruits",
    title: "🍎 Fruits",
    words: ["apple", "banana", "berry", "blueberries", "raspberries", "kiwi", "mango", "orange", "dates", "fruit"],
  },
  {
    key: "vegetables",
    title: "🥕 Vegetables",
    words: ["spinach", "carrot", "pepper", "lettuce", "broccoli", "onion", "tomato", "potato", "corn", "vegetable"],
  },
  {
    key: "snacks",
    title: "🥨 Snacks",
    words: ["clusters", "granola", "chips", "cracker", "cookie", "snack", "nuts", "almond", "walnut"],
  },
  {
    key: "dairy",
    title: "🥛 Dairy",
    words: ["milk", "cheese", "yogurt", "butter", "cream"],
  },
  {
    key: "proteins",
    title: "🍗 Proteins",
    words: ["protein", "chicken", "beef", "pork", "salmon", "fish", "egg", "turkey", "meat"],
  },
  {
    key: "grains",
    title: "🍞 Grains & Bakery",
    words: ["bread", "croissant", "tortilla", "rice", "pasta", "flour", "oat", "cereal"],
  },
  {
    key: "beverages",
    title: "🥥 Beverages",
    words: ["water", "juice", "coffee", "tea", "coconut water"],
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

  return match?.key ?? "other";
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
          "id, display_name, source_store, purchased_at, quantity_original, quantity_unit, estimated_remaining_pct, freshness_state, storage_type"
        )
        .is("archived_at", null)
        .order("created_at", { ascending: false });

      if (error) {
        setMessage(`Failed to load pantry data: ${error.message}`);
        setLoadingPantry(false);
        return;
      }

      setPantryLots((data ?? []) as PantryLot[]);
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

  async function loadReceiptItems(receiptId: string) {
    const { data, error } = await supabase
      .from("receipt_items")
      .select("id, receipt_id, raw_name, normalized_name, quantity, unit, line_price")
      .eq("receipt_id", receiptId)
      .order("created_at", { ascending: true });

    if (error) {
      console.error("Failed to load receipt items:", error.message);
      return;
    }

    setParsedItemsByReceipt((prev) => ({
      ...prev,
      [receiptId]: (data ?? []) as ParsedReceiptItemRecord[],
    }));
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
      const freshnessState = getFreshnessState(matchedProduct, purchasedAt);

      return {
        user_id: userId,
        product_id: matchedProduct?.id ?? null,
        receipt_item_id: item.id,
        display_name: toTitleCase(matchedProduct?.canonical_name ?? baseName),
        source_type: "receipt" as const,
        source_store: receipt.source_store ?? "Manual Upload",
        receipt_id: receipt.id,
        purchased_at: purchasedAt,
        quantity_original: item.quantity ?? 1,
        quantity_unit: item.unit ?? "count",
        estimated_remaining_pct: 100,
        freshness_state: freshnessState,
        storage_type: matchedProduct?.default_storage_type ?? null,
        review_reason:
          freshnessState === "needs_review"
            ? matchedProduct
              ? "Past expected storage timeline; review before using"
              : "No matching product reference rule found"
            : null,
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
        "id, display_name, source_store, purchased_at, quantity_original, quantity_unit, estimated_remaining_pct, freshness_state, storage_type"
      )
      .is("archived_at", null)
      .order("created_at", { ascending: false });

    if (!pantryError) {
      setPantryLots((refreshedPantry ?? []) as PantryLot[]);
    }

    return { count: rows.length, error: null };
  }

  async function loadReceipts(currentUserId: string) {
    const { data, error } = await supabase
      .from("receipts")
      .select("id, source_store, image_path, purchase_date, created_at, ocr_text")
      .eq("user_id", currentUserId)
      .order("created_at", { ascending: false });

    if (error) {
      setReceiptUploadMessage(`Failed to load receipts: ${error.message}`);
      return;
    }

    const loadedReceipts = (data ?? []) as ReceiptRecord[];
    setReceipts(loadedReceipts);

    for (const receipt of loadedReceipts) {
      await loadReceiptItems(receipt.id);
    }
  }

  async function runOcrAndParseForReceipt(receipt: ReceiptRecord, fileOverride?: File) {
    if (!userId) {
      setReceiptUploadMessage("You must be signed in.");
      return;
    }

    if (!receipt.image_path && !fileOverride) {
      setReceiptUploadMessage("Receipt image path is missing.");
      return;
    }

    setProcessingReceiptId(receipt.id);
    setReceiptUploadMessage("Uploading complete. Running OCR automatically...");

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

      const result = await Tesseract.recognize(imageSource, "eng");
      const extractedText = result.data.text?.trim() ?? "";
      const detectedStore = detectReceiptStore(extractedText);
      const detectedPurchaseDate = detectReceiptDate(extractedText);
      const sourceStore = detectedStore ?? receipt.source_store ?? "Manual Upload";
      const purchaseDate =
        detectedPurchaseDate ?? receipt.purchase_date ?? new Date().toISOString().slice(0, 10);

      const { error: updateError } = await supabase
        .from("receipts")
        .update({ ocr_text: extractedText, source_store: sourceStore, purchase_date: purchaseDate })
        .eq("id", receipt.id)
        .eq("user_id", userId);

      if (updateError) {
        setReceiptUploadMessage(`Saving OCR text failed: ${updateError.message}`);
        setProcessingReceiptId(null);
        return;
      }

      const parsedItems = parseReceiptText(extractedText);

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
        }));

        const { error: insertError } = await supabase.from("receipt_items").insert(rows);

        if (insertError) {
          setReceiptUploadMessage(`Failed to save parsed items: ${insertError.message}`);
          setProcessingReceiptId(null);
          return;
        }

        const { data: savedItems, error: savedItemsError } = await supabase
          .from("receipt_items")
          .select("id, receipt_id, raw_name, normalized_name, quantity, unit, line_price")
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
        setReceiptUploadMessage(
          `Receipt uploaded, OCR completed, ${storeMessage}, ${dateMessage}, and ${parsedItems.length} grocery item(s) were added to PantryPal.`
        );
      } else {
        setReceiptUploadMessage(
          "Receipt uploaded and OCR completed, but no grocery items were detected."
        );
      }
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : "Unknown OCR error";
      setReceiptUploadMessage(`OCR failed: ${errorMessage}`);
    }

    setProcessingReceiptId(null);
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
        purchase_date: new Date().toISOString().slice(0, 10),
      })
      .select("id, source_store, image_path, purchase_date, created_at, ocr_text")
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

    await loadReceipts(userId);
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
              <SummaryCard title="Expiring Soon" value={String(expiringSoonItems.length)} subtitle="Needs attention soon" accent="#d97706" icon="Soon" />
              <SummaryCard title="Needs Review" value={String(needsReviewItems.length)} subtitle="May be old or uncertain" accent="#7c3aed" icon="Review" />
              <SummaryCard title="Receipts Imported" value={String(receipts.length)} subtitle="Uploaded or synced" accent="#0284c7" icon="Receipts" />
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "20px" }}>
              <SectionCard title="⏳ Expiring Soon">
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
              <SectionCard title="⏳ Expiring Soon">
                <PantryItemList items={expiringSoonItems} />
              </SectionCard>
              <SectionCard title="🔍 Needs Review">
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
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 340px), 1fr))",
                alignItems: "start",
                gap: "16px",
              }}
            >
              {visibleCategoryConfig.map((category) => (
                <SectionCard
                  key={category.key}
                  title={`${category.title} (${categorizedItems[category.key].length})`}
                >
                  <PantryItemList items={categorizedItems[category.key]} />
                </SectionCard>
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

