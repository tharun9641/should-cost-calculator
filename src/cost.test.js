import assert from 'node:assert/strict';
import { nest, quote } from './cost.js';

// 250x125 blanks on a 2500x1250 sheet, no gap: 10x10 = 100
assert.equal(nest({ sheetL: 2500, sheetW: 1250, partL: 250, partW: 125 }).perSheet, 100);
// Rotation must be found: 1250x100 part only fits lengthwise along the 2500 side either way
assert.equal(nest({ sheetL: 2500, sheetW: 1250, partL: 100, partW: 1250 }).perSheet, 25);
// Leftover strip gets rotated parts: 1000x1000 sheet, 600x400 parts -> 1x2 grid + 1 rotated in the 400 strip = 3
assert.equal(nest({ sheetL: 1000, sheetW: 1000, partL: 600, partW: 400 }).perSheet, 3);
// Too big
assert.equal(nest({ sheetL: 1000, sheetW: 500, partL: 1200, partW: 100 }).perSheet, 0);

// User's rule: 50 per sheet, 100 units -> 2 sheets; 101 units -> 3 sheets
const base = {
  part: { length: 250, width: 250, thickness: 2 },
  sheet: { length: 2500, width: 1250, gap: 0, margin: 0 }, // 10 x 5 = 50 per sheet
  material: { density: 7.85, pricePerKg: 1, sheetPrice: 0 },
  operations: [{ name: 'Laser', setupMin: 30, cycleMin: 1, labourRate: 30, machineRate: 90 }],
};
const q = quote({ ...base, qty: 100 });
assert.equal(q.perSheet, 50);
assert.equal(q.sheets, 2);
assert.ok(Math.abs(q.sheetWeight - 49.0625) < 1e-9);
assert.ok(Math.abs(q.materialCost - 98.125) < 1e-9);
assert.equal(q.labourCost, (30 + 100) / 60 * 30);
assert.equal(q.machineCost, (30 + 100) / 60 * 90);
assert.equal(quote({ ...base, qty: 101 }).sheets, 3);
assert.equal(quote({ ...base, qty: 100, material: { ...base.material, sheetPrice: 200 } }).materialCost, 400);

console.log('cost tests passed');
