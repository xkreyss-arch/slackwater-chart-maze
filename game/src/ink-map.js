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

// Small named tag beside a minimap marker, kept inside the box:
// the tag flips to whichever side of the marker has room.
function drawMarkerTag(ctx, box, mx, my, text, bg, yOffset) {
  ctx.save();
  ctx.font = "bold 12.5px Georgia, serif";
  const w = ctx.measureText(text).width + 13;
  const h = 19;
  let x = mx + 11;
  if (x + w > box.x + box.w - 3) x = mx - 11 - w;
  x = Math.max(box.x + 3, Math.min(x, box.x + box.w - w - 3));
  const y = Math.max(box.y + 3, Math.min(my + (yOffset || 0) - h / 2, box.y + box.h - h - 3));
  ctx.fillStyle = bg;
  ctx.strokeStyle = "#fff8e2";
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 6);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "#fff8e2";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, x + w / 2, y + h / 2 + 0.5);
  ctx.restore();
}

// Draw the panel minimap, big enough to read as a map in its own
// right: land a mid tan, uncharted water a near-white fog sketch,
// charted water filled in saturated navy and drawn with a bleed
// so the filled network is thick and unmistakable — the map
// visibly fills as you sail, never a blank panel. YOU is a red
// dot with a red tag; HARBOR is a red anchor badge with its tag.
export function drawMinimap(ctx, chart, inkMap, boat, box) {
  const cellW = box.w / chart.cols;
  const cellH = box.h / chart.rows;
  ctx.save();
  ctx.fillStyle = "#f4e8c8";
  ctx.fillRect(box.x, box.y, box.w, box.h);
  for (let y = 0; y < chart.rows; y++) {
    for (let x = 0; x < chart.cols; x++) {
      const px = box.x + x * cellW;
      const py = box.y + y * cellH;
      if (!chart.water.has(cellKey(x, y))) {
        ctx.fillStyle = "#c69f57";
        ctx.fillRect(px, py, cellW + 0.5, cellH + 0.5);
      } else if (isInked(inkMap, x, y)) {
        // Charted: solid saturated navy, bled ~1px past the cell
        // so the filled channels stay chunky at thumbnail size.
        ctx.fillStyle = "#063a75";
        ctx.fillRect(px - 0.7, py - 0.7, cellW + 1.4, cellH + 1.4);
      } else {
        // Not yet sailed: near-white fog, clearly unfilled.
        ctx.fillStyle = "#e3ecdd";
        ctx.fillRect(px, py, cellW + 0.5, cellH + 0.5);
      }
    }
  }
  ctx.strokeStyle = "#5a3d16";
  ctx.lineWidth = 3.5;
  ctx.strokeRect(box.x, box.y, box.w, box.h);
  const hx = box.x + (chart.harbor.x + 0.5) * cellW;
  const hy = box.y + (chart.harbor.y + 0.5) * cellH;
  const bx = box.x + (boat.x + 0.5) * cellW;
  const by = box.y + (boat.y + 0.5) * cellH;
  const together = Math.abs(bx - hx) < 20 && Math.abs(by - hy) < 20;
  // HARBOR anchor badge: red disc, white ring, white anchor glyph.
  ctx.fillStyle = "#fff8e2";
  ctx.beginPath();
  ctx.arc(hx, hy, 13, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#b3402a";
  ctx.beginPath();
  ctx.arc(hx, hy, 11, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#fff8e2";
  ctx.font = "bold 15px Georgia, serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("⚓", hx, hy + 0.5);
  drawMarkerTag(ctx, box, hx, hy, "HARBOR", "#8f2d1c");
  // YOU: solid red dot in a white ring, with a red tag. At the
  // harbor the anchor badge stays on top and only the tag shows,
  // flipped to the opposite side so both names stay readable.
  if (!together) {
    ctx.fillStyle = "#fff8e2";
    ctx.beginPath();
    ctx.arc(bx, by, 10.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#d42a1e";
    ctx.beginPath();
    ctx.arc(bx, by, 8.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#fff8e2";
    ctx.beginPath();
    ctx.arc(bx, by, 2.2, 0, Math.PI * 2);
    ctx.fill();
    drawMarkerTag(ctx, box, bx, by, "YOU", "#d42a1e");
  } else {
    drawMarkerTag(ctx, box, hx - 26, hy, "YOU", "#d42a1e", 25);
  }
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
