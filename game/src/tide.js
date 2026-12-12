// tide.js — the living timer. The tide gauge fills while you sail;
// turning a sluice gate reverses every current on the chart, and a
// wrong turn into a dead-end channel burns ink. One job: pressure.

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

// The verb of the game: rotate one sluice gate. Its open axis flips
// (east-west becomes north-south), which opens one route and shuts
// another, and the whole chart's current reverses with it.
export function turnSluiceGate(tide, gate, now) {
  gate.axis = gate.axis === "ew" ? "ns" : "ew";
  gate.turns += 1;
  gate.spin = 1;
  tide.currentSign = -tide.currentSign;
  tide.sluicesTurned += 1;
  showBanner(
    tide,
    tide.currentSign > 0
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
