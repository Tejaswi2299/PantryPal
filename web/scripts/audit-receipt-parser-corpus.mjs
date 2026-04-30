import { execFileSync } from "node:child_process";
import { rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const root = resolve(import.meta.dirname, "..");
const outDir = join(root, ".tmp-receipt-parser-audit");

function run(command, args) {
  execFileSync(command, args, {
    cwd: root,
    stdio: "inherit",
    shell: false,
  });
}

function closeEnough(actual, expected) {
  if (actual === expected) return true;
  if (typeof actual !== "number" || typeof expected !== "number") return false;
  return Math.abs(actual - expected) < 0.001;
}

function compact(value) {
  return value === null || value === undefined || value === "" ? "null" : String(value);
}

function addCase(cases, currentCase) {
  cases.push({
    expected: [],
    rejected: [],
    quantities: {},
    ...currentCase,
  });
}

function createStoreMatrixCases(cases) {
  const stores = [
    ["Walmart", "WALMART SUPERCENTER"],
    ["Target", "TARGET"],
    ["Kroger", "KROGER"],
    ["Ralphs", "RALPHS"],
    ["Fred Meyer", "FRED MEYER"],
    ["King Soopers", "KING SOOPERS"],
    ["Food 4 Less", "FOOD 4 LESS"],
    ["Whole Foods", "WHOLE FOODS MARKET"],
    ["Sprouts", "SPROUTS FARMERS MARKET"],
    ["Trader Joe's", "TRADER JOE'S"],
    ["Aldi", "ALDI"],
    ["H-E-B", "H-E-B"],
    ["Publix", "PUBLIX"],
    ["Safeway", "SAFEWAY"],
    ["Albertsons", "ALBERTSONS"],
    ["Vons", "VONS"],
    ["Jewel-Osco", "JEWEL OSCO"],
    ["Food Lion", "FOOD LION"],
    ["Harris Teeter", "HARRIS TEETER"],
    ["Meijer", "MEIJER"],
    ["Wegmans", "WEGMANS"],
    ["ShopRite", "SHOP RITE"],
    ["Stop & Shop", "STOP & SHOP"],
    ["Giant", "GIANT"],
    ["Giant Eagle", "GIANT EAGLE"],
    ["Hy-Vee", "HY-VEE"],
    ["WinCo", "WINCO"],
    ["Sam's Club", "SAM'S CLUB"],
  ];

  for (const [store, header] of stores) {
    addCase(cases, {
      name: `${store} basic grocery and household filter`,
      tags: ["store", "basic", "filter"],
      ocr: `${header}
BANANAS 1.29
WHOLE MILK 1 GAL 3.49
BREAD WHEAT 2.99
USB CABLE 9.99
TOTAL 17.76
04/20/2026`,
      store,
      date: "2026-04-20",
      total: 17.76,
      expected: ["banana", "milk", "bread"],
      rejected: ["usb cable"],
      quantities: {
        milk: { quantity: 1, unit: "gallon" },
      },
    });
  }
}

function createQuantityCases(cases) {
  const quantityCases = [
    ["Inline count", "AVOCADOS 4 CT 3.99", "avocado", 4, "count"],
    ["Inline count no space", "EGGS 12CT 3.49", "egg", 12, "count"],
    ["Dozen unit", "LARGE EGGS DZ 3.19", "egg", 1, "dozen"],
    ["Ounce space", "STRAWBERRIES 16 OZ 4.29", "strawberry", 16, "oz"],
    ["Ounce no space", "STRAWBERRIES 16OZ 4.29", "strawberry", 16, "oz"],
    ["Pound space", "CHICKEN BREAST 1.25 LB 7.49", "chicken", 1.25, "lb"],
    ["Pounds word", "ROUND TOMATO 2.50 Pounds 5.00", "tomato", 2.5, "lb"],
    ["Gram no space", "ANDHRA MIXTURE 400G 4.15", "andhra mixture", 400, "g"],
    ["Kilogram space", "RICE 2 KG 8.99", "rice", 2, "kg"],
    ["Milliliter space", "COCONUT WATER 500 ML 2.99", "coconut water", 500, "ml"],
    ["Liter space", "JUICE ORANGE 2 L 4.49", "juice", 2, "l"],
    ["Gallon word", "WHOLE MILK 1 GALLON 3.99", "milk", 1, "gallon"],
    ["Pack", "YOGURT 6 PACK 5.99", "yogurt", 6, "pack"],
    ["Bag", "APPLES 1 BAG 4.99", "apple", 1, "bag"],
    ["Box", "CEREAL 2 BOX 8.00", "cereal", 2, "box"],
    ["Can", "BEANS 4 CAN 5.00", "beans", 4, "can"],
    ["Jar", "PASTA SAUCE 1 JAR 3.99", "pasta", 1, "jar"],
    ["Loaf", "BREAD 1 LOAF 2.99", "bread", 1, "loaf"],
    ["Multi buy for", "CUCUMBERS 2 FOR 1.50", "cucumber", 2, "count"],
    ["Multi buy at", "AVOCADOS 2 @ 1.25 2.50", "avocado", 2, "count"],
    ["Leading count", "3 7950 4LB COSMIC 6.99", "apple", 4, "lb"],
    ["Each continuation", "CILANTRO EA F $2.00\n4 Each @ $0.50/Each", "cilantro", 4, "count"],
    ["Pound continuation", "ROUND TOMATO/LB F $18.81\n5.390 Pound @ $3.49/Pound", "tomato", 5.39, "lb"],
    ["Noisy each", "MNTLEAVES EA?\nA3Eachy sT8uEah IFs297", "mint leaves", 3, "count"],
  ];

  for (const [label, line, itemName, quantity, unit] of quantityCases) {
    addCase(cases, {
      name: `Quantity: ${label}`,
      tags: ["quantity"],
      ocr: `TEST MARKET
${line}
TOTAL 12.34
04/21/2026`,
      date: "2026-04-21",
      total: 12.34,
      expected: [itemName],
      quantities: {
        [itemName]: { quantity, unit },
      },
    });
  }
}

function createNormalizationCases(cases) {
  const lines = [
    ["COCONUT WATR 21,99", "coconut water"],
    ["COCONUT ATR 21,99", "coconut water"],
    ["KS ALHOND 12.99", "almond"],
    ["0G BLUES 12.99", "blueberries"],
    ["OR SPINACH 4.39", "spinach"],
    ["ORG BANANRS. 2.19", "banana"],
    ["HIXED PEPPER 6.69", "mixed pepper"],
    ["4LB COHIC 6.99", "apple"],
    ["CARROTELE 4.39", "carrot"],
    ["NATURESFRUT 9.99", "natures fruit"],
    ["ALK TORTILLA 11.89", "tortilla"],
    ["CHOLULA HOT 3.59", "hot sauce"],
    ["MNTLEAVES EA 2.97", "mint leaves"],
    ["GON GURA LEAVES /LB 7.51", "gongura leaves"],
    ["GLANTROEA $2.00", "cilantro"],
    ["TATA SALT IODIZED SEASALT 1.99", "sea salt"],
    ["ANDHRA MIXTUREIROZHI ODENS 4.15", "andhra mixture"],
    ["CHN BREAST 1.25 LB 6.22", "chicken"],
    ["GND BEEF 2.00 LB 10.98", "ground beef"],
    ["SSG LINKS 4.99", "sausage"],
    ["BUNS HAMBURGER 3.49", "buns"],
    ["TOOR DAL 4 LB 8.99", "toor dal"],
    ["BASMATI RICE 10 LB 15.99", "basmati rice"],
    ["PANEER 400G 4.99", "paneer"],
    ["GHEE 16 OZ 8.99", "ghee"],
    ["HALDI TURMERIC 200G 2.49", "turmeric"],
  ];

  for (const [line, expectedName] of lines) {
    addCase(cases, {
      name: `Normalization: ${line}`,
      tags: ["normalization"],
      ocr: `NOISY MARKET
${line}
SUBTOTAL 10.00
04/22/2026`,
      date: "2026-04-22",
      expected: [expectedName],
    });
  }
}

function createNonGroceryCases(cases) {
  const lines = [
    "IPHONE CASE 14.88",
    "PHONE CHARGER 12.99",
    "USB CABLE 9.99",
    "PAPER TOWELS 5.99",
    "PAPER PLATES 3.99",
    "DOG FOOD 12.99",
    "CAT FOOD 11.49",
    "SHAMPOO 4.99",
    "DETERGENT 7.49",
    "TOOTHPASTE 2.49",
    "VITAMIN C 8.99",
    "TRASH BAGS 6.99",
    "PLASTIC CUPS 4.99",
    "TOILET PAPER 12.99",
    "LIGHT BULB 3.99",
  ];

  for (const line of lines) {
    addCase(cases, {
      name: `Reject non-grocery: ${line}`,
      tags: ["filter"],
      ocr: `GENERAL STORE
BANANAS 1.29
${line}
TOTAL 20.00
04/23/2026`,
      date: "2026-04-23",
      expected: ["banana"],
      rejected: [line.toLowerCase().replace(/\s+/g, " ")],
    });
  }
}

function createEdgeCases(cases) {
  const casesToAdd = [
    {
      name: "Currency symbol before item price",
      tags: ["price"],
      ocr: "MARKET\nBANANAS $1.29\nTOTAL $1.29\n04/24/2026",
      expected: ["banana"],
      total: 1.29,
    },
    {
      name: "Price with trailing food flag",
      tags: ["price"],
      ocr: "MARKET\nMILK 1 GAL 3.49 F\nTOTAL 3.49\n04/24/2026",
      expected: ["milk"],
      quantities: { milk: { quantity: 1, unit: "gallon" } },
      total: 3.49,
    },
    {
      name: "Comma decimal price",
      tags: ["price", "ocr"],
      ocr: "MARKET\nCOCONUT MILK 12,69\nTOTAL 12,69\n04/24/2026",
      expected: ["coconut milk"],
      total: 12.69,
    },
    {
      name: "Discount line near item",
      tags: ["filter"],
      ocr: "MARKET\nSTRAWBERRIES 4.99\nMFR COUPON -1.00\nTOTAL 3.99\n04/24/2026",
      expected: ["strawberry"],
      rejected: ["coupon"],
      total: 3.99,
    },
    {
      name: "Return line should not create food",
      tags: ["filter"],
      ocr: "MARKET\nRETURN BREAD -2.99\nBANANAS 1.29\nTOTAL 1.29\n04/24/2026",
      expected: ["banana"],
      rejected: ["bread"],
      total: 1.29,
    },
    {
      name: "Section header produce",
      tags: ["format"],
      ocr: "MARKET\nPRODUCE\nROMA TOMATO 1.20 LB 1.78\nTOTAL 1.78\n04/24/2026",
      expected: ["tomato"],
      quantities: { tomato: { quantity: 1.2, unit: "lb" } },
      total: 1.78,
    },
    {
      name: "Long item name with department",
      tags: ["format"],
      ocr: "MARKET\nFRESH ORGANIC BABY SPINACH 5 OZ 4.99\nTOTAL 4.99\n04/24/2026",
      expected: ["spinach"],
      quantities: { spinach: { quantity: 5, unit: "oz" } },
      total: 4.99,
    },
    {
      name: "Store date ISO",
      tags: ["date"],
      ocr: "MARKET\nBREAD 2.99\nTOTAL 2.99\n2026-04-24",
      date: "2026-04-24",
      expected: ["bread"],
    },
    {
      name: "Store date month name",
      tags: ["date"],
      ocr: "MARKET\nBREAD 2.99\nTOTAL 2.99\nApr 24, 2026",
      date: "2026-04-24",
      expected: ["bread"],
    },
    {
      name: "Two digit year",
      tags: ["date"],
      ocr: "MARKET\nBREAD 2.99\nTOTAL 2.99\n04/24/26",
      date: "2026-04-24",
      expected: ["bread"],
    },
    {
      name: "Subtotal before payment total",
      tags: ["total"],
      ocr: "MARKET\nBREAD 2.99\nSUBTOTAL 2.99\nTAX 0.20\nAMOUNT DUE 3.19\n04/24/2026",
      total: 3.19,
      expected: ["bread"],
    },
    {
      name: "Grand total cue",
      tags: ["total"],
      ocr: "MARKET\nBREAD 2.99\nGRAND TOTAL $2.99\n04/24/2026",
      total: 2.99,
      expected: ["bread"],
    },
  ];

  for (const currentCase of casesToAdd) {
    addCase(cases, {
      date: currentCase.date ?? "2026-04-24",
      ...currentCase,
    });
  }
}

function createCases() {
  const cases = [];
  createStoreMatrixCases(cases);
  createQuantityCases(cases);
  createNormalizationCases(cases);
  createNonGroceryCases(cases);
  createEdgeCases(cases);
  return cases.slice(0, 100);
}

function evaluateCase(currentCase, parser) {
  const { detectReceiptDate, detectReceiptStore, detectReceiptTotal, parseReceiptText } = parser;
  const failures = [];
  const items = parseReceiptText(currentCase.ocr);
  const names = items.map((item) => item.normalized_name);

  if ("store" in currentCase) {
    const actualStore = detectReceiptStore(currentCase.ocr);
    if (actualStore !== currentCase.store) {
      failures.push(`store expected ${compact(currentCase.store)} got ${compact(actualStore)}`);
    }
  }

  if ("date" in currentCase) {
    const actualDate = detectReceiptDate(currentCase.ocr);
    if (actualDate !== currentCase.date) {
      failures.push(`date expected ${compact(currentCase.date)} got ${compact(actualDate)}`);
    }
  }

  if ("total" in currentCase) {
    const actualTotal = detectReceiptTotal(currentCase.ocr);
    if (!closeEnough(actualTotal, currentCase.total)) {
      failures.push(`total expected ${compact(currentCase.total)} got ${compact(actualTotal)}`);
    }
  }

  for (const expectedName of currentCase.expected) {
    if (!names.includes(expectedName)) {
      failures.push(`missing item ${expectedName}; got ${names.join(", ") || "none"}`);
    }
  }

  for (const rejectedName of currentCase.rejected) {
    if (names.includes(rejectedName)) {
      failures.push(`unexpected non-grocery ${rejectedName}`);
    }
  }

  for (const [name, expected] of Object.entries(currentCase.quantities)) {
    const item = items.find((candidate) => candidate.normalized_name === name);
    if (!item) {
      failures.push(`missing quantity item ${name}`);
      continue;
    }

    if (!closeEnough(item.quantity, expected.quantity)) {
      failures.push(`${name} quantity expected ${expected.quantity} got ${compact(item.quantity)}`);
    }

    if (item.unit !== expected.unit) {
      failures.push(`${name} unit expected ${expected.unit} got ${compact(item.unit)}`);
    }
  }

  return {
    ...currentCase,
    parsedNames: names,
    failures,
    passed: failures.length === 0,
  };
}

try {
  rmSync(outDir, { recursive: true, force: true });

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
  const cases = createCases();
  const results = cases.map((currentCase) => evaluateCase(currentCase, parser));
  const failed = results.filter((result) => !result.passed);
  const passedCount = results.length - failed.length;
  const failuresByTag = new Map();

  for (const result of failed) {
    for (const tag of result.tags ?? ["untagged"]) {
      failuresByTag.set(tag, (failuresByTag.get(tag) ?? 0) + 1);
    }
  }

  console.log(`Receipt parser audit: ${passedCount}/${results.length} cases passed`);

  if (failed.length > 0) {
    console.log("\nFailure groups:");
    for (const [tag, count] of [...failuresByTag.entries()].sort((a, b) => b[1] - a[1])) {
      console.log(`- ${tag}: ${count}`);
    }

    console.log("\nFailures:");
    for (const result of failed) {
      console.log(`\n[${result.tags.join(", ")}] ${result.name}`);
      for (const failure of result.failures) {
        console.log(`  - ${failure}`);
      }
    }
  }
} finally {
  rmSync(outDir, { recursive: true, force: true });
}
