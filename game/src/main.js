// main.js — boot, state machine and the sailing loop.
// Turn a sluice gate to reverse the current, ink the water route to
// the harbor lighthouse before the tide gauge fills; a wrong turn
// into a dead channel burns ink. One job: run the game.

import {
  CHARTS, generateChart, gateAt, currentAtCell, isDeadEnd,
  findRoute, seededRandom, cellKey,
} from "./chart-gen.js";
import {
  createTide, advanceTide, turnSluiceGate, gateAllows, currentVector,
  chargeWrongTurn, chargeStepInk, decayGateSpin, showBanner,
} from "./tide.js";
import { createInkMap, inkCell, inkSoundings, chartPercent } from "./ink-map.js";
import { placeBeacons, beaconAt, lightBeacon, litCount } from "./beacons.js";
import { drawGame, boardGeometry, VIEW_W, VIEW_H } from "./render.js";
import { bindHelm, nearestGate } from "./input.js";
import { createChartAudio } from "./audio.js";

const canvas = document.getElementById("chart");
canvas.width = VIEW_W;
canvas.height = VIEW_H;
const ctx = canvas.getContext("2d");
const audio = createChartAudio();
const params = new URLSearchParams(location.search);
const shot = params.get("shot");
const seedParam = params.get("seed") ? Number(params.get("seed")) : null;

let state = null;
let helm = null;
let lastFrame = performance.now();
let course = [];
let moveCooldown = 0;

function headingFor(dx, dy) {
  return Math.atan2(dy, dx);
}

function newRun(levelIndex, seed) {
  const chart = generateChart(levelIndex, seed != null ? seed : undefined);
  const rand = seededRandom((seed != null ? seed : CHARTS[levelIndex].seed) + 77);
  chart.beacons = placeBeacons(chart, chart.spec, rand);
  const inkMap = createInkMap(chart, chart.spec.ink);
  inkCell(inkMap, chart.start.x, chart.start.y);
  return {
    chart,
    inkMap,
    tide: createTide(chart.spec),
    boat: {
      x: chart.start.x,
      y: chart.start.y,
      px: chart.start.x,
      py: chart.start.y,
      heading: headingFor(1, 0),
    },
    steps: 0,
    score: 0,
    phase: "play",
    grade: "—",
    hover: null,
    bannerOverride: "",
    frozen: false,
    visitedDeadEnds: new Set(),
    startedAt: performance.now() / 1000,
  };
}

function nowSeconds() {
  return performance.now() / 1000;
}

function computeScore() {
  const timeBonus = Math.round(state.tide.secondsLeft) * 5;
  const beaconBonus = litCount(state.chart.beacons) * 250;
  const inkBonus = state.inkMap.amount * 10;
  return Math.max(0, beaconBonus + inkBonus + timeBonus - state.steps * 2);
}

function gradeFor(score) {
  if (score >= 2600) return "S";
  if (score >= 2000) return "A";
  if (score >= 1400) return "B";
  return "C";
}

function passable(from, to, dir) {
  if (!state.chart.water.has(cellKey(to.x, to.y))) return false;
  if (!gateAllows(gateAt(state.chart, to.x, to.y), dir)) return false;
  if (!gateAllows(gateAt(state.chart, from.x, from.y), dir)) return false;
  return true;
}

function finishChart() {
  state.score = computeScore();
  state.grade = gradeFor(state.score);
  state.phase = state.chart.levelIndex >= CHARTS.length - 1 ? "won" : "chart-done";
  audio.harborBell();
}

function loseChart(reason) {
  state.phase = "lost";
  state.score = computeScore();
  showBanner(state.tide, reason, nowSeconds(), 4);
  audio.tideLost();
}

function onEnterCell(x, y, viaCurrent) {
  const fresh = inkCell(state.inkMap, x, y);
  const beacon = beaconAt(state.chart.beacons, x, y);
  if (beacon) {
    const reward = lightBeacon(beacon, state.inkMap, state.tide);
    showBanner(
      state.tide,
      "BEACON LIT +" + reward.ink + " ink, tide eases " + reward.tide + "s",
      nowSeconds(),
      2.4,
    );
    audio.beaconLit();
  }
  if (x === state.chart.harbor.x && y === state.chart.harbor.y) {
    finishChart();
    return;
  }
  if (isDeadEnd(state.chart, x, y) && fresh) {
    chargeWrongTurn(state.tide, state.inkMap, nowSeconds());
    audio.wrongTurn();
    course = [];
  }
  if (state.inkMap.amount <= 0) {
    loseChart("OUT OF INK — the chart fades");
    return;
  }
  if (!viaCurrent) {
    const cell = currentAtCell(state.chart, x, y);
    const vector = currentVector(state.tide, cell);
    if (vector) {
      const nx = x + vector.dx;
      const ny = y + vector.dy;
      const dir = { dx: vector.dx, dy: vector.dy, axis: vector.dx !== 0 ? "ew" : "ns" };
      if (passable({ x, y }, { x: nx, y: ny }, dir)) {
        showBanner(state.tide, "CURRENT TAKES THE HULL — pushed one channel", nowSeconds(), 1.8);
        audio.currentPush();
        sailStep(dir, true);
      }
    }
  }
}

