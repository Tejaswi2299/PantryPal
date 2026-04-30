import { execFileSync } from "node:child_process";
import { createWriteStream, rmSync, mkdirSync } from "node:fs";
import { basename, extname, join, resolve } from "node:path";
import { Readable } from "node:stream";
import { finished } from "node:stream/promises";
import { pathToFileURL } from "node:url";
import Tesseract from "tesseract.js";

const root = resolve(import.meta.dirname, "..");
const outDir = join(root, ".tmp-web-ocr-parser");
const auditDir = join(root, ".tmp-web-ocr-audit");
const imageDir = join(auditDir, "images");
const tessCacheDir = join(auditDir, "tesscache");

const sources = [
  {
    name: "OCR.space Walmart receipt",
    source: "OCR.space",
    url: "https://ocr.space/Content/Images/receipt-ocr-original.jpg",
    expectedStore: "Walmart",
  },
  {
    name: "Grocery-Tracker Kaufland",
    source: "vpopovec/Grocery-Tracker",
    url: "https://raw.githubusercontent.com/vpopovec/Grocery-Tracker/main/receipts/kaufland_bj.jpg",
    expectedStore: "Kaufland",
  },
  {
    name: "Grocery-Tracker Lidl close",
    source: "vpopovec/Grocery-Tracker",
    url: "https://raw.githubusercontent.com/vpopovec/Grocery-Tracker/main/receipts/lidl_close.jpg",
    expectedStore: "Lidl",
  },
  {
    name: "Grocery-Tracker Lidl BA1",
    source: "vpopovec/Grocery-Tracker",
    url: "https://raw.githubusercontent.com/vpopovec/Grocery-Tracker/main/receipts/lidl_ba1.jpg",
    expectedStore: "Lidl",
  },
  {
    name: "Grocery-Tracker Lidl BJ",
    source: "vpopovec/Grocery-Tracker",
    url: "https://raw.githubusercontent.com/vpopovec/Grocery-Tracker/main/receipts/lidl_bj.jpeg",
    expectedStore: "Lidl",
  },
  {
    name: "Grocery-Tracker Lidl BJ1",
    source: "vpopovec/Grocery-Tracker",
    url: "https://raw.githubusercontent.com/vpopovec/Grocery-Tracker/main/receipts/lidl_bj1.jpeg",
    expectedStore: "Lidl",
  },
  {
    name: "Grocery-Tracker Lidl BJ2",
    source: "vpopovec/Grocery-Tracker",
    url: "https://raw.githubusercontent.com/vpopovec/Grocery-Tracker/main/receipts/lidl_bj2.jpeg",
    expectedStore: "Lidl",
  },
  {
    name: "Grocery-Tracker Lidl BJ3",
    source: "vpopovec/Grocery-Tracker",
    url: "https://raw.githubusercontent.com/vpopovec/Grocery-Tracker/main/receipts/lidl_bj3.jpeg",
    expectedStore: "Lidl",
  },
  {
    name: "Grocery-Tracker Lidl BJ4",
    source: "vpopovec/Grocery-Tracker",
    url: "https://raw.githubusercontent.com/vpopovec/Grocery-Tracker/main/receipts/lidl_bj4.jpeg",
    expectedStore: "Lidl",
  },
  {
    name: "Grocery-Tracker Lidl BJ5",
    source: "vpopovec/Grocery-Tracker",
    url: "https://raw.githubusercontent.com/vpopovec/Grocery-Tracker/main/receipts/lidl_bj5.jpeg",
    expectedStore: "Lidl",
  },
];

function run(command, args) {
  execFileSync(command, args, {
    cwd: root,
    stdio: "inherit",
    shell: false,
  });
}

function safeFilename(source, index) {
  const extension = extname(new URL(source.url).pathname) || ".jpg";
  return `${String(index + 1).padStart(2, "0")}-${basename(source.name)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")}${extension}`;
}

async function downloadFile(url, targetPath) {
  const response = await fetch(url);
  if (!response.ok || !response.body) {
    throw new Error(`Download failed ${response.status} ${response.statusText}`);
  }

  await finished(Readable.fromWeb(response.body).pipe(createWriteStream(targetPath)));
}

function itemQuality(item) {
  return (
    (item.quantity !== null ? 5 : 0) +
    (item.unit !== null ? 3 : 0) +
    (item.line_price !== null ? 2 : 0)
  );
}

function scoreOcrText(text, parser) {
  const parsedItems = parser.parseReceiptText(text);
  const store = parser.detectReceiptStore(text);
  const date = parser.detectReceiptDate(text);
  const total = parser.detectReceiptTotal(text);
  const grocerySignal = parsedItems.reduce((score, item) => score + 14 + itemQuality(item), 0);
  return {
    parsedItems,
    store,
    date,
    total,
    score: grocerySignal + (store ? 45 : 0) + (date ? 12 : 0) + (total ? 8 : 0),
  };
}

