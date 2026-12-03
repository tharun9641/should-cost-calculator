// All lengths in mm, density in g/cm³, rates per hour, times in minutes.

// Grid-nest rectangular blanks on a sheet: best of both orientations, with the leftover strip
// filled by rotated parts. Returns placements (relative to sheet origin) so the UI can draw them.
export function nest({ sheetL, sheetW, partL, partW, gap = 0, margin = 0 }) {
  const L = sheetL - 2 * margin, W = sheetW - 2 * margin;
  const fit = (avail, size) => (size > 0 && avail >= size ? Math.floor((avail + gap) / (size + gap)) : 0);
  const block = (x0, y0, aL, aW, l, w) => {
    const c = fit(aL, l), r = fit(aW, w), out = [];
    for (let i = 0; i < c; i++) for (let j = 0; j < r; j++) out.push({ x: margin + x0 + i * (l + gap), y: margin + y0 + j * (w + gap), l, w });
    return { out, c, r };
  };
  let best = [];
  for (const [l, w] of [[partL, partW], [partW, partL]]) {
    const main = block(0, 0, L, W, l, w);
    if (!main.out.length) continue;
    const usedL = main.c * (l + gap), usedW = main.r * (w + gap);
    for (const extra of [block(usedL, 0, L - usedL, W, w, l).out, block(0, usedW, L, W - usedW, w, l).out]) {
      if (main.out.length + extra.length > best.length) best = [...main.out, ...extra];
    }
  }
  return { perSheet: best.length, placements: best, utilization: (best.length * partL * partW) / (sheetL * sheetW) };
}

export function quote({ qty, part, sheet, material, operations }) {
  const n = nest({ sheetL: sheet.length, sheetW: sheet.width, partL: part.length, partW: part.width, gap: sheet.gap, margin: sheet.margin });
  if (!n.perSheet) return { error: 'Part does not fit on the selected sheet.' };

  const sheets = Math.ceil(qty / n.perSheet); // whole sheets are bought, never fractions
  const sheetWeight = sheet.length * sheet.width * part.thickness * material.density * 1e-6; // kg
  const sheetCost = material.sheetPrice > 0 ? material.sheetPrice : sheetWeight * material.pricePerKg;
  const materialCost = sheets * sheetCost;

  const ops = operations.map(op => {
    const hours = (op.setupMin + op.cycleMin * qty) / 60;
    return { ...op, hours, labour: hours * op.labourRate, machine: hours * op.machineRate };
  });
  const labourCost = ops.reduce((s, o) => s + o.labour, 0);
  const machineCost = ops.reduce((s, o) => s + o.machine, 0);
  const total = materialCost + labourCost + machineCost;

  return { ...n, sheets, sheetWeight, sheetCost, materialCost, ops, labourCost, machineCost, total, perUnit: total / qty };
}