function sailStep(dir, viaCurrent) {
  if (state.phase !== "play") return false;
  const from = { x: state.boat.x, y: state.boat.y };
  const to = { x: from.x + dir.dx, y: from.y + dir.dy };
  if (!state.chart.water.has(cellKey(to.x, to.y))) {
    audio.bumpShore();
    course = [];
    return false;
  }
  if (!passable(from, to, dir)) {
    showBanner(state.tide, "SLUICE SHUT THAT WAY — click its wheel to turn it", nowSeconds(), 2.2);
    audio.bumpShore();
    course = [];
    return false;
  }
  state.boat.x = to.x;
  state.boat.y = to.y;
  state.boat.heading = headingFor(dir.dx, dir.dy);
  state.steps += 1;
  chargeStepInk(state.tide, state.inkMap, state.steps);
  if (!viaCurrent) audio.sailStep();
  onEnterCell(to.x, to.y, viaCurrent);
  state.score = computeScore();
  return true;
}

function turnGate(gate) {
  if (!gate || state.phase !== "play") return;
  turnSluiceGate(state.tide, gate, nowSeconds());
  audio.sluiceCreak();
  course = [];
}

function chartCourseTo(x, y) {
  if (state.phase !== "play") return;
  const route = findRoute(state.chart, state.boat, { x, y }, passable);
  if (!route || route.length < 2) {
    showBanner(state.tide, "NO OPEN WATER THAT WAY — turn a sluice first", nowSeconds(), 2.2);
    return;
  }
  course = route.slice(1);
}

function followCourse() {
  if (course.length === 0) return;
  const next = course[0];
  const dir = {
    dx: Math.sign(next.x - state.boat.x),
    dy: Math.sign(next.y - state.boat.y),
    axis: next.x !== state.boat.x ? "ew" : "ns",
  };
  if (Math.abs(next.x - state.boat.x) + Math.abs(next.y - state.boat.y) !== 1) {
    course = [];
    return;
  }
  course.shift();
  sailStep(dir, false);
}

function startLevel(levelIndex) {
  state = newRun(levelIndex, seedParam);
  course = [];
  moveCooldown = 0;
  if (helm) helm.dispose();
  helm = bindHelm(canvas, { cellAtPoint: (x, y) => boardGeometry(state.chart).cellAtPoint(x, y) }, {
    onSail(dir) {
      audio.unlock();
      course = [];
      sailStep(dir, false);
    },
    onTurnNearestGate() {
      audio.unlock();
      turnGate(nearestGate(state.chart.gates, state.boat));
    },
    onRestart() {
      startLevel(state.chart.levelIndex);
    },
    onConfirm() {
      if (state.phase === "chart-done") startLevel(state.chart.levelIndex + 1);
      else if (state.phase === "won" || state.phase === "lost") startLevel(0);
    },
    onCellClick(x, y) {
      audio.unlock();
      const gate = gateAt(state.chart, x, y);
      if (gate) turnGate(gate);
      else chartCourseTo(x, y);
    },
    onPanelClick() {
      audio.unlock();
    },
    onHover(cell) {
      state.hover = cell;
    },
  });
}

// ---- Deterministic screenshot states (?shot=cover|gate|big|win) ----
// Fixed seeds, fixed progress: the same render every run, so the
// dossier screenshots are honest frames of this exact game.

function sailAlongSolution(fraction) {
  const route = state.chart.solution;
  const stop = Math.max(2, Math.floor(route.length * fraction));
  for (let i = 1; i < stop; i++) {
    const cell = route[i];
    inkCell(state.inkMap, cell.x, cell.y);
    inkSoundings(state.inkMap, state.chart, cell.x, cell.y, 2);
  }
  const here = route[Math.min(stop, route.length - 1)];
  const before = route[Math.max(0, stop - 1)];
  state.boat.x = here.x;
  state.boat.y = here.y;
  state.boat.px = here.x;
  state.boat.py = here.y;
  state.boat.heading = headingFor(here.x - before.x || 1, here.y - before.y);
  state.steps = stop + 34;
  return here;
}