function mergeParsedItems(results) {
  const bestByName = new Map();

  for (const result of [...results].sort((a, b) => b.score - a.score)) {
    for (const item of result.parsedItems) {
      const current = bestByName.get(item.normalized_name);
      const quality = itemQuality(item);

      if (!current || quality > current.quality || (quality === current.quality && result.score > current.score)) {
        bestByName.set(item.normalized_name, {
          item,
          quality,
          score: result.score,
        });
      }
    }
  }

  return [...bestByName.values()].map(({ item }) => item);
}

function summarizeItems(items) {
  return items
    .slice(0, 12)
    .map((item) => {
      const quantity = item.quantity === null ? "" : ` ${item.quantity}`;
      const unit = item.unit === null ? "" : ` ${item.unit}`;
      return `${item.normalized_name}${quantity}${unit}`;
    })
    .join(", ");
}

async function auditImage(source, imagePath, parser, worker) {
  const modes = [
    ["AUTO", Tesseract.PSM.AUTO],
    ["SINGLE_BLOCK", Tesseract.PSM.SINGLE_BLOCK],
    ["SINGLE_COLUMN", Tesseract.PSM.SINGLE_COLUMN],
    ["SPARSE_TEXT", Tesseract.PSM.SPARSE_TEXT],
  ];
  const results = [];

  for (const [label, psm] of modes) {
    await worker.setParameters({
      tessedit_pageseg_mode: psm,
      preserve_interword_spaces: "1",
      user_defined_dpi: "300",
    });

    const recognized = await worker.recognize(imagePath);
    const text = recognized.data.text?.trim() ?? "";
    results.push({
      label,
      confidence: Math.round(recognized.data.confidence ?? 0),
      text,
      ...scoreOcrText(text, parser),
    });
  }

  results.sort((a, b) => b.score - a.score);
  const best = results[0];
  const mergedItems = mergeParsedItems(results);
  const bestStore = best.store;
  const storeMatched = !source.expectedStore || bestStore === source.expectedStore;
  const likelyWeak = mergedItems.length < 3 || !bestStore || (source.expectedStore && !storeMatched);

  return {
    name: source.name,
    source: source.source,
    url: source.url,
    expectedStore: source.expectedStore,
    store: bestStore,
    storeMatched,
    date: best.date,
    total: best.total,
    bestMode: best.label,
    bestConfidence: best.confidence,
    itemCount: mergedItems.length,
    items: mergedItems,
    likelyWeak,
    modes: results.map((result) => ({
      mode: result.label,
      confidence: result.confidence,
      score: result.score,
      itemCount: result.parsedItems.length,
      store: result.store,
      date: result.date,
      total: result.total,
    })),
  };
}

try {
  rmSync(outDir, { recursive: true, force: true });
  rmSync(auditDir, { recursive: true, force: true });
  mkdirSync(imageDir, { recursive: true });
  mkdirSync(tessCacheDir, { recursive: true });

  run(process.execPath, [
    join(root, "node_modules/typescript/bin/tsc"),
    "--ignoreConfig",
    "--module",
    "NodeNext",
    "--target",
    "ES2022",
    "--moduleResolution",
    "NodeNext",
    "--outDir",
    outDir,
    "src/lib/receiptParser.ts",
  ]);

  const parser = await import(pathToFileURL(join(outDir, "receiptParser.js")).href);
  const selectedSources = sources.slice(0, Number.parseInt(process.env.OCR_AUDIT_LIMIT ?? String(sources.length), 10));

  for (let index = 0; index < selectedSources.length; index += 1) {
    const source = selectedSources[index];
    const imagePath = join(imageDir, safeFilename(source, index));
    await downloadFile(source.url, imagePath);
    source.imagePath = imagePath;
  }

  const worker = await Tesseract.createWorker("eng", undefined, {
    cachePath: tessCacheDir,
    logger: () => {},
  });

  const results = [];
  try {
    for (const source of selectedSources) {
      console.log(`OCR audit: ${source.name}`);
      results.push(await auditImage(source, source.imagePath, parser, worker));
    }
  } finally {
    await worker.terminate();
  }

  const strongCount = results.filter((result) => !result.likelyWeak).length;
  console.log(`\nWeb receipt OCR audit: ${strongCount}/${results.length} images had usable OCR+parser output`);

  for (const result of results) {
    console.log(`\n${result.likelyWeak ? "WEAK" : "OK"} - ${result.name}`);
    console.log(`  source: ${result.source}`);
    console.log(`  best mode: ${result.bestMode} confidence=${result.bestConfidence}`);
    console.log(`  store: ${result.store ?? "not detected"}${result.expectedStore ? ` (expected ${result.expectedStore})` : ""}`);
    console.log(`  date: ${result.date ?? "not detected"} total: ${result.total ?? "not detected"}`);
    console.log(`  grocery items (${result.itemCount}): ${summarizeItems(result.items) || "none"}`);
    console.log(
      `  modes: ${result.modes
        .map((mode) => `${mode.mode} items=${mode.itemCount} score=${mode.score}`)
        .join("; ")}`
    );
  }
} finally {
  rmSync(outDir, { recursive: true, force: true });
  if (process.env.KEEP_OCR_AUDIT !== "1") {
    rmSync(auditDir, { recursive: true, force: true });
  }
}
