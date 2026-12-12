// tide.js — the living timer and the sluice topology tool. The tide
// gauge fills while you sail; turning a sluice gate cuts a brand-new
// canal through a nearby sandbar (or silts that canal shut again),
// flips the gate's open axis and reverses every current — one turn
// redraws the route network and the price of sailing it. A wrong
// turn into a dead-end channel burns ink. One job: pressure that
// reshapes the maze.

import { cellKey, findRoute } from "./chart-gen.js";

export const WRONG_TURN_INK_COST = 4;
export const STEP_INK_EVERY = 2;

export function createTide(spec) {
  return {
    secondsLeft: spec.tideSeconds,
    secondsTotal: spec.tideSeconds,
    elapsed: 0,
    // +1 currents run as drawn, -1 every arrow on the chart flips.
    currentSign: 1,
    sluicesTurned: 0,
    wrongTurns: 0,
    // Seconds the dropped anchor still holds the gauge frozen.
    anchorHold: 0,
    banner: "",
    bannerUntil: 0,
  };
}

export function tidePhase(tide) {
  const used = 1 - tide.secondsLeft / tide.secondsTotal;
  if (used < 0.34) return "low water";
  if (used < 0.67) return "rising";
  if (used < 0.9) return "high water";
  return "the gauge is nearly full";
}

export function tidePercent(tide) {
  const used = 1 - tide.secondsLeft / tide.secondsTotal;
  return Math.max(0, Math.min(100, Math.round(used * 100)));
}

export function formatClock(seconds) {
  const whole = Math.max(0, Math.ceil(seconds));
  const minutes = Math.floor(whole / 60);
  const rest = whole % 60;
  return String(minutes).padStart(2, "0") + ":" + String(rest).padStart(2, "0");
}

export const ANCHOR_HOLD_SECONDS = 6;

export function advanceTide(tide, dt) {
  tide.elapsed += dt;
  if (tide.anchorHold > 0) {
    // Anchor down: the gauge is held, the clock is not. Any time
    // past the hold spills back onto the gauge.
    const held = Math.min(tide.anchorHold, dt);
    tide.anchorHold -= held;
    dt -= held;
    if (dt <= 0) return false;
  }
  tide.secondsLeft = Math.max(0, tide.secondsLeft - dt);
  return tide.secondsLeft <= 0;
}

// Drop anchor: freeze the tide gauge (and the currents) for a few
// seconds. Stock is limited per chart, so it is a spent decision.
export function dropAnchor(tide, now) {
  tide.anchorHold = ANCHOR_HOLD_SECONDS;
  showBanner(tide, "ANCHOR DOWN — tide held " + ANCHOR_HOLD_SECONDS + "s", now, 2.4);
  return tide.anchorHold;
}

export function showBanner(tide, text, now, seconds) {
  tide.banner = text;
  tide.bannerUntil = now + (seconds || 2.4);
}

export function bannerVisible(tide, now) {
  return tide.banner !== "" && now < tide.bannerUntil;
}

// The land cell a sluice can cut through: a narrow sandbar near the
// gate with water on both opposite sides, scored by the sail the
// new canal saves minus its distance from the gate. Each gate owns
// one canal site, so choosing WHICH sluice to turn chooses where
// the new route appears — and turning it again silts it shut.
export function findSluiceCanalSite(chart, gate) {
  if (gate.canalSite) return gate.canalSite;
  const barKeys = new Set((chart.sandbars || []).map((b) => cellKey(b.x, b.y)));
  // One canal per sluice: never claim another gate's cut site.
  for (const other of chart.gates || []) {
    if (other !== gate && other.canalSite) {
      barKeys.add(cellKey(other.canalSite.x, other.canalSite.y));
    }
  }
  let best = null;
  let bestScore = -Infinity;
  for (let y = 1; y < chart.rows - 1; y++) {
    for (let x = 1; x < chart.cols - 1; x++) {
      if (chart.water.has(cellKey(x, y)) || barKeys.has(cellKey(x, y))) continue;
      const ew = chart.water.has(cellKey(x - 1, y)) && chart.water.has(cellKey(x + 1, y));
      const ns = chart.water.has(cellKey(x, y - 1)) && chart.water.has(cellKey(x, y + 1));
      if (ew === ns) continue;
      const dist = Math.abs(x - gate.x) + Math.abs(y - gate.y);
      if (dist > 7) continue;
      if (Math.abs(x - chart.start.x) + Math.abs(y - chart.start.y) < 3) continue;
      if (Math.abs(x - chart.harbor.x) + Math.abs(y - chart.harbor.y) < 3) continue;
      const sideA = ew ? { x: x - 1, y } : { x, y: y - 1 };
      const sideB = ew ? { x: x + 1, y } : { x, y: y + 1 };
      const around = findRoute(chart, sideA, sideB, null);
      const saving = around ? around.length - 3 : 0;
      if (saving < 4) continue;
      // Prefer a canal the player can see being cut: not buried
      // in the bottom rows under the banner strip.
      const buried = y >= chart.rows - 2 ? 40 : y === chart.rows - 3 ? 15 : 0;
      const score = saving - dist * 2 - buried;
      if (score > bestScore) {
        bestScore = score;
        best = { x, y, axis: ew ? "ew" : "ns", saving };
      }
    }
  }
  gate.canalSite = best;
  return best;
}