function presetShot(kind) {
  if (kind === "cover") {
    state = newRun(1, 3475);
    sailAlongSolution(0.52);
    state.tide.secondsLeft = state.tide.secondsTotal - 83;
    state.tide.elapsed = 83;
    state.tide.sluicesTurned = 2;
    state.tide.wrongTurns = 1;
    state.inkMap.amount = 74;
    state.chart.beacons.forEach((b, i) => { b.lit = i < 3; });
    state.bannerOverride = "Click a sluice wheel — it reverses the current";
  } else if (kind === "gate") {
    state = newRun(1, 3475);
    sailAlongSolution(0.38);
    const gate = state.chart.gates
      .slice()
      .sort(
        (a, b) =>
          Math.abs(a.x - state.boat.x) + Math.abs(a.y - state.boat.y) -
          (Math.abs(b.x - state.boat.x) + Math.abs(b.y - state.boat.y)),
      )[0];
    inkSoundings(state.inkMap, state.chart, gate.x, gate.y, 1);
    gate.axis = gate.axis === "ew" ? "ns" : "ew";
    gate.turns = 1;
    state.tide.currentSign = -1;
    state.tide.sluicesTurned = 3;
    state.tide.wrongTurns = 2;
    state.tide.secondsLeft = state.tide.secondsTotal - 121;
    state.tide.elapsed = 121;
    state.inkMap.amount = 58;
    state.chart.beacons.forEach((b, i) => { b.lit = i < 2; });
    state.bannerOverride = "TIDE TURNING — sluices reverse the current";
  } else if (kind === "big") {
    state = newRun(2, 9021);
    sailAlongSolution(0.3);
    state.tide.secondsLeft = state.tide.secondsTotal - 64;
    state.tide.elapsed = 64;
    state.tide.sluicesTurned = 1;
    state.tide.wrongTurns = 0;
    state.inkMap.amount = 121;
    state.chart.beacons.forEach((b, i) => { b.lit = i < 2; });
    state.bannerOverride = "Chart III — seven sluices, one harbor";
  } else if (kind === "win") {
    state = newRun(2, 9021);
    sailAlongSolution(1);
    for (const cell of state.chart.solution) {
      inkSoundings(state.inkMap, state.chart, cell.x, cell.y, 2);
    }
    state.boat.x = state.chart.harbor.x;
    state.boat.y = state.chart.harbor.y;
    state.boat.px = state.chart.harbor.x;
    state.boat.py = state.chart.harbor.y;
    state.boat.heading = headingFor(1, -0.4);
    state.tide.elapsed = 161;
    state.tide.secondsLeft = state.tide.secondsTotal - 161;
    state.tide.sluicesTurned = 5;
    state.tide.wrongTurns = 2;
    state.inkMap.amount = 63;
    state.steps = 148;
    state.chart.beacons.forEach((b, i) => { b.lit = i < 5; });
    state.score = computeScore();
    state.grade = gradeFor(state.score);
    state.phase = "won";
  }
  state.frozen = true;
  state.score = state.score || computeScore();
}

function frame(nowMs) {
  const dt = Math.min(0.05, (nowMs - lastFrame) / 1000);
  lastFrame = nowMs;
  if (state && !state.frozen) {
    if (state.phase === "play") {
      if (advanceTide(state.tide, dt)) {
        loseChart("TIDE GAUGE FULL — harbor missed");
      }
      moveCooldown -= dt;
      if (moveCooldown <= 0) {
        const held = helm ? helm.heldDirection() : null;
        if (held) {
          sailStep(held, false);
          moveCooldown = 0.17;
        } else if (course.length > 0) {
          followCourse();
          moveCooldown = 0.16;
        }
      }
    }
    decayGateSpin(state.chart.gates, dt);
    // Smooth hull glide toward the logical cell.
    state.boat.px += (state.boat.x - state.boat.px) * Math.min(1, dt * 10);
    state.boat.py += (state.boat.y - state.boat.py) * Math.min(1, dt * 10);
  }
  const renderNow = state && state.frozen ? 12.5 : nowMs / 1000;
  if (state) drawGame(ctx, state, renderNow);
  requestAnimationFrame(frame);
}

if (shot) {
  presetShot(shot);
  drawGame(ctx, state, 12.5);
  document.title = "SLACKWATER CHART — " + shot + " " + chartPercent(state.inkMap) + "%";
} else {
  startLevel(0);
}
requestAnimationFrame(frame);
