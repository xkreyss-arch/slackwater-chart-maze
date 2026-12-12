// render.js — draws the parchment chart: islands as maze walls,
// water channels as corridors, inked route, sluice gates, current
// arrows, harbor lighthouse, side panel and footer receipt strip.
// One job: make every rule readable in a single 1280x480 frame.

import { cellKey } from "./chart-gen.js";
import { chartPercent, drawMinimap, drawInkTrail, isInked } from "./ink-map.js";
import { drawBeacon, litCount } from "./beacons.js";
import { formatClock, tidePercent, tideGaugeColor, bannerVisible, sluiceAngle } from "./tide.js";

export const VIEW_W = 1280;
export const VIEW_H = 480;
const BOARD = { x: 14, y: 12, w: 884, h: 406 };
const PANEL = { x: 910, y: 12, w: 356, h: 406 };
const FOOTER = { x: 14, y: 426, w: 1252, h: 42 };

const INK_BROWN = "#4a3418";
const PARCHMENT = "#f2e4c0";
const LAND = "#d9bd83";
const LAND_DARK = "#c3a262";
const WATER_SKETCH = "#b9d6c6";
const WATER_INKED = "#17616b";
const WATER_DEEP = "#0f4a56";
const HARBOR_RED = "#b3402a";

export function boardGeometry(chart) {
  const cell = Math.floor(Math.min(BOARD.w / chart.cols, BOARD.h / chart.rows));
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
  for (let y = 0; y < chart.rows; y++) {
    for (let x = 0; x < chart.cols; x++) {
      const px = geo.x + x * cell;
      const py = geo.y + y * cell;
      if (chart.water.has(cellKey(x, y))) {
        ctx.fillStyle = isInked(inkMap, x, y) ? WATER_INKED : WATER_SKETCH;
        ctx.fillRect(px, py, cell + 1, cell + 1);
        if (isInked(inkMap, x, y)) {
          ctx.fillStyle = "rgba(255,255,255,0.10)";
          ctx.fillRect(px, py + cell - 4, cell + 1, 3);
        }
      } else {
        ctx.fillStyle = speckle(x, y) > 0.5 ? LAND : LAND_DARK;
        ctx.fillRect(px, py, cell + 1, cell + 1);
        // Hatching dots on land, deterministic per cell.
        ctx.fillStyle = "rgba(90,64,28,0.35)";
        const s1 = speckle(x * 3 + 1, y * 5 + 2);
        const s2 = speckle(x * 7 + 4, y * 3 + 9);
        ctx.beginPath();
        ctx.arc(px + 4 + s1 * (cell - 8), py + 4 + s2 * (cell - 8), 1.6, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  // Coastline: thick brown edge wherever land meets water. This is
  // the maze wall, and it must read at thumbnail size.
  ctx.strokeStyle = "#6e4f22";
  ctx.lineWidth = Math.max(3, cell * 0.14);
  ctx.lineCap = "round";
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
        if (chart.water.has(cellKey(x + dx, y + dy))) {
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
  ctx.strokeStyle = sign > 0 ? "#0d4a56" : "#c1441e";
  ctx.fillStyle = ctx.strokeStyle;
  ctx.lineWidth = 3.4;
  ctx.lineCap = "round";
  ctx.shadowColor = "rgba(255,250,230,0.9)";
  ctx.shadowBlur = 3;
  for (const c of state.chart.currents) {
    const center = geo.center(c.x, c.y);
    const dx = c.dx * sign;
    const dy = c.dy * sign;
    const len = geo.cell * 0.3;
    const tipX = center.x + dx * len;
    const tipY = center.y + dy * len;
    ctx.beginPath();
    ctx.moveTo(center.x - dx * len, center.y - dy * len);
    ctx.lineTo(tipX, tipY);
    ctx.stroke();
    const angle = Math.atan2(dy, dx);
    ctx.beginPath();
    ctx.moveTo(tipX, tipY);
    ctx.lineTo(tipX - Math.cos(angle - 0.55) * 9, tipY - Math.sin(angle - 0.55) * 9);
    ctx.lineTo(tipX - Math.cos(angle + 0.55) * 9, tipY - Math.sin(angle + 0.55) * 9);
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
  // Wooden planks across the shut axis, gap along the open axis.
  ctx.fillStyle = "#7a4a21";
  ctx.strokeStyle = INK_BROWN;
  ctx.lineWidth = 2;
  const half = cell * 0.52;
  ctx.fillRect(-half, -cell * 0.34, cell * 0.3, cell * 0.68);
  ctx.strokeRect(-half, -cell * 0.34, cell * 0.3, cell * 0.68);
  ctx.fillRect(half - cell * 0.3, -cell * 0.34, cell * 0.3, cell * 0.68);
  ctx.strokeRect(half - cell * 0.3, -cell * 0.34, cell * 0.3, cell * 0.68);
  ctx.fillStyle = "#96602c";
  for (const px of [-half + 3, half - cell * 0.3 + 3]) {
    ctx.fillRect(px, -cell * 0.12, cell * 0.3 - 6, 4);
    ctx.fillRect(px, cell * 0.08, cell * 0.3 - 6, 4);
  }
  ctx.restore();
  // Turning wheel on top: the clickable, readable part.
  ctx.save();
  ctx.translate(center.x, center.y);
  ctx.strokeStyle = "#5c3a16";
  ctx.lineWidth = 3.4;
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
  ctx.fillStyle = "#f0b43c";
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
  // Light beam sweeping the chart: the single focal point.
  const beamAngle = -2.55 + Math.sin(now * 0.7) * 0.16;
  ctx.fillStyle = "rgba(255, 214, 110, 0.38)";
  ctx.beginPath();
  ctx.moveTo(center.x, center.y - cell * 0.55);
  ctx.lineTo(
    center.x + Math.cos(beamAngle - 0.13) * cell * 4.6,
    center.y - cell * 0.55 + Math.sin(beamAngle - 0.13) * cell * 4.6,
  );
  ctx.lineTo(
    center.x + Math.cos(beamAngle + 0.13) * cell * 4.6,
    center.y - cell * 0.55 + Math.sin(beamAngle + 0.13) * cell * 4.6,
  );
  ctx.closePath();
  ctx.fill();
  // Lighthouse tower.
  ctx.translate(center.x, center.y);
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
  // HARBOR label pill, big enough to survive the contact sheet.
  ctx.save();
  ctx.font = "bold 25px Georgia, serif";
  const label = "⚓ HARBOR";
  const w = ctx.measureText(label).width + 22;
  const lx = Math.min(center.x - w / 2, BOARD.x + BOARD.w - w - 6);
  const ly = center.y - cell * 1.75 < BOARD.y + 6 ? center.y + cell * 0.72 : center.y - cell * 1.75;
  ctx.fillStyle = HARBOR_RED;
  ctx.strokeStyle = "#fff3cf";
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.roundRect(lx, ly, w, 36, 9);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "#fff8e2";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(label, lx + w / 2, ly + 19);
  ctx.restore();
}

function drawBoat(ctx, state, geo) {
  const boat = state.boat;
  const center = {
    x: geo.x + (boat.px + 0.5) * geo.cell,
    y: geo.y + (boat.py + 0.5) * geo.cell,
  };
  const cell = geo.cell;
  ctx.save();
  ctx.translate(center.x, center.y);
  ctx.rotate(boat.heading);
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

function drawBanner(ctx, state, now) {
  const text = state.bannerOverride || (bannerVisible(state.tide, now) ? state.tide.banner : "");
  if (!text) return;
  ctx.save();
  ctx.font = "bold 24px Georgia, serif";
  const w = ctx.measureText(text).width + 44;
  const x = BOARD.x + (BOARD.w - w) / 2;
  const y = BOARD.y + BOARD.h - 56;
  ctx.fillStyle = "rgba(46,32,14,0.92)";
  ctx.strokeStyle = "#f0b43c";
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.roundRect(x, y, w, 44, 10);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "#ffe9b0";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, x + w / 2, y + 23);
  ctx.restore();
}

function drawPanel(ctx, state) {
  const { chart, tide, inkMap } = state;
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
  ctx.font = "bold 31px Georgia, serif";
  ctx.fillText("SLACKWATER CHART", PANEL.x + PANEL.w / 2, PANEL.y + 38);
  ctx.font = "italic 19px Georgia, serif";
  ctx.fillStyle = "#6e4f22";
  ctx.fillText(chart.spec.name, PANEL.x + PANEL.w / 2, PANEL.y + 64);
  // Minimap that fills.
  drawMinimap(ctx, chart, inkMap, state.boat, {
    x: PANEL.x + 26,
    y: PANEL.y + 76,
    w: PANEL.w - 52,
    h: 118,
  });
  ctx.fillStyle = INK_BROWN;
  ctx.font = "bold 40px Georgia, serif";
  ctx.textAlign = "left";
  ctx.fillText(chartPercent(inkMap) + "%", PANEL.x + 24, PANEL.y + 238);
  ctx.font = "bold 18px Georgia, serif";
  ctx.fillText("CHARTED", PANEL.x + 112, PANEL.y + 238);
  ctx.font = "bold 38px Georgia, serif";
  ctx.textAlign = "right";
  ctx.fillText(formatClock(tide.secondsLeft), PANEL.x + PANEL.w - 26, PANEL.y + 238);
  // Tide gauge: the timer as a filling bar.
  const gauge = { x: PANEL.x + 26, y: PANEL.y + 252, w: PANEL.w - 52, h: 26 };
  ctx.fillStyle = "#dcc794";
  ctx.strokeStyle = INK_BROWN;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(gauge.x, gauge.y, gauge.w, gauge.h, 8);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = tideGaugeColor(tide);
  const fillW = Math.max(10, (gauge.w * tidePercent(tide)) / 100);
  ctx.beginPath();
  ctx.roundRect(gauge.x, gauge.y, fillW, gauge.h, 8);
  ctx.fill();
  ctx.fillStyle = "#fff8e2";
  ctx.font = "bold 19px Georgia, serif";
  ctx.textAlign = "center";
  ctx.fillText("TIDE GAUGE " + tidePercent(tide) + "%", gauge.x + gauge.w / 2, gauge.y + 19);
  // Counters, big: beacons, steps, ink.
  ctx.fillStyle = INK_BROWN;
  ctx.font = "bold 24px Georgia, serif";
  ctx.textAlign = "left";
  ctx.fillText(
    "◆ " + litCount(chart.beacons) + "/" + chart.beacons.length + " beacons",
    PANEL.x + 26,
    PANEL.y + 312,
  );
  ctx.textAlign = "right";
  ctx.fillText(state.steps + " steps", PANEL.x + PANEL.w - 26, PANEL.y + 312);
  ctx.textAlign = "left";
  ctx.fillText("INK " + inkMap.amount, PANEL.x + 26, PANEL.y + 346);
  ctx.textAlign = "right";
  ctx.fillText("score " + state.score, PANEL.x + PANEL.w - 26, PANEL.y + 346);
  // Badge: the criterion-2 receipt, as a number.
  ctx.fillStyle = "#14555c";
  ctx.beginPath();
  ctx.roundRect(PANEL.x + 26, PANEL.y + 356, PANEL.w - 52, 38, 9);
  ctx.fill();
  ctx.fillStyle = "#ffe9b0";
  ctx.font = "bold 20px Georgia, serif";
  ctx.textAlign = "center";
  ctx.fillText(
    "SLUICES TURNED " + tide.sluicesTurned + " · WRONG " + tide.wrongTurns,
    PANEL.x + PANEL.w / 2,
    PANEL.y + 382,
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
  ctx.font = "bold 22px Georgia, serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(
    "3 charts · turn sluices to reverse the current · wrong turn −4 ink · WASD sail · click a sluice wheel or click water to chart a course",
    FOOTER.x + FOOTER.w / 2,
    FOOTER.y + FOOTER.h / 2 + 1,
  );
  ctx.restore();
}

function drawEndStamp(ctx, state) {
  if (state.phase !== "won" && state.phase !== "lost" && state.phase !== "chart-done") return;
  const won = state.phase !== "lost";
  ctx.save();
  ctx.translate(BOARD.x + BOARD.w / 2, BOARD.y + 150);
  ctx.rotate(-0.07);
  ctx.strokeStyle = won ? HARBOR_RED : "#55504a";
  ctx.lineWidth = 5;
  ctx.font = "bold 54px Georgia, serif";
  const text = won ? "CHART COMPLETE" : "THE TIDE TOOK IT";
  const w = ctx.measureText(text).width + 52;
  ctx.beginPath();
  ctx.roundRect(-w / 2, -42, w, 84, 12);
  ctx.stroke();
  ctx.fillStyle = won ? HARBOR_RED : "#55504a";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, 0, 2);
  ctx.restore();
  ctx.save();
  ctx.fillStyle = "rgba(246,236,210,0.96)";
  ctx.strokeStyle = INK_BROWN;
  ctx.lineWidth = 3;
  const box = { x: BOARD.x + BOARD.w / 2 - 250, y: BOARD.y + 212, w: 500, h: 128 };
  ctx.beginPath();
  ctx.roundRect(box.x, box.y, box.w, box.h, 12);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = INK_BROWN;
  ctx.textAlign = "center";
  ctx.font = "bold 30px Georgia, serif";
  ctx.fillText(
    won
      ? "Harbor reached in " + formatClock(state.tide.elapsed) + " · grade " + state.grade
      : "Gauge full at " + chartPercent(state.inkMap) + "% charted",
    box.x + box.w / 2,
    box.y + 42,
  );
  ctx.font = "bold 25px Georgia, serif";
  ctx.fillText(
    state.steps + " steps · ◆ " + litCount(state.chart.beacons) + "/" +
      state.chart.beacons.length + " beacons · INK " + state.inkMap.amount + " left",
    box.x + box.w / 2,
    box.y + 80,
  );
  ctx.font = "italic 21px Georgia, serif";
  ctx.fillStyle = "#6e4f22";
  ctx.fillText(
    state.phase === "chart-done" ? "Press Enter for the next chart" : "Press R to chart it again",
    box.x + box.w / 2,
    box.y + 112,
  );
  ctx.restore();
}

export function drawGame(ctx, state, now) {
  const geo = boardGeometry(state.chart);
  drawParchment(ctx);
  drawIslandsAndChannels(ctx, state, geo);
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
  drawHarbor(ctx, state, geo, now);
  drawBoat(ctx, state, geo);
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
