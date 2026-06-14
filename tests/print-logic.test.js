const test = require("node:test");
const assert = require("node:assert/strict");
const {
  parsePageRange,
  getSheetDimensions,
  getLayoutGrid,
  buildDuplexPassPlan,
  shouldRotateSecondPassForLayout
} = require("../print-logic");

test("parsePageRange returns all pages when input is empty", () => {
  assert.deepEqual(parsePageRange("", 4), [0, 1, 2, 3]);
});

test("parsePageRange handles ranges and duplicates", () => {
  assert.deepEqual(parsePageRange("1-3, 2, 5", 6), [0, 1, 2, 4]);
});

test("parsePageRange rejects invalid tokens", () => {
  assert.throws(() => parsePageRange("1,a", 4), /Không đọc được mục trang/);
});

test("getSheetDimensions swaps width and height for landscape", () => {
  assert.deepEqual(getSheetDimensions("A4", "portrait"), { width: 595.28, height: 841.89 });
  assert.deepEqual(getSheetDimensions("A4", "landscape"), { width: 841.89, height: 595.28 });
});

test("getLayoutGrid returns correct layouts", () => {
  assert.deepEqual(getLayoutGrid(1, "portrait"), { columns: 1, rows: 1 });
  assert.deepEqual(getLayoutGrid(2, "portrait"), { columns: 1, rows: 2 });
  assert.deepEqual(getLayoutGrid(2, "landscape"), { columns: 2, rows: 1 });
  assert.deepEqual(getLayoutGrid(4, "portrait"), { columns: 2, rows: 2 });
  assert.deepEqual(getLayoutGrid(8, "portrait"), { columns: 2, rows: 4 });
  assert.deepEqual(getLayoutGrid(8, "landscape"), { columns: 4, rows: 2 });
  assert.deepEqual(getLayoutGrid(16, "portrait"), { columns: 4, rows: 4 });
});

test("buildDuplexPassPlan creates odd-first passes", () => {
  assert.deepEqual(buildDuplexPassPlan(5, "odd"), {
    oddFirst: true,
    firstIndexes: [4, 2, 0],
    secondIndexes: [1, 3, -1],
    needsTrailingBlank: false
  });
});

test("buildDuplexPassPlan adds trailing blank rule for even-first uneven sheet count", () => {
  assert.deepEqual(buildDuplexPassPlan(5, "even"), {
    oddFirst: false,
    firstIndexes: [1, 3, -1],
    secondIndexes: [4, 2, 0],
    needsTrailingBlank: false
  });
});

test("shouldRotateSecondPassForLayout keeps existing long-edge rotation", () => {
  assert.equal(shouldRotateSecondPassForLayout(1, "long"), true);
  assert.equal(shouldRotateSecondPassForLayout(2, "long"), true);
});

test("shouldRotateSecondPassForLayout rotates 4-up short-edge second pass", () => {
  assert.equal(shouldRotateSecondPassForLayout(4, "short"), true);
  assert.equal(shouldRotateSecondPassForLayout(1, "short"), false);
  assert.equal(shouldRotateSecondPassForLayout(2, "short"), false);
});

test("buildDuplexPassPlan for a single imposed sheet keeps real content on only one pass", () => {
  assert.deepEqual(buildDuplexPassPlan(1, "even"), {
    oddFirst: false,
    firstIndexes: [-1],
    secondIndexes: [0],
    needsTrailingBlank: false
  });
});
