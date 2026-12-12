// planks.js — the plank bridge: a carried wooden plank laid across a
// narrow sandbar opens a physical shortcut between two channels that
// otherwise need a long sail around. Stock is limited per chart, so
// where you bridge is a spent decision. One job: route-opening tool.

import { cellKey, findRoute } from "./chart-gen.js";

// A sandbar site is a single land cell with water on both opposite
// sides: one plank spans it, and the two channels join. Sites are
// scored by the sail they save, so every bridge on offer is a real
// shortcut, never decoration.
export function sandbarCandidates(chart) {
  const gateKeys = new Set(chart.gates.map((g) => cellKey(g.x, g.y)));
  const beaconKeys = new Set((chart.beacons || []).map((b) => cellKey(b.x, b.y)));
  const candidates = [];
  for (let y = 1; y < chart.rows - 1; y++) {
    for (let x = 1; x < chart.cols - 1; x++) {
      if (chart.water.has(cellKey(x, y))) continue;
      const ew = chart.water.has(cellKey(x - 1, y)) && chart.water.has(cellKey(x + 1, y));
      const ns = chart.water.has(cellKey(x, y - 1)) && chart.water.has(cellKey(x, y + 1));
      if (ew === ns) continue;
      const axis = ew ? "ew" : "ns";
      const sideA = ew ? { x: x - 1, y } : { x, y: y - 1 };
      const sideB = ew ? { x: x + 1, y } : { x, y: y + 1 };
      // Never bridge into a gate wheel or a beacon channel mouth.
      if (gateKeys.has(cellKey(sideA.x, sideA.y))) continue;
      if (gateKeys.has(cellKey(sideB.x, sideB.y))) continue;
      if (beaconKeys.has(cellKey(sideA.x, sideA.y))) continue;
      if (beaconKeys.has(cellKey(sideB.x, sideB.y))) continue;
      if (Math.abs(x - chart.start.x) + Math.abs(y - chart.start.y) < 3) continue;
      if (Math.abs(x - chart.harbor.x) + Math.abs(y - chart.harbor.y) < 3) continue;
      const around = findRoute(chart, sideA, sideB, null);
      const saving = around ? around.length - 3 : 0;
      if (saving < 6) continue;
      candidates.push({ x, y, axis, saving, laid: false });
    }
  }
  return candidates;
}

export function placeSandbars(chart, spec, rand) {
  const candidates = sandbarCandidates(chart);
  // Best savings first, seeded jitter so charts differ run to run,
  // spaced apart so the bridges on offer cover the whole chart.
  for (const c of candidates) c.weight = c.saving + rand() * 8;
  candidates.sort((a, b) => b.weight - a.weight);
  const picked = [];
  for (const cell of candidates) {
    if (picked.length >= spec.sandbars) break;
    const spaced = picked.every(
      (p) => Math.abs(p.x - cell.x) + Math.abs(p.y - cell.y) >= 5,
    );
    if (spaced) picked.push(cell);
  }
  for (const cell of picked) delete cell.weight;
  return picked;
}

export function sandbarAt(chart, x, y) {
  return (chart.sandbars || []).find((s) => s.x === x && s.y === y) || null;
}

export function nearestSandbar(chart, boat, maxDist) {
  let best = null;
  let bestDist = Infinity;
  for (const bar of chart.sandbars || []) {
    if (bar.laid) continue;
    const dist = Math.abs(bar.x - boat.x) + Math.abs(bar.y - boat.y);
    if (dist < bestDist) {
      bestDist = dist;
      best = bar;
    }
  }
  return bestDist <= maxDist ? best : null;
}

export function laidCount(chart) {
  return (chart.sandbars || []).filter((s) => s.laid).length;
}

// Lay the plank: the sandbar cell joins the water network, so route
// finding, currents and the minimap all treat the bridge as open
// water from this moment on. The boards stay drawn on top.
export function layPlank(chart, bar) {
  if (!bar || bar.laid) return false;
  bar.laid = true;
  chart.water.add(cellKey(bar.x, bar.y));
  return true;
}
