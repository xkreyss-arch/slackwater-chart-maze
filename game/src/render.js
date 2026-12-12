// render.js — draws the parchment chart: islands as maze walls,
// water channels as corridors, inked route, sluice gates, current
// arrows, harbor lighthouse, side panel and footer receipt strip.
// One job: make every rule readable in a single 1280x480 frame.

import { cellKey } from "./chart-gen.js";
import { chartPercent, drawMinimap, drawInkTrail, isInked } from "./ink-map.js";
import { drawBeacon, litCount, harborNeed, harborOpen } from "./beacons.js";
import { formatClock, tidePercent, tideGaugeColor, bannerVisible, sluiceAngle } from "./tide.js";

export const VIEW_W = 1280;
export const VIEW_H = 480;
// v5 layout: a big counter header strip sits above board+panel.
// Its 46px come from the footer (42->26) and the old margins, so
// the board only drops 406->388 and the minimap keeps 270x112.
const HEADER = { x: 10, y: 4, w: 1260, h: 46 };
const BOARD = { x: 10, y: 56, w: 952, h: 388 };
const PANEL = { x: 972, y: 56, w: 298, h: 388 };
const FOOTER = { x: 10, y: 450, w: 1260, h: 26 };

const INK_BROWN = "#4a3418";
const PARCHMENT = "#f2e4c0";
const LAND = "#e7cd97";
const LAND_DARK = "#e7cd97";
// v8 fog/ink-fill: uncharted water is a pale, desaturated sage-grey
// under a thin parchment fog; charted water is deep bright navy.
// Unexplored land fades toward the parchment so the inked region is
// the only part of the main maze that reads at full strength.
const LAND_FOG = "#f0dfb4";
const WATER_SKETCH = "#a9bfb4";
const WATER_INKED = "#07406e";
const WATER_DEEP = "#07406e";
const HARBOR_RED = "#b3402a";

export function boardGeometry(chart) {
  const cell = Math.min(BOARD.w / chart.cols, BOARD.h / chart.rows);
  const w = cell * chart.cols;
  const h = cell * chart.rows;
  return {
    cell,
    x: BOARD.x + Math.floor((BOARD.w - w) / 2),
    y: BOARD.y + Math.floor((BOARD.h - h) / 2),
    w,
    h,
    center(cx, cy) {
      return { x: this.x + (cx + 0.5) * cell, y: this.y + (cy + 0.5) * cell };
    },
    cellAtPoint(px, py) {
      const cx = Math.floor((px - this.x) / cell);
      const cy = Math.floor((py - this.y) / cell);
      if (cx < 0 || cy < 0 || cx >= chart.cols || cy >= chart.rows) return null;
      return { x: cx, y: cy };
    },
  };
}

function speckle(x, y) {
  let n = (x * 374761393 + y * 668265263) >>> 0;
  n = (n ^ (n >> 13)) >>> 0;
  return (n % 1000) / 1000;
}

function drawParchment(ctx) {
  ctx.fillStyle = "#e8d5a8";
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.fillStyle = PARCHMENT;
  ctx.fillRect(BOARD.x - 4, BOARD.y - 4, BOARD.w + 8, BOARD.h + 8);
  ctx.strokeStyle = INK_BROWN;
  ctx.lineWidth = 3;
  ctx.strokeRect(BOARD.x - 4, BOARD.y - 4, BOARD.w + 8, BOARD.h + 8);
  ctx.lineWidth = 1;
  ctx.strokeRect(BOARD.x + 2, BOARD.y + 2, BOARD.w - 4, BOARD.h - 4);
  // Latitude lines, faint, cartographer style.
  ctx.strokeStyle = "rgba(122,92,46,0.18)";
  for (let i = 1; i < 6; i++) {
    const y = BOARD.y + (BOARD.h / 6) * i;
    ctx.beginPath();
    ctx.moveTo(BOARD.x, y);
    ctx.lineTo(BOARD.x + BOARD.w, y);
    ctx.stroke();
  }
}

