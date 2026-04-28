import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const root = resolve(import.meta.dirname, "..");
const outDir = join(root, ".tmp-receipt-parser");

function run(command, args) {
  execFileSync(command, args, {
    cwd: root,
    stdio: "inherit",
    shell: false,
  });
}

function itemByName(items, name) {
  return items.find((item) => item.normalized_name === name);
}

function assertHasNames(items, expectedNames) {
  const actualNames = items.map((item) => item.normalized_name);
  for (const name of expectedNames) {
    assert.ok(actualNames.includes(name), `Expected parsed item "${name}". Got: ${actualNames.join(", ")}`);
  }
}

function assertMissingNames(items, rejectedNames) {
  const actualNames = items.map((item) => item.normalized_name);
  for (const name of rejectedNames) {
    assert.ok(!actualNames.includes(name), `Did not expect non-grocery item "${name}".`);
  }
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

  const { detectReceiptDate, detectReceiptStore, parseReceiptText } = await import(
    pathToFileURL(join(outDir, "receiptParser.js")).href
  );

  const cases = [
    {
      name: "Costco noisy OCR",
      ocr: `2 Tole Rady WHOLESALE
frida Lewisville #683
KH Member 112037242052
E 121889) COCONUT ATR 21,99
[ 940 COCONUT MILK 12.69
2 E 1904630 PURE PROTEIN ~~ 26,99
E 28460) KS ALHOND
9638 0G BLUES 12.99
96716 OR SPINACH im
619 ORG BANANRS. 2.19 san
2619 ORG BANANAS 2.19 Aa
56366 RASPBERRIES 3.99 ne =e
E 7953 ORGANIC KIWI 11.99
3 7950 4LB COHIC 6.9
135706 CARROTELE 4.39
SUBTOTAL 271.23
04/06/2026 19:42`,
      store: "Costco",
      date: "2026-04-06",
      expected: ["coconut water", "coconut milk", "protein", "almond", "blueberries", "spinach", "banana", "raspberries", "kiwi", "apple", "carrot"],
      quantities: {
        protein: { quantity: 2, unit: "count" },
        banana: { quantity: 2, unit: "count" },
        apple: { quantity: 4, unit: "lb" },
      },
    },
    {
      name: "Walmart mixed grocery and non-grocery",
      ocr: `Walmart Supercenter
ST# 1234 OP# 9988
GV WHOLE MILK 1 GAL 3.48 F
IPHONE CASE 14.88 T
BANANAS 2.15 N
BREAD WHEAT 2.98 F
SUBTOTAL 23.49
04/12/2026 10:12
VISA APPROVED`,
      store: "Walmart",
      date: "2026-04-12",
      expected: ["milk", "banana", "bread"],
      rejected: ["iphone case", "case"],
      quantities: {
        milk: { quantity: 1, unit: "gallon" },
      },
    },
    {
      name: "Target household filter",
      ocr: `TARGET
GOOD & GATHER EGGS 12CT 3.49
USB C CABLE 9.99
STRAWBERRIES 16OZ 4.99
TOTAL 18.47
04/18/26`,
      store: "Target",
      date: "2026-04-18",
      expected: ["egg", "strawberry"],
      rejected: ["usb c cable"],
      quantities: {
        egg: { quantity: 12, unit: "count" },
        strawberry: { quantity: 16, unit: "oz" },
      },
    },
    {
      name: "Kroger multi-buy and weighed grocery",
      ocr: `KROGER
AVOCADOS 2 @ 1.25 2.50
CHICKEN BREAST 1.45 LB 7.24
PAPER TOWELS 5.99
SUBTOTAL 15.73
2026-04-19`,
      store: "Kroger",
      date: "2026-04-19",
      expected: ["avocado", "chicken"],
      rejected: ["paper towels"],
      quantities: {
        avocado: { quantity: 2, unit: "count" },
        chicken: { quantity: 1.45, unit: "lb" },
      },
    },
    {
      name: "Sprouts produce receipt",
      ocr: `SPROUTS FARMERS MARKET
CUCUMBERS 2 FOR 1.50
GRAPES RED 3.22
SHAMPOO 6.99
CHEDDAR CHEESE 4.49
SUBTOTAL 16.20
Apr 20, 2026`,
      store: "Sprouts",
      date: "2026-04-20",
      expected: ["cucumber", "grape", "cheese"],
      rejected: ["shampoo"],
      quantities: {
        cucumber: { quantity: 2, unit: "count" },
      },
    },
  ];

  for (const currentCase of cases) {
    assert.equal(detectReceiptStore(currentCase.ocr), currentCase.store, `${currentCase.name}: store`);
    assert.equal(detectReceiptDate(currentCase.ocr), currentCase.date, `${currentCase.name}: date`);

    const items = parseReceiptText(currentCase.ocr);
    assertHasNames(items, currentCase.expected);
    assertMissingNames(items, currentCase.rejected ?? []);

    for (const [name, expected] of Object.entries(currentCase.quantities ?? {})) {
      const item = itemByName(items, name);
      assert.ok(item, `${currentCase.name}: missing quantity item ${name}`);
      assert.equal(item.quantity, expected.quantity, `${currentCase.name}: ${name} quantity`);
      assert.equal(item.unit, expected.unit, `${currentCase.name}: ${name} unit`);
    }
  }

  console.log(`Receipt parser tests passed: ${cases.length} receipt formats`);
} finally {
  rmSync(outDir, { recursive: true, force: true });
}