// Cut the canal: the sandbar cell joins the water network, joining
// two channels that needed a long sail around a second ago. The
// maze gains a route that did not exist when the chart was drawn.
export function cutSluiceCanalThroughSandbar(chart, gate) {
  const site = findSluiceCanalSite(chart, gate);
  if (!site || gate.canalCut) return null;
  gate.canalCut = true;
  chart.water.add(cellKey(site.x, site.y));
  return site;
}

// Silt the canal shut: the cut cell leaves the water network and
// the old long way round is the only route again. Fully reversible
// — turn the same sluice once more and the canal reopens.
export function siltOldChannelShut(chart, gate) {
  const site = gate.canalSite;
  if (!site || !gate.canalCut) return null;
  gate.canalCut = false;
  chart.water.delete(cellKey(site.x, site.y));
  return site;
}

export function sluiceCanalTopology(gate) {
  return {
    openAxis: gate.axis,
    siltedAxis: gate.axis === "ew" ? "ns" : "ew",
    canalCut: Boolean(gate.canalCut),
    canalSite: gate.canalSite || null,
  };
}

// The verb of the game: rotate one sluice gate. Its open axis flips
// (east-west becomes north-south), it cuts its canal through the
// sandbar — or silts that canal shut — and the whole chart's
// current reverses with it. Route, topology and price all change
// in one turn, and every part of it can be turned back.
export function turnSluiceGate(tide, gate, now, chart) {
  gate.axis = gate.axis === "ew" ? "ns" : "ew";
  gate.turns += 1;
  gate.spin = 1;
  tide.currentSign = -tide.currentSign;
  tide.sluicesTurned += 1;
  let canalNote = "";
  if (chart) {
    if (gate.canalCut) {
      if (siltOldChannelShut(chart, gate)) canalNote = "canal silted shut";
    } else if (cutSluiceCanalThroughSandbar(chart, gate)) {
      canalNote = "new canal cut";
    }
  }
  showBanner(
    tide,
    canalNote === "new canal cut"
      ? "SLUICE CUT A NEW CANAL — current reversed too"
      : canalNote === "canal silted shut"
        ? "CANAL SILTED SHUT — turn again to reopen it"
        : tide.currentSign > 0
          ? "SLUICE TURNED — current runs with the arrows"
          : "TIDE TURNING — sluices reverse the current",
    now,
    2.6,
  );
  return gate;
}

export function sluiceAngle(gate, now) {
  const base = gate.axis === "ew" ? 0 : Math.PI / 2;
  if (gate.spin > 0) {
    const ease = 1 - gate.spin;
    return base - (Math.PI / 2) * (1 - ease * ease);
  }
  return base;
}

export function decayGateSpin(gates, dt) {
  for (const gate of gates) {
    if (gate.spin > 0) gate.spin = Math.max(0, gate.spin - dt * 2.2);
  }
}

// A gate cell can only be crossed along its open axis. Entering it
// across the shut axis is refused: turn the sluice or sail around.
export function gateAllows(gate, dir) {
  if (!gate) return true;
  return gate.axis === dir.axis;
}

export function currentVector(tide, cell) {
  if (!cell) return null;
  return { dx: cell.dx * tide.currentSign, dy: cell.dy * tide.currentSign };
}

export function chargeWrongTurn(tide, ink, now) {
  tide.wrongTurns += 1;
  ink.amount = Math.max(0, ink.amount - WRONG_TURN_INK_COST);
  showBanner(tide, "WRONG TURN — dead channel, −" + WRONG_TURN_INK_COST + " ink", now, 2.2);
  return ink.amount;
}

export function chargeStepInk(tide, ink, steps) {
  if (steps % STEP_INK_EVERY === 0) {
    ink.amount = Math.max(0, ink.amount - 1);
  }
  return ink.amount;
}

export function tideGaugeColor(tide) {
  const pct = tidePercent(tide);
  if (pct < 55) return "#1d7a72";
  if (pct < 82) return "#c47b21";
  return "#b3402a";
}