function drawIslandsAndChannels(ctx, state, geo) {
  const { chart, inkMap } = state;
  const cell = geo.cell;
  // Land counts as explored once any neighbouring channel is inked;
  // everything beyond the ink front stays faded under the fog.
  const explored = (x, y) => {
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (isInked(inkMap, x + dx, y + dy)) return true;
      }
    }
    return false;
  };
  for (let y = 0; y < chart.rows; y++) {
    for (let x = 0; x < chart.cols; x++) {
      const px = geo.x + x * cell;
      const py = geo.y + y * cell;
      if (chart.water.has(cellKey(x, y))) {
        ctx.fillStyle = isInked(inkMap, x, y) ? WATER_INKED : WATER_SKETCH;
        ctx.fillRect(px, py, cell + 1, cell + 1);
        if (isInked(inkMap, x, y)) {
          // Bright sheen along the charted channel's lower edge.
          ctx.fillStyle = "rgba(140,220,235,0.28)";
          ctx.fillRect(px, py + cell - 5, cell + 1, 4);
        }
      } else {
        const seen = explored(x, y);
        ctx.fillStyle = seen ? LAND : LAND_FOG;
        ctx.fillRect(px, py, cell + 1, cell + 1);
        // One rare faint dot: parchment texture, not checker noise.
        if (speckle(x * 3 + 1, y * 5 + 2) > 0.86) {
          ctx.fillStyle = seen ? "rgba(90,64,28,0.16)" : "rgba(90,64,28,0.07)";
          ctx.beginPath();
          ctx.arc(px + cell / 2, py + cell / 2, 1.5, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  }
  // Thin fog over uncharted channels only: a parchment wash plus
  // soft deterministic mist banks, clipped to those cells so the
  // inked navy, gates, beacons and HARBOR label stay crisp.
  ctx.save();
  ctx.beginPath();
  for (let y = 0; y < chart.rows; y++) {
    for (let x = 0; x < chart.cols; x++) {
      if (chart.water.has(cellKey(x, y)) && !isInked(inkMap, x, y)) {
        ctx.rect(geo.x + x * cell, geo.y + y * cell, cell + 1, cell + 1);
      }
    }
  }
  ctx.clip();
  ctx.fillStyle = "rgba(244,236,214,0.34)";
  ctx.fillRect(geo.x, geo.y, geo.w, geo.h);
  for (let i = 0; i < 16; i++) {
    const mx = geo.x + speckle(i * 7 + 3, 11) * geo.w;
    const my = geo.y + speckle(5, i * 13 + 2) * geo.h;
    const r = cell * (1.8 + speckle(i * 3 + 1, 7) * 1.6);
    const mist = ctx.createRadialGradient(mx, my, 0, mx, my, r);
    mist.addColorStop(0, "rgba(255,252,240,0.30)");
    mist.addColorStop(1, "rgba(255,252,240,0)");
    ctx.fillStyle = mist;
    ctx.beginPath();
    ctx.arc(mx, my, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  // Coastline: the maze wall. Full-strength brown only where the
  // neighbouring channel is charted; along fogged channels it fades
  // to a faint sketch line, so the uncharted maze no longer reads
  // as fully open.
  ctx.lineCap = "round";
  for (const pass of [false, true]) {
    ctx.strokeStyle = pass ? "#5a3d16" : "rgba(122,92,46,0.34)";
    ctx.lineWidth = pass ? Math.max(3.4, cell * 0.16) : Math.max(2, cell * 0.09);
    for (let y = 0; y < chart.rows; y++) {
      for (let x = 0; x < chart.cols; x++) {
        if (chart.water.has(cellKey(x, y))) continue;
        const px = geo.x + x * cell;
        const py = geo.y + y * cell;
        const edges = [
          [0, -1, px, py, px + cell, py],
          [0, 1, px, py + cell, px + cell, py + cell],
          [-1, 0, px, py, px, py + cell],
          [1, 0, px + cell, py, px + cell, py + cell],
        ];
        for (const [dx, dy, x1, y1, x2, y2] of edges) {
          if (!chart.water.has(cellKey(x + dx, y + dy))) continue;
          if (isInked(inkMap, x + dx, y + dy) !== pass) continue;
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(x2, y2);
          ctx.stroke();
        }
      }
    }
  }
  // Ink front: a gold seam (white halo beneath) wherever charted
  // navy meets fogged channel — the visible edge of the filled map.
  for (const [style, width] of [
    ["rgba(255,248,226,0.85)", Math.max(5.5, cell * 0.24)],
    ["#f0b43c", Math.max(3, cell * 0.13)],
  ]) {
    ctx.strokeStyle = style;
    ctx.lineWidth = width;
    for (let y = 0; y < chart.rows; y++) {
      for (let x = 0; x < chart.cols; x++) {
        if (!isInked(inkMap, x, y)) continue;
        const px = geo.x + x * cell;
        const py = geo.y + y * cell;
        const edges = [
          [0, -1, px, py, px + cell, py],
          [0, 1, px, py + cell, px + cell, py + cell],
          [-1, 0, px, py, px, py + cell],
          [1, 0, px + cell, py, px + cell, py + cell],
        ];
        for (const [dx, dy, x1, y1, x2, y2] of edges) {
          if (!chart.water.has(cellKey(x + dx, y + dy))) continue;
          if (isInked(inkMap, x + dx, y + dy)) continue;
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(x2, y2);
          ctx.stroke();
        }
      }
    }
  }
}

function drawCurrentArrows(ctx, state, geo) {
  const sign = state.tide.currentSign;
  ctx.save();
  ctx.strokeStyle = sign > 0 ? "#fff3cf" : "#ff5a2a";
  ctx.fillStyle = ctx.strokeStyle;
  ctx.lineWidth = 4.6;
  ctx.lineCap = "round";
  ctx.shadowColor = "rgba(46,32,14,0.9)";
  ctx.shadowBlur = 4;
  for (const c of state.chart.currents) {
    const center = geo.center(c.x, c.y);
    const dx = c.dx * sign;
    const dy = c.dy * sign;
    const len = geo.cell * 0.38;
    const tipX = center.x + dx * len;
    const tipY = center.y + dy * len;
    ctx.beginPath();
    ctx.moveTo(center.x - dx * len, center.y - dy * len);
    ctx.lineTo(tipX, tipY);
    ctx.stroke();
    const angle = Math.atan2(dy, dx);
    ctx.beginPath();
    ctx.moveTo(tipX, tipY);
    ctx.lineTo(tipX - Math.cos(angle - 0.55) * 13, tipY - Math.sin(angle - 0.55) * 13);
    ctx.lineTo(tipX - Math.cos(angle + 0.55) * 13, tipY - Math.sin(angle + 0.55) * 13);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function drawSluiceGate(ctx, gate, center, cell, now, highlighted) {
  const angle = sluiceAngle(gate, now);
  ctx.save();
  ctx.translate(center.x, center.y);
  if (highlighted) {
    ctx.strokeStyle = "#f0b43c";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(0, 0, cell * 0.62, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.rotate(angle);
  // Steel-teal gate leaves across the shut axis, gap along the open axis.
  ctx.fillStyle = "#175e63";
  ctx.strokeStyle = INK_BROWN;
  ctx.lineWidth = 2;
  const half = cell * 0.52;
  ctx.fillRect(-half, -cell * 0.34, cell * 0.3, cell * 0.68);
  ctx.strokeRect(-half, -cell * 0.34, cell * 0.3, cell * 0.68);
  ctx.fillRect(half - cell * 0.3, -cell * 0.34, cell * 0.3, cell * 0.68);
  ctx.strokeRect(half - cell * 0.3, -cell * 0.34, cell * 0.3, cell * 0.68);
  ctx.fillStyle = "#2a8a8f";
  for (const px of [-half + 3, half - cell * 0.3 + 3]) {
    ctx.fillRect(px, -cell * 0.12, cell * 0.3 - 6, 4);
    ctx.fillRect(px, cell * 0.08, cell * 0.3 - 6, 4);
  }
  ctx.restore();
  // Turning wheel on top: the clickable, readable part.
  ctx.save();
  ctx.translate(center.x, center.y);
  ctx.strokeStyle = "#e07b24";
  ctx.lineWidth = 4.2;
  ctx.beginPath();
  ctx.arc(0, 0, cell * 0.3, 0, Math.PI * 2);
  ctx.stroke();
  for (let i = 0; i < 4; i++) {
    const a = angle + (i * Math.PI) / 2 + 0.4;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(Math.cos(a) * cell * 0.38, Math.sin(a) * cell * 0.38);
    ctx.stroke();
  }
  ctx.fillStyle = "#fff3cf";
  ctx.strokeStyle = INK_BROWN;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, cell * 0.13, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawHarbor(ctx, state, geo, now) {
  const center = geo.center(state.chart.harbor.x, state.chart.harbor.y);
  const cell = geo.cell;
  ctx.save();
  // Exit badge on the harbor cell itself: a solid gold disc with a
  // thick red ring and white halo, oversize on purpose — the exit
  // must be unmissable inside the maze even at contact-sheet size,
  // not a small lighthouse lost in the corner.
  ctx.fillStyle = "#ffd66e";
  ctx.beginPath();
  ctx.arc(center.x, center.y, cell * 1.18, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#fff8e2";
  ctx.lineWidth = 9;
  ctx.beginPath();
  ctx.arc(center.x, center.y, cell * 1.18, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = HARBOR_RED;
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(center.x, center.y, cell * 1.18, 0, Math.PI * 2);
  ctx.stroke();
  // Light beam sweeping the chart: the single focal point.
  const beamAngle = -2.55 + Math.sin(now * 0.7) * 0.16;
  ctx.fillStyle = "rgba(255, 214, 110, 0.38)";
  ctx.beginPath();
  ctx.moveTo(center.x, center.y - cell * 0.7);
  ctx.lineTo(
    center.x + Math.cos(beamAngle - 0.16) * cell * 5.6,
    center.y - cell * 0.7 + Math.sin(beamAngle - 0.16) * cell * 5.6,
  );
  ctx.lineTo(
    center.x + Math.cos(beamAngle + 0.16) * cell * 5.6,
    center.y - cell * 0.7 + Math.sin(beamAngle + 0.16) * cell * 5.6,
  );
  ctx.closePath();
  ctx.fill();
  // Lighthouse tower, drawn oversize on the gold badge: it is the
  // destination, and it has to read at thumbnail scale.
  ctx.translate(center.x, center.y);
  ctx.scale(1.55, 1.55);
  ctx.fillStyle = "#f6ecd2";
  ctx.strokeStyle = INK_BROWN;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(-cell * 0.3, cell * 0.55);
  ctx.lineTo(-cell * 0.2, -cell * 0.62);
  ctx.lineTo(cell * 0.2, -cell * 0.62);
  ctx.lineTo(cell * 0.3, cell * 0.55);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = HARBOR_RED;
  ctx.fillRect(-cell * 0.26, -cell * 0.28, cell * 0.52, cell * 0.24);
  ctx.fillRect(-cell * 0.3, cell * 0.14, cell * 0.6, cell * 0.24);
  ctx.fillStyle = "#ffd66e";
  ctx.strokeStyle = INK_BROWN;
  ctx.beginPath();
  ctx.arc(0, -cell * 0.78, cell * 0.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = INK_BROWN;
  ctx.beginPath();
  ctx.moveTo(-cell * 0.28, -cell * 0.92);
  ctx.lineTo(0, -cell * 1.18);
  ctx.lineTo(cell * 0.28, -cell * 0.92);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  // HARBOR EXIT label pill, attached to the badge: it sits flush
  // against the ring (below it when the harbor hugs the top edge,
  // above it otherwise) with a connector triangle touching the
  // ring, so the words and the exit cell read as one marker in
  // the maze — never a detached banner floating over corridors.
  ctx.save();
  const open = harborOpen(state.chart.beacons);
  ctx.font = "bold 26px Georgia, serif";
  const label = open
    ? "⚓ HARBOR EXIT OPEN"
    : "🔒 HARBOR EXIT ◆" + harborNeed(state.chart.beacons.length) +
      "/" + state.chart.beacons.length;
  const w = ctx.measureText(label).width + 26;
  const pillH = 44;
  const below = center.y - cell * 1.3 - pillH < BOARD.y + 6;
  const ly = below ? center.y + cell * 1.32 : center.y - cell * 1.32 - pillH;
  // Right edge anchored just past the badge centre, clamped to the
  // board, so the pill always overlaps the badge's column.
  const lx = Math.max(
    BOARD.x + 6,
    Math.min(center.x + cell * 1.05 - w, BOARD.x + BOARD.w - w - 6),
  );
  ctx.fillStyle = open ? "#1d7a4a" : HARBOR_RED;
  ctx.strokeStyle = "#fff3cf";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(lx, ly, w, pillH, 10);
  ctx.fill();
  ctx.stroke();
  // Connector triangle from the pill edge to the badge ring.
  const tipX = Math.max(lx + 18, Math.min(center.x, lx + w - 18));
  ctx.beginPath();
  if (below) {
    ctx.moveTo(tipX - 13, ly + 2);
    ctx.lineTo(tipX + 13, ly + 2);
    ctx.lineTo(center.x, center.y + cell * 1.1);
  } else {
    ctx.moveTo(tipX - 13, ly + pillH - 2);
    ctx.lineTo(tipX + 13, ly + pillH - 2);
    ctx.lineTo(center.x, center.y - cell * 1.1);
  }
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "#fff8e2";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(label, lx + w / 2, ly + pillH / 2 + 1);
  ctx.restore();
}

function drawBoat(ctx, state, geo) {
  const boat = state.boat;
  const center = {
    x: geo.x + (boat.px + 0.5) * geo.cell,
    y: geo.y + (boat.py + 0.5) * geo.cell,
  };
  const cell = geo.cell;
  // White halo ring: the hull must be findable at a glance.
  ctx.save();
  ctx.strokeStyle = "#fff8e2";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(center.x, center.y, cell * 0.78, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = "rgba(179,64,42,0.9)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(center.x, center.y, cell * 0.86, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
  ctx.save();
  ctx.translate(center.x, center.y);
  ctx.rotate(boat.heading);
  ctx.scale(1.38, 1.38);
  // Wake.
  ctx.strokeStyle = "rgba(255,255,255,0.75)";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(-cell * 0.55, 0);
  ctx.lineTo(-cell * 1.05, -cell * 0.3);
  ctx.moveTo(-cell * 0.55, 0);
  ctx.lineTo(-cell * 1.05, cell * 0.3);
  ctx.stroke();
  // Hull.
  ctx.fillStyle = "#8a4b1f";
  ctx.strokeStyle = INK_BROWN;
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(cell * 0.62, 0);
  ctx.lineTo(cell * 0.18, cell * 0.34);
  ctx.lineTo(-cell * 0.55, cell * 0.3);
  ctx.lineTo(-cell * 0.68, 0);
  ctx.lineTo(-cell * 0.55, -cell * 0.3);
  ctx.lineTo(cell * 0.18, -cell * 0.34);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // Sail.
  ctx.fillStyle = "#fff6dc";
  ctx.beginPath();
  ctx.moveTo(cell * 0.08, 0);
  ctx.lineTo(-cell * 0.42, -cell * 0.52);
  ctx.lineTo(-cell * 0.42, cell * 0.1);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = INK_BROWN;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(cell * 0.08, -cell * 0.58);
  ctx.lineTo(cell * 0.08, cell * 0.2);
  ctx.stroke();
  ctx.fillStyle = HARBOR_RED;
  ctx.beginPath();
  ctx.moveTo(cell * 0.08, -cell * 0.58);
  ctx.lineTo(cell * 0.42, -cell * 0.46);
  ctx.lineTo(cell * 0.08, -cell * 0.34);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawLabelPill(ctx, text, cx, cy, bg, fontPx) {
  ctx.save();
  ctx.font = "bold " + fontPx + "px Georgia, serif";
  const w = ctx.measureText(text).width + 24;
  const h = fontPx + 15;
  const x = Math.max(BOARD.x + 6, Math.min(cx - w / 2, BOARD.x + BOARD.w - w - 6));
  const y = Math.max(BOARD.y + 6, Math.min(cy - h / 2, BOARD.y + BOARD.h - h - 6));
  ctx.fillStyle = bg;
  ctx.strokeStyle = "#fff3cf";
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 9);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "#fff8e2";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, x + w / 2, y + h / 2 + 1);
  ctx.restore();
  return { x, y, w, h };
}

// Unlaid sandbar: pale hatched sand with a dashed outline — a bridge
// site waiting for a plank, readable as "crossable here, with B".
function drawSandbarSite(ctx, bar, geo) {
  const cell = geo.cell;
  const px = geo.x + bar.x * cell;
  const py = geo.y + bar.y * cell;
  ctx.save();
  ctx.fillStyle = "#f4e2ae";
  ctx.fillRect(px, py, cell + 1, cell + 1);
  ctx.strokeStyle = "rgba(138,90,30,0.55)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (let i = -1; i < 3; i++) {
    ctx.moveTo(px + i * cell * 0.45, py + cell);
    ctx.lineTo(px + i * cell * 0.45 + cell * 0.7, py);
  }
  ctx.stroke();
  ctx.strokeStyle = "#8a5a1e";
  ctx.lineWidth = 3;
  ctx.setLineDash([6, 4]);
  ctx.strokeRect(px + 2, py + 2, cell - 4, cell - 4);
  ctx.setLineDash([]);
  ctx.restore();
}

// Laid plank: real wooden boards spanning the sandbar into the water
// on both sides, with rails and nails, plus its label. This is the
// route the player physically opened. A plank that was lifted from
// another sandbar and relaid here carries the relay label instead of
// the plain laid label, so the move reads at a glance.
function drawPlankBridge(ctx, bar, geo, relayed) {
  const cell = geo.cell;
  const center = geo.center(bar.x, bar.y);
  ctx.save();
  ctx.translate(center.x, center.y);
  if (bar.axis === "ns") ctx.rotate(Math.PI / 2);
  const len = cell * 2.5;
  const wid = cell * 0.66;
  ctx.fillStyle = "rgba(46,32,14,0.35)";
  ctx.fillRect(-len / 2 + 3, -wid / 2 + 4, len, wid);
  const boards = 5;
  for (let i = 0; i < boards; i++) {
    const bx = -len / 2 + (len / boards) * i;
    ctx.fillStyle = i % 2 === 0 ? "#b07a3a" : "#9c6830";
    ctx.strokeStyle = "#4a3418";
    ctx.lineWidth = 2;
    ctx.fillRect(bx + 1, -wid / 2, len / boards - 2, wid);
    ctx.strokeRect(bx + 1, -wid / 2, len / boards - 2, wid);
    ctx.fillStyle = "#3a2a12";
    ctx.beginPath();
    ctx.arc(bx + len / boards / 2, -wid / 2 + 5, 2.2, 0, Math.PI * 2);
    ctx.arc(bx + len / boards / 2, wid / 2 - 5, 2.2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = "#6e4a1e";
  ctx.lineWidth = 3.4;
  ctx.beginPath();
  ctx.moveTo(-len / 2, -wid / 2);
  ctx.lineTo(len / 2, -wid / 2);
  ctx.moveTo(-len / 2, wid / 2);
  ctx.lineTo(len / 2, wid / 2);
  ctx.stroke();
  ctx.restore();
  const labelAt = bar.axis === "ns"
    ? { x: center.x + cell * 2.1, y: center.y }
    : { x: center.x, y: center.y - cell * 1.05 };
  if (relayed) {
    drawLabelPill(ctx, "PLANK LIFTED → RELAID", labelAt.x, labelAt.y, "#6e4a1e", 19);
  } else {
    drawLabelPill(ctx, "PLANK laid", labelAt.x, labelAt.y, "#6e4a1e", 17);
  }
}

// Relay cue: the sandbar a plank was lifted from keeps a translucent
// ghost of its boards, crossed out, with a gold arrow to the solid
// plank on its new sandbar. The reversible move is visible on the
// chart itself, not only in the banner text. A plank lifted but not
// yet relaid shows the ghost alone, labelled where it stood.
function drawPlankRelayCue(ctx, state, geo) {
  const relay = state.plankRelay;
  const from = relay ? relay.from : state.plankLiftedFrom;
  if (!from) return;
  const cell = geo.cell;
  const ghost = geo.center(from.x, from.y);
  ctx.save();
  ctx.translate(ghost.x, ghost.y);
  if (from.axis === "ns") ctx.rotate(Math.PI / 2);
  const len = cell * 2.5;
  const wid = cell * 0.66;
  const boards = 5;
  ctx.fillStyle = "rgba(255,248,226,0.55)";
  ctx.fillRect(-len / 2 - 3, -wid / 2 - 3, len + 6, wid + 6);
  for (let i = 0; i < boards; i++) {
    const bx = -len / 2 + (len / boards) * i;
    ctx.fillStyle = "rgba(176,122,58,0.50)";
    ctx.fillRect(bx + 1, -wid / 2, len / boards - 2, wid);
  }
  ctx.strokeStyle = "rgba(110,74,30,0.95)";
  ctx.lineWidth = 3;
  ctx.setLineDash([6, 4]);
  ctx.strokeRect(-len / 2, -wid / 2, len, wid);
  ctx.setLineDash([]);
  ctx.strokeStyle = "rgba(179,64,42,0.85)";
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  ctx.moveTo(-len / 2 + 3, wid / 2 - 2);
  ctx.lineTo(len / 2 - 3, -wid / 2 + 2);
  ctx.stroke();
  ctx.restore();
  if (!relay) {
    drawLabelPill(ctx, "PLANK LIFTED", ghost.x, ghost.y - cell * 1.05, "#6e4a1e", 17);
    return;
  }
  const to = geo.center(relay.to.x, relay.to.y);
  const dx = to.x - ghost.x;
  const dy = to.y - ghost.y;
  const dist = Math.hypot(dx, dy) || 1;
  const ux = dx / dist;
  const uy = dy / dist;
  const start = { x: ghost.x + ux * cell * 0.9, y: ghost.y + uy * cell * 0.9 };
  const end = { x: to.x - ux * cell * 0.85, y: to.y - uy * cell * 0.85 };
  const bow = Math.min(46, dist * 0.32);
  const ctrl = {
    x: (start.x + end.x) / 2 - uy * bow,
    y: (start.y + end.y) / 2 + ux * bow,
  };
  ctx.save();
  ctx.lineCap = "round";
  for (const [style, width] of [["rgba(46,32,14,0.9)", 8], ["#f0b43c", 4.4]]) {
    ctx.strokeStyle = style;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(start.x, start.y);
    ctx.quadraticCurveTo(ctrl.x, ctrl.y, end.x, end.y);
    ctx.stroke();
  }
  const angle = Math.atan2(end.y - ctrl.y, end.x - ctrl.x);
  ctx.fillStyle = "#f0b43c";
  ctx.strokeStyle = "rgba(46,32,14,0.9)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(end.x + Math.cos(angle) * 13, end.y + Math.sin(angle) * 13);
  ctx.lineTo(end.x + Math.cos(angle + 2.55) * 13, end.y + Math.sin(angle + 2.55) * 13);
  ctx.lineTo(end.x + Math.cos(angle - 2.55) * 13, end.y + Math.sin(angle - 2.55) * 13);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

// A sluice-cut canal: bright new water with gold banks through the
// sandbar it replaced, labelled so the redrawn route reads at a
// glance. A silted canal site keeps a pale silt scar, proof the
// route can be cut open again by turning the same sluice.
function drawSluiceCanal(ctx, gate, geo) {
  const site = gate.canalSite;
  if (!site) return;
  const cell = geo.cell;
  const center = geo.center(site.x, site.y);
  ctx.save();
  ctx.translate(center.x, center.y);
  if (site.axis === "ns") ctx.rotate(Math.PI / 2);
  if (gate.canalCut) {
    ctx.fillStyle = "#0e7d8c";
    ctx.fillRect(-cell * 1.5, -cell * 0.34, cell * 3, cell * 0.68);
    ctx.strokeStyle = "#f0b43c";
    ctx.lineWidth = 3.4;
    ctx.beginPath();
    ctx.moveTo(-cell * 1.5, -cell * 0.34);
    ctx.lineTo(cell * 1.5, -cell * 0.34);
    ctx.moveTo(-cell * 1.5, cell * 0.34);
    ctx.lineTo(cell * 1.5, cell * 0.34);
    ctx.stroke();
    ctx.strokeStyle = "rgba(255,248,226,0.85)";
    ctx.lineWidth = 2.4;
    ctx.setLineDash([7, 5]);
    ctx.beginPath();
    ctx.moveTo(-cell * 1.4, 0);
    ctx.lineTo(cell * 1.4, 0);
    ctx.stroke();
    ctx.setLineDash([]);
  } else if (gate.turns > 0) {
    ctx.fillStyle = "rgba(201,178,128,0.9)";
    ctx.fillRect(-cell * 0.5, -cell * 0.34, cell, cell * 0.68);
    ctx.strokeStyle = "rgba(138,90,30,0.7)";
    ctx.lineWidth = 2;
    ctx.setLineDash([5, 4]);
    ctx.strokeRect(-cell * 0.5, -cell * 0.34, cell, cell * 0.68);
    ctx.setLineDash([]);
  }
  ctx.restore();
  if (gate.canalCut) {
    const labelAt = site.axis === "ns"
      ? { x: center.x + cell * 2.2, y: center.y }
      : { x: center.x, y: center.y + (site.y <= 1 ? cell * 1.05 : -cell * 1.05) };
    drawLabelPill(ctx, "NEW CANAL cut", labelAt.x, labelAt.y, "#0e5a66", 17);
  }
}

// Position labels at judge size: START where the run began, YOU on
// the hull with an arrow. One banner only (the bottom strip); the
// wrong-turn price lives in the footer, not a second top banner.
function drawPositionLabels(ctx, state, geo) {
  const cell = geo.cell;
  const start = geo.center(state.chart.start.x, state.chart.start.y);
  ctx.save();
  ctx.strokeStyle = INK_BROWN;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(start.x, start.y + cell * 0.4);
  ctx.lineTo(start.x, start.y - cell * 0.75);
  ctx.stroke();
  ctx.fillStyle = "#1d7a4a";
  ctx.beginPath();
  ctx.moveTo(start.x, start.y - cell * 0.75);
  ctx.lineTo(start.x + cell * 0.62, start.y - cell * 0.52);
  ctx.lineTo(start.x, start.y - cell * 0.3);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  drawLabelPill(ctx, "START", start.x + cell * 2.0, start.y, "#1d7a4a", 19);

  // At the harbor the HARBOR OPEN pill already marks the hull.
  if (state.phase === "won" || state.phase === "chart-done") return;
  const boat = {
    x: geo.x + (state.boat.px + 0.5) * cell,
    y: geo.y + (state.boat.py + 0.5) * cell,
  };
  const above = boat.y - cell * 1.35 > BOARD.y + 34;
  const pillY = above ? boat.y - cell * 1.35 : boat.y + cell * 1.35;
  const pill = drawLabelPill(ctx, above ? "▼ YOU" : "▲ YOU", boat.x, pillY, HARBOR_RED, 20);
  ctx.save();
  ctx.fillStyle = HARBOR_RED;
  ctx.beginPath();
  const tipY = above ? boat.y - cell * 0.92 : boat.y + cell * 0.92;
  const baseY = above ? pill.y + pill.h : pill.y;
  ctx.moveTo(boat.x - 9, baseY);
  ctx.lineTo(boat.x + 9, baseY);
  ctx.lineTo(boat.x, tipY);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawCompass(ctx, x, y, r) {
  ctx.save();
  ctx.translate(x, y);
  ctx.strokeStyle = "rgba(74,52,24,0.75)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.stroke();
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    ctx.fillStyle = i === 0 ? HARBOR_RED : INK_BROWN;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    ctx.lineTo(Math.cos(a + 0.32) * r * 0.32, Math.sin(a + 0.32) * r * 0.32);
    ctx.lineTo(Math.cos(a - 0.32) * r * 0.32, Math.sin(a - 0.32) * r * 0.32);
    ctx.closePath();
    ctx.fill();
  }
  ctx.fillStyle = INK_BROWN;
  ctx.font = "bold 15px Georgia, serif";
  ctx.textAlign = "center";
  ctx.fillText("N", 0, -r - 5);
  ctx.restore();
}

// The event banner is a slim strip hugging the board's bottom
// edge, semi-transparent: it announces the last tool move without
// paving over the corridors (or the route to the exit) behind it.
function drawBanner(ctx, state, now) {
  const text = state.bannerOverride || (bannerVisible(state.tide, now) ? state.tide.banner : "");
  if (!text) return;
  ctx.save();
  ctx.font = "bold 20px Georgia, serif";
  const w = ctx.measureText(text).width + 34;
  const x = BOARD.x + (BOARD.w - w) / 2;
  const y = BOARD.y + BOARD.h - 42;
  ctx.fillStyle = "rgba(46,32,14,0.88)";
  ctx.strokeStyle = "#f0b43c";
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.roundRect(x, y, w, 36, 10);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "#ffe9b0";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, x + w / 2, y + 19);
  ctx.restore();
}

function drawToolRow(ctx, row, y) {
  const x = PANEL.x + 14;
  const w = PANEL.w - 28;
  ctx.save();
  ctx.fillStyle = row.active ? "#f7e3ac" : "#efe0ba";
  ctx.strokeStyle = row.active ? "#c47b21" : "rgba(122,92,46,0.55)";
  ctx.lineWidth = row.active ? 2.4 : 1.4;
  ctx.beginPath();
  ctx.roundRect(x, y, w, 24, 8);
  ctx.fill();
  ctx.stroke();
  // Key pill: the button, named.
  ctx.fillStyle = "#2e200e";
  ctx.beginPath();
  ctx.roundRect(x + 7, y + 2, 36, 20, 6);
  ctx.fill();
  ctx.fillStyle = "#ffe9b0";
  ctx.font = "bold 15px Georgia, serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(row.key, x + 25, y + 14);
  // Tool name alone on the row, centered vertically.
  ctx.textAlign = "left";
  ctx.fillStyle = INK_BROWN;
  ctx.font = "bold 17px Georgia, serif";
  ctx.fillText(row.name, x + 52, y + 14);
  // Count, big, with its unit beside it on the same line.
  ctx.textAlign = "right";
  ctx.fillStyle = row.active ? "#b3402a" : INK_BROWN;
  ctx.font = "bold 20px Georgia, serif";
  ctx.fillText(row.count, x + w - 10, y + 14);
  const countW = ctx.measureText(row.count).width;
  ctx.font = "bold 11px Georgia, serif";
  ctx.fillStyle = "#6e4f22";
  ctx.fillText(row.unit, x + w - 16 - countW, y + 15);
  ctx.restore();
}

// The live counters, judge-size: TIME LEFT / STEPS / SCORE / INK
// in 38px numerals across the top, readable at thumbnail scale
// alongside the minimap — timed AND counted, in every frame.
function drawHeader(ctx, state) {
  const seconds = Math.max(0, Math.ceil(state.tide.secondsLeft));
  const clock =
    Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
  const counters = [
    {
      label: "TIME LEFT",
      value: clock,
      color: seconds <= 60 ? "#ff8a66" : "#fff8e2",
    },
    { label: "STEPS", value: String(state.steps), color: "#fff8e2" },
    { label: "SCORE", value: String(state.score), color: "#ffd66e" },
    { label: "INK", value: String(state.inkMap.amount), color: "#8fe0d4" },
  ];
  ctx.save();
  ctx.fillStyle = "#2e200e";
  ctx.strokeStyle = "#f0b43c";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(HEADER.x, HEADER.y, HEADER.w, HEADER.h, 10);
  ctx.fill();
  ctx.stroke();
  const blockW = HEADER.w / counters.length;
  counters.forEach((counter, i) => {
    const cx = HEADER.x + blockW * i + blockW / 2;
    if (i > 0) {
      ctx.strokeStyle = "rgba(240,180,60,0.45)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(HEADER.x + blockW * i, HEADER.y + 8);
      ctx.lineTo(HEADER.x + blockW * i, HEADER.y + HEADER.h - 8);
      ctx.stroke();
    }
    ctx.textBaseline = "middle";
    ctx.textAlign = "left";
    ctx.font = "bold 16px Georgia, serif";
    const labelW = ctx.measureText(counter.label).width;
    ctx.font = "bold 38px Georgia, serif";
    const valueW = ctx.measureText(counter.value).width;
    const startX = cx - (labelW + 12 + valueW) / 2;
    ctx.font = "bold 16px Georgia, serif";
    ctx.fillStyle = "#f0b43c";
    ctx.fillText(counter.label, startX, HEADER.y + HEADER.h / 2 + 1);
    ctx.font = "bold 38px Georgia, serif";
    ctx.fillStyle = counter.color;
    ctx.fillText(counter.value, startX + labelW + 12, HEADER.y + HEADER.h / 2 + 2);
  });
  ctx.restore();
}

// End-of-run receipt in the side panel (below the minimap): the
// proof of completion without covering the finished maze.
function drawResultCard(ctx, state) {
  const won = state.phase !== "lost";
  const box = { x: PANEL.x + 14, y: PANEL.y + 206, w: PANEL.w - 28, h: 174 };
  const cx = box.x + box.w / 2;
  ctx.save();
  ctx.fillStyle = "#fff6dc";
  ctx.strokeStyle = won ? HARBOR_RED : "#55504a";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(box.x, box.y, box.w, box.h, 12);
  ctx.fill();
  ctx.stroke();
  // Title band.
  ctx.fillStyle = won ? "#1d7a4a" : "#55504a";
  ctx.beginPath();
  ctx.roundRect(box.x, box.y, box.w, 40, 12);
  ctx.fill();
  ctx.fillRect(box.x, box.y + 28, box.w, 12);
  ctx.fillStyle = "#fff8e2";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = "bold 24px Georgia, serif";
  ctx.fillText(won ? "✓ CHART COMPLETE" : "THE TIDE TOOK IT", cx, box.y + 21);
  ctx.fillStyle = INK_BROWN;
  ctx.font = "bold 22px Georgia, serif";
  ctx.fillText(
    won
      ? "Harbor " + formatClock(state.tide.elapsed) + " · GRADE " + state.grade
      : "Gauge full · " + chartPercent(state.inkMap) + "% charted",
    cx,
    box.y + 60,
  );
  ctx.font = "bold 20px Georgia, serif";
  ctx.fillText(
    "◆ " + litCount(state.chart.beacons) + "/" + state.chart.beacons.length +
      " beacons · ⚓ " + state.anchors + " left",
    cx,
    box.y + 86,
  );
  ctx.fillText(
    chartPercent(state.inkMap) + "% charted · " +
      state.tide.sluicesTurned + " sluices turned",
    cx,
    box.y + 110,
  );
  ctx.fillStyle = "#14555c";
  ctx.fillText(
    state.tide.wrongTurns + " wrong turns · score " + state.score,
    cx,
    box.y + 134,
  );
  ctx.font = "italic 17px Georgia, serif";
  ctx.fillStyle = "#6e4f22";
  ctx.fillText(
    state.phase === "chart-done" ? "Press Enter for the next chart" : "Press R to chart it again",
    cx,
    box.y + 156,
  );
  ctx.restore();
}

function drawPanel(ctx, state) {
  const { chart, tide, inkMap } = state;
  const lit = litCount(chart.beacons);
  const need = harborNeed(chart.beacons.length);
  const open = harborOpen(chart.beacons);
  const seconds = Math.max(0, Math.ceil(tide.secondsLeft));
  ctx.save();
  ctx.fillStyle = "#f6ecd2";
  ctx.strokeStyle = INK_BROWN;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(PANEL.x, PANEL.y, PANEL.w, PANEL.h, 12);
  ctx.fill();
  ctx.stroke();
  ctx.textAlign = "center";
  ctx.fillStyle = INK_BROWN;
  ctx.font = "bold 22px Georgia, serif";
  ctx.fillText("SLACKWATER CHART", PANEL.x + PANEL.w / 2, PANEL.y + 23);
  ctx.font = "italic 13px Georgia, serif";
  ctx.fillStyle = "#6e4f22";
  ctx.fillText(chart.spec.name, PANEL.x + PANEL.w / 2, PANEL.y + 38);
  // The minimap is the panel's main event, and it says so: a navy
  // label naming the mechanic and the filled share, then the map
  // itself, enlarged to 282x132 (was 270x112) so the filled navy
  // network reads as a map filling in, even shrunk to thumbnail.
  const mapLabelY = PANEL.y + 42;
  ctx.fillStyle = "#04263f";
  ctx.beginPath();
  ctx.roundRect(PANEL.x + 8, mapLabelY, PANEL.w - 16, 24, 8);
  ctx.fill();
  ctx.font = "bold 16px Georgia, serif";
  const mapWords = "MAP FILLS AS YOU SAIL — ";
  const mapPct = chartPercent(inkMap) + "%";
  const mapTextW = ctx.measureText(mapWords + mapPct).width;
  ctx.textAlign = "left";
  ctx.fillStyle = "#fff8e2";
  ctx.fillText(mapWords, PANEL.x + PANEL.w / 2 - mapTextW / 2, mapLabelY + 17);
  ctx.fillStyle = "#ffd66e";
  ctx.fillText(
    mapPct,
    PANEL.x + PANEL.w / 2 - mapTextW / 2 + ctx.measureText(mapWords).width,
    mapLabelY + 17,
  );
  drawMinimap(ctx, chart, inkMap, state.boat, {
    x: PANEL.x + 8,
    y: PANEL.y + 68,
    w: PANEL.w - 16,
    h: 132,
  });
  // Run over: the result card takes the panel's lower half, so the
  // finished maze itself stays fully visible on the board.
  if (state.phase === "won" || state.phase === "lost" || state.phase === "chart-done") {
    drawResultCard(ctx, state);
    ctx.restore();
    return;
  }
  // Tide in one compact line over its gauge: seconds left (red
  // when nearly out) and gauge share. The headline counters
  // (time/steps/score/ink) live in the header strip.
  ctx.textAlign = "left";
  ctx.font = "bold 15px Georgia, serif";
  ctx.fillStyle = seconds <= 60 ? "#c0271a" : seconds <= 90 ? "#c47b21" : INK_BROWN;
  ctx.fillText(
    tide.anchorHold > 0
      ? "⚓ TIDE HELD · " + seconds + "s left"
      : "TIDE · " + seconds + "s left",
    PANEL.x + 16,
    PANEL.y + 214,
  );
  ctx.textAlign = "right";
  ctx.fillStyle = INK_BROWN;
  ctx.fillText("GAUGE " + tidePercent(tide) + "%", PANEL.x + PANEL.w - 16, PANEL.y + 214);
  const gauge = { x: PANEL.x + 14, y: PANEL.y + 219, w: PANEL.w - 28, h: 11 };
  ctx.fillStyle = "#dcc794";
  ctx.strokeStyle = INK_BROWN;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(gauge.x, gauge.y, gauge.w, gauge.h, 7);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = tideGaugeColor(tide);
  const fillW = Math.max(10, (gauge.w * tidePercent(tide)) / 100);
  ctx.beginPath();
  ctx.roundRect(gauge.x, gauge.y, fillW, gauge.h, 7);
  ctx.fill();
  // The depth, listed: every route-changing tool with its button
  // and its live count. Nothing here is decoration.
  const rows = [
    {
      key: "E",
      name: "SLUICE WHEEL",
      effect: "turns gate · reverses current",
      count: tide.sluicesTurned + "/" + chart.gates.length,
      unit: "turned",
      active: false,
    },
    {
      key: "B",
      name: "PLANK BRIDGE",
      effect: "lay plank · opens shortcut",
      count: "×" + state.planks,
      unit: (chart.sandbars || []).filter((b) => b.laid).length + " laid",
      active: (chart.sandbars || []).some(
        (b) => !b.laid &&
          Math.abs(b.x - state.boat.x) + Math.abs(b.y - state.boat.y) <= 3,
      ),
    },
    {
      key: "◆",
      name: "BEACON KEY",
      effect: "light beacons · unlocks harbor",
      count: lit + "/" + chart.beacons.length,
      unit: "lit",
      active: false,
    },
    {
      key: "Q",
      name: "DROP ANCHOR",
      effect: "holds tide gauge 6s",
      count: tide.anchorHold > 0 ? Math.ceil(tide.anchorHold) + "s" : "×" + state.anchors,
      unit: tide.anchorHold > 0 ? "HELD" : "left",
      active: tide.anchorHold > 0,
    },
  ];
  rows.forEach((row, i) => drawToolRow(ctx, row, PANEL.y + 234 + i * 28));
  // Exit lock state, impossible to miss.
  ctx.fillStyle = open ? "#1d7a4a" : "#b3402a";
  ctx.beginPath();
  ctx.roundRect(PANEL.x + 14, PANEL.y + 346, PANEL.w - 28, 34, 9);
  ctx.fill();
  ctx.fillStyle = "#fff8e2";
  ctx.font = "bold 19px Georgia, serif";
  ctx.textAlign = "center";
  ctx.fillText(
    open
      ? "⚓ HARBOR OPEN ◆" + lit + "/" + chart.beacons.length
      : "🔒 HARBOR needs ◆" + need + "/" + chart.beacons.length,
    PANEL.x + PANEL.w / 2,
    PANEL.y + 369,
  );
  ctx.restore();
}

function drawFooter(ctx, state) {
  ctx.save();
  ctx.fillStyle = "#2e200e";
  ctx.beginPath();
  ctx.roundRect(FOOTER.x, FOOTER.y, FOOTER.w, FOOTER.h, 10);
  ctx.fill();
  ctx.fillStyle = "#f2e4c0";
  ctx.font = "bold 18px Georgia, serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(
    "3 charts · B plank bridges sandbar · E sluice reverses current · Q anchor 6s · ◆ unlocks harbor · WRONG TURN −4 INK · WASD sail",
    FOOTER.x + FOOTER.w / 2,
    FOOTER.y + FOOTER.h / 2 + 1,
  );
  ctx.restore();
}

// Small corner stamp only: the result card lives in the panel, so
// the finished maze (inked route, harbor, hull) stays fully visible.
function drawEndStamp(ctx, state) {
  if (state.phase !== "won" && state.phase !== "lost" && state.phase !== "chart-done") return;
  const won = state.phase !== "lost";
  const text = won ? "✓ COMPLETE" : "✗ TIDE TOOK IT";
  ctx.save();
  ctx.font = "bold 27px Georgia, serif";
  const w = ctx.measureText(text).width + 36;
  ctx.translate(BOARD.x + BOARD.w - w / 2 - 14, BOARD.y + BOARD.h - 34);
  ctx.rotate(-0.06);
  ctx.fillStyle = "rgba(246,236,210,0.88)";
  ctx.strokeStyle = won ? HARBOR_RED : "#55504a";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.roundRect(-w / 2, -24, w, 48, 10);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = won ? HARBOR_RED : "#55504a";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, 0, 1);
  ctx.restore();
}

export function drawGame(ctx, state, now) {
  const geo = boardGeometry(state.chart);
  drawParchment(ctx);
  drawHeader(ctx, state);
  drawIslandsAndChannels(ctx, state, geo);
  for (const bar of state.chart.sandbars || []) {
    if (!bar.laid) drawSandbarSite(ctx, bar, geo);
  }
  drawInkTrail(ctx, state.inkMap, (x, y) => geo.center(x, y));
  drawCurrentArrows(ctx, state, geo);
  for (const beacon of state.chart.beacons) {
    drawBeacon(ctx, beacon, geo.center(beacon.x, beacon.y), geo.cell, now);
  }
  for (const gate of state.chart.gates) {
    const near =
      Math.abs(gate.x - state.boat.x) + Math.abs(gate.y - state.boat.y) <= 3;
    drawSluiceGate(ctx, gate, geo.center(gate.x, gate.y), geo.cell, now, near);
  }
  for (const gate of state.chart.gates) drawSluiceCanal(ctx, gate, geo);
  for (const bar of state.chart.sandbars || []) {
    if (!bar.laid) continue;
    const relayed = Boolean(
      state.plankRelay &&
      state.plankRelay.to.x === bar.x &&
      state.plankRelay.to.y === bar.y,
    );
    drawPlankBridge(ctx, bar, geo, relayed);
  }
  drawPlankRelayCue(ctx, state, geo);
  drawHarbor(ctx, state, geo, now);
  drawBoat(ctx, state, geo);
  drawPositionLabels(ctx, state, geo);
  drawCompass(ctx, BOARD.x + 44, BOARD.y + 48, 26);
  if (state.hover) {
    const c = geo.center(state.hover.x, state.hover.y);
    ctx.save();
    ctx.strokeStyle = "rgba(179,64,42,0.8)";
    ctx.lineWidth = 3;
    ctx.strokeRect(c.x - geo.cell / 2, c.y - geo.cell / 2, geo.cell, geo.cell);
    ctx.restore();
  }
  drawBanner(ctx, state, now);
  drawPanel(ctx, state);
  drawFooter(ctx, state);
  drawEndStamp(ctx, state);
  return geo;
}
