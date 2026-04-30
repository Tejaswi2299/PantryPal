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

  const { detectReceiptDate, detectReceiptStore, detectReceiptTotal, parseReceiptText } = await import(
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
      name: "Costco store name missing OCR",
      ocr: `[Is
00 Aa piminer, © Lewisville #683
851 5. Highway 121
Lewisville, TX 75067
FH Menber 112037242052
SenmonoonBot ton of Baske tNKKRKKIE
E 1218891 COCONUT WATR 21,99
E 9440 COCONUT MILK 12.69
TOTAL 2711.23
AMOUNT: $279.87
04/06/2026 19:42`,
      store: "Costco",
      date: "2026-04-06",
      total: 279.87,
      expected: ["coconut water", "coconut milk"],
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
      total: 18.47,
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
    {
      name: "HEB weighed produce and pet filter",
      ocr: `H-E-B
ROMA TOMATO 1.20 LB @ 1.48/LB 1.78
YELLOW ONION 2 FOR 1.00
WHOLE MILK 1 GAL 3.29
DOG FOOD 12.99
AMOUNT DUE 19.06
04-22-2026`,
      store: "H-E-B",
      date: "2026-04-22",
      total: 19.06,
      expected: ["tomato", "onion", "milk"],
      rejected: ["dog food"],
      quantities: {
        tomato: { quantity: 1.2, unit: "lb" },
        onion: { quantity: 2, unit: "count" },
        milk: { quantity: 1, unit: "gallon" },
      },
    },
    {
      name: "Trader Joes produce and meat",
      ocr: `TRADER JOE'S
ORGANIC BANANAS 0.44
AVOCADOS 4 CT 3.99
CHICKEN BREAST 1.25 LB 7.49
SHAMPOO 4.99
TOTAL 16.91
04/22/2026`,
      store: "Trader Joe's",
      date: "2026-04-22",
      total: 16.91,
      expected: ["banana", "avocado", "chicken"],
      rejected: ["shampoo"],
      quantities: {
        avocado: { quantity: 4, unit: "count" },
        chicken: { quantity: 1.25, unit: "lb" },
      },
    },
    {
      name: "Aldi sparse grocery lines",
      ocr: `ALDI
STRAWBERRIES 16 OZ 4.29
LARGE EGGS DZ 3.19
SOUR CREAM 16 OZ 2.49
PAPER PLATES 3.99
BALANCE DUE 9.97
Apr 24, 2026`,
      store: "Aldi",
      date: "2026-04-24",
      total: 9.97,
      expected: ["strawberry", "egg", "sour cream"],
      rejected: ["paper plates"],
      quantities: {
        strawberry: { quantity: 16, unit: "oz" },
        egg: { quantity: 1, unit: "dozen" },
        "sour cream": { quantity: 16, unit: "oz" },
      },
    },
    {
      name: "India Bazaar noisy OCR",
      ocr: `= W3 -—
JminoiA BAZAAR |
¢ JNDIABAZAAR VALLEYRANCH {
ad 457% jut, Macarthur BpLIeVard,
[ » Cashier SAL 1
i Sale [
+ GlLANTROEA
ienososueht $200
)NGURA LEAVES n8
2 94050u0 @ $7990" F$7.51
AS obizED SEASALT
ANDHRA MIXTUREIROZHI ODENS >» _&
4006 (Each) J :
MNTLEAVES EA? - y
A3Eachy sT8uEah,  IFs297
ROUND TOMATO/L8 fu i
ely 85 Poun $3.4dpaind ¥ or. BES;
NPA Sse TOTAL £1 TT A ae`,
      store: "India Bazaar",
      date: null,
      expected: ["cilantro", "gongura leaves", "sea salt", "andhra mixture", "mint leaves", "tomato"],
      quantities: {
        cilantro: { quantity: 1, unit: "count" },
        "gongura leaves": { quantity: 0.94, unit: "lb" },
        "andhra mixture": { quantity: 400, unit: "g" },
        "mint leaves": { quantity: 3, unit: "count" },
        tomato: { quantity: 0.85, unit: "lb" },
      },
    },
    {
      name: "India Bazaar full receipt",
      ocr: `INDIA BAZAAR
INDIA BAZAAR VALLEY RANCH
CILANTRO EA F $2.00
4 Each @ $0.50/Each
GONGURA LEAVES /LB F $7.51
0.940 Pound @ $7.99/Pound
TATA SALT IODIZED SEA SALT F $1.99
2LB/1KG (Each)
ANDHRA MIXTURE KOZHIKODEN'S F $4.15
400G (Each)
MINT LEAVES EA F $2.97
3 Each @ $0.99/Each
ROUND TOMATO/LB F $18.81
5.390 Pound @ $3.49/Pound
SUBTOTAL $37.43
AMOUNT DUE $37.43
4/23/2026 5:12:21 PM`,
      store: "India Bazaar",
      date: "2026-04-23",
      total: 37.43,
      expected: ["cilantro", "gongura leaves", "sea salt", "andhra mixture", "mint leaves", "tomato"],
      quantities: {
        cilantro: { quantity: 4, unit: "count" },
        "gongura leaves": { quantity: 0.94, unit: "lb" },
        "sea salt": { quantity: 2, unit: "lb" },
        "andhra mixture": { quantity: 400, unit: "g" },
        "mint leaves": { quantity: 3, unit: "count" },
        tomato: { quantity: 5.39, unit: "lb" },
      },
    },
    {
      name: "Patel Brothers Indian pantry staples",
      ocr: `PATEL BROTHERS
TOOR DAL 4 LB 8.99
BASMATI RICE 10 LB 15.99
PANEER 400G 4.99
GHEE 16 OZ 8.99
MAGGI NOODLES 6 PK 3.49
HALDI TURMERIC 200G 2.49
IPHONE CASE 14.99
SUBTOTAL 44.94
AMOUNT DUE 44.94
04/25/2026`,
      store: "Patel Brothers",
      date: "2026-04-25",
      total: 44.94,
      expected: ["toor dal", "basmati rice", "paneer", "ghee", "noodles", "turmeric"],
      rejected: ["iphone case"],
      quantities: {
        "toor dal": { quantity: 4, unit: "lb" },
        "basmati rice": { quantity: 10, unit: "lb" },
        paneer: { quantity: 400, unit: "g" },
        ghee: { quantity: 16, unit: "oz" },
        noodles: { quantity: 6, unit: "pack" },
        turmeric: { quantity: 200, unit: "g" },
      },
    },
    {
      name: "Reject weak OCR fragments",
      ocr: `INDIA BAZAAR
NT LEAVES EAS
SALT
BANANAS 1.29
SUBTOTAL 1.29
AMOUNT DUE 1.29
04/30/2026`,
      store: "India Bazaar",
      date: "2026-04-30",
      total: 1.29,
      expected: ["banana"],
      rejected: ["nt leaves eas", "salt"],
    },
    {
      name: "Receipt shorthand groceries",
      ocr: `Fresh Market
CHN BREAST 1.25 LB 6.22
GND BEEF 2.00 LB 10.98
SSG LINKS 4.99
BUNS HAMBURGER 3.49
PHONE CHARGER 12.99
TOTAL 37.67
04/21/2026`,
      store: null,
      date: "2026-04-21",
      total: 37.67,
      expected: ["chicken", "ground beef", "sausage", "buns"],
      rejected: ["phone charger"],
      quantities: {
        chicken: { quantity: 1.25, unit: "lb" },
        "ground beef": { quantity: 2, unit: "lb" },
      },
    },
    {
      name: "India Bazaar damaged image OCR",
      ocr: `_ /EIDIA BEES 3
AAR VALLE RANCH or Ay
MGILANTROEA on
: : Each @: SUE 4
GON GURA LEAVES / |
P Se Vo $7,99/Pound
. ANDHRA MIXTUREIROZEIRC 7 3h1s 4
_ 400G (Each); of`,
      store: "India Bazaar",
      date: null,
      expected: ["cilantro", "gongura leaves", "andhra mixture"],
      quantities: {
        cilantro: { quantity: 4, unit: "count" },
        "andhra mixture": { quantity: 400, unit: "g" },
      },
    },
  ];

  for (const currentCase of cases) {
    assert.equal(detectReceiptStore(currentCase.ocr), currentCase.store, `${currentCase.name}: store`);
    assert.equal(detectReceiptDate(currentCase.ocr), currentCase.date, `${currentCase.name}: date`);
    assert.equal(detectReceiptTotal(currentCase.ocr), currentCase.total ?? null, `${currentCase.name}: total`);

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
