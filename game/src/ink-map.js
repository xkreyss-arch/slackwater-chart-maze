// ink-map.js — the map that fills as you go. Sailed channels turn
// from pale pencil sketch to permanent dark ink, on the main chart
// and on the side panel minimap. One job: prove the run happened.

import { cellKey } from "./chart-gen.js";

export function createInkMap(chart, inkAmount) {
  return {
    inked: new Set(),
    trail: [],
    amount: inkAmount,
    totalWater: chart.totalWater,
  };
}

export function inkCell(inkMap, x, y, onTrail) {
  const key = cellKey(x, y);
  const fresh = !inkMap.inked.has(key);
  inkMap.inked.add(key);
  if (onTrail !== false) {
    const last = inkMap.trail[inkMap.trail.length - 1];
    if (!last || last.x !== x || last.y !== y) {
      inkMap.trail.push({ x, y });
    }
  }
  return fresh;
}

// Sounding radius: water near the sailed route gets inked too, the
// way a chart-keeper fills in channels he has sounded from the hull.
export function inkSoundings(inkMap, chart, x, y, radius) {
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      if (Math.abs(dx) + Math.abs(dy) > radius) continue;
      if (chart.water.has(cellKey(x + dx, y + dy))) {
        inkCell(inkMap, x + dx, y + dy, false);
      }
    }
  }
}

export function inkAround(inkMap, chart, x, y) {
  // Soundings: the boat inks its own cell solid and sketches the
  // neighbouring water, so the chart visibly grows around the hull.
  inkCell(inkMap, x, y);
  const sketched = [];
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const nx = x + dx;
    const ny = y + dy;
    if (chart.water.has(cellKey(nx, ny)) && !inkMap.inked.has(cellKey(nx, ny))) {
      sketched.push({ x: nx, y: ny });
    }
  }
  return sketched;
}

export function chartPercent(inkMap) {
  if (inkMap.totalWater === 0) return 0;
  return Math.min(100, Math.round((inkMap.inked.size / inkMap.totalWater) * 100));
}

export function isInked(inkMap, x, y) {
  return inkMap.inked.has(cellKey(x, y));
}

// Draw the panel minimap: whole archipelago faint, inked water dark,
// boat and harbor plotted. The filled share is the point.
export function drawMinimap(ctx, chart, inkMap, boat, box) {
  const cellW = box.w / chart.cols;
  const cellH = box.h / chart.rows;
  ctx.save();
  ctx.fillStyle = "#e9dcbc";
  ctx.fillRect(box.x, box.y, box.w, box.h);
  for (let y = 0; y < chart.rows; y++) {
    for (let x = 0; x < chart.cols; x++) {
      const px = box.x + x * cellW;
      const py = box.y + y * cellH;
      if (!chart.water.has(cellKey(x, y))) {
        ctx.fillStyle = "#e7cd97";
        ctx.fillRect(px, py, cellW + 0.5, cellH + 0.5);
      } else if (isInked(inkMap, x, y)) {
        ctx.fillStyle = "#0a3d5c";
        ctx.fillRect(px, py, cellW + 0.5, cellH + 0.5);
      } else {
        ctx.fillStyle = "#4ea39b";
        ctx.fillRect(px, py, cellW + 0.5, cellH + 0.5);
      }
    }
  }
  ctx.strokeStyle = "#7a5c2e";
  ctx.lineWidth = 2;
  ctx.strokeRect(box.x, box.y, box.w, box.h);
  // Harbor marker: a red ring that survives shrinking.
  const hx = box.x + (chart.harbor.x + 0.5) * cellW;
  const hy = box.y + (chart.harbor.y + 0.5) * cellH;
  ctx.strokeStyle = "#b3402a";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(hx, hy, Math.max(5, cellW * 0.55), 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = "#b3402a";
  ctx.beginPath();
  ctx.arc(hx, hy, 2.6, 0, Math.PI * 2);
  ctx.fill();
  // Boat marker.
  const bx = box.x + (boat.x + 0.5) * cellW;
  const by = box.y + (boat.y + 0.5) * cellH;
  ctx.fillStyle = "#f4e3b2";
  ctx.strokeStyle = "#4a3418";
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(bx, by, Math.max(4, cellW * 0.45), 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

export function drawInkTrail(ctx, inkMap, cellCenter) {
  if (inkMap.trail.length < 2) return;
  ctx.save();
  ctx.strokeStyle = "rgba(163, 52, 32, 0.85)";
  ctx.lineWidth = 3;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.setLineDash([]);
  ctx.beginPath();
  inkMap.trail.forEach((cell, i) => {
    const p = cellCenter(cell.x, cell.y);
    if (i === 0) ctx.moveTo(p.x, p.y);
    else ctx.lineTo(p.x, p.y);
  });
  ctx.stroke();
  ctx.restore();
}
