// beacons.js — survey beacons planted in side channels. Lighting
// one refills ink and pushes the tide back a little, so the detour
// off the true route is a real decision. One job: collectibles.

import { cellKey, waterNeighbors } from "./chart-gen.js";

export const BEACON_INK_REFILL = 18;
export const BEACON_TIDE_RELIEF = 9;

export function placeBeacons(chart, spec, rand) {
  const gateKeys = new Set(chart.gates.map((g) => cellKey(g.x, g.y)));
  const deadEnds = [];
  const junctions = [];
  for (const key of chart.water) {
    const [x, y] = key.split(",").map(Number);
    if (gateKeys.has(key)) continue;
    if (x === chart.start.x && y === chart.start.y) continue;
    if (x === chart.harbor.x && y === chart.harbor.y) continue;
    const degree = waterNeighbors(chart.water, x, y).length;
    const dist = Math.abs(x - chart.start.x) + Math.abs(y - chart.start.y);
    if (dist < 5) continue;
    if (degree === 1) deadEnds.push({ x, y, w: rand() });
    else if (degree >= 3) junctions.push({ x, y, w: rand() });
  }
  deadEnds.sort((a, b) => a.w - b.w);
  junctions.sort((a, b) => a.w - b.w);
  const picked = [];
  const pool = deadEnds.concat(junctions);
  for (const cell of pool) {
    if (picked.length >= spec.beacons) break;
    const far = picked.every(
      (p) => Math.abs(p.x - cell.x) + Math.abs(p.y - cell.y) >= 4,
    );
    if (far) picked.push({ x: cell.x, y: cell.y, lit: false });
  }
  // Top up from any remaining water if the chart is stingy.
  if (picked.length < spec.beacons) {
    for (const cell of pool) {
      if (picked.length >= spec.beacons) break;
      if (!picked.some((p) => p.x === cell.x && p.y === cell.y)) {
        picked.push({ x: cell.x, y: cell.y, lit: false });
      }
    }
  }
  return picked;
}

export function beaconAt(beacons, x, y) {
  return beacons.find((b) => b.x === x && b.y === y && !b.lit) || null;
}

export function litCount(beacons) {
  return beacons.filter((b) => b.lit).length;
}

// The harbor chain only lifts once all but one beacon are lit:
// beacons are keys, not just bonuses, so the detour is mandatory.
export function harborNeed(beaconTotal) {
  return Math.max(1, beaconTotal - 1);
}

export function harborOpen(beacons) {
  return litCount(beacons) >= harborNeed(beacons.length);
}

// Lighting a beacon pays back the two resources wrong turns burn.
export function lightBeacon(beacon, inkMap, tide) {
  beacon.lit = true;
  inkMap.amount += BEACON_INK_REFILL;
  tide.secondsLeft = Math.min(tide.secondsTotal, tide.secondsLeft + BEACON_TIDE_RELIEF);
  return {
    ink: BEACON_INK_REFILL,
    tide: BEACON_TIDE_RELIEF,
  };
}

export function drawBeacon(ctx, beacon, center, cell, now) {
  const pulse = 1 + Math.sin(now * 3 + beacon.x) * 0.12;
  ctx.save();
  ctx.translate(center.x, center.y);
  if (beacon.lit) {
    ctx.fillStyle = "rgba(240, 180, 60, 0.35)";
    ctx.beginPath();
    ctx.arc(0, 0, cell * 0.62, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = "rgba(255,248,226,0.95)";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(0, 0, cell * 0.44, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = beacon.lit ? "#f0b43c" : "#8a6a34";
  ctx.strokeStyle = "#4a3418";
  ctx.lineWidth = 2;
  const r = cell * 0.3 * pulse;
  ctx.beginPath();
  ctx.moveTo(0, -r * 1.25);
  ctx.lineTo(r, 0);
  ctx.lineTo(0, r * 1.25);
  ctx.lineTo(-r, 0);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = beacon.lit ? "#fff3cf" : "#e9dcbc";
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.38, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}
