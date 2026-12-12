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
  chargeWrongTurn, chargeStepInk, decayGateSpin, showBanner, dropAnchor,
} from "./tide.js";
import { createInkMap, inkCell, inkSoundings, chartPercent } from "./ink-map.js";
import { placeBeacons, beaconAt, lightBeacon, litCount, harborNeed, harborOpen } from "./beacons.js";
import {
  placeSandbars, sandbarAt, nearestSandbar, layPlank, laidCount,
  nearestLaidPlank, liftPlankBackToStock, relayPlankToNewSandbar,
} from "./planks.js";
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
  chart.sandbars = placeSandbars(chart, chart.spec, rand);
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
    anchors: chart.spec.anchors,
    planks: chart.spec.planks,
    phase: "play",
    grade: "—",
    hover: null,
    plankLiftedFrom: null,
    plankRelay: null,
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
  const plankBonus = laidCount(state.chart) * 100;
  return Math.max(0, beaconBonus + inkBonus + timeBonus + plankBonus - state.steps * 2);
}

function gradeFor(score) {
  if (score >= 2600) return "S";
  if (score >= 2000) return "A";
  if (score >= 1400) return "B";
  return "C";
}

function passable(from, to, dir) {
  if (!state.chart.water.has(cellKey(to.x, to.y))) return false;
  // The harbor chain: no entry until enough beacons are lit.
  if (
    to.x === state.chart.harbor.x &&
    to.y === state.chart.harbor.y &&
    !harborOpen(state.chart.beacons)
  ) {
    return false;
  }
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
    const lit = litCount(state.chart.beacons);
    const need = harborNeed(state.chart.beacons.length);
    showBanner(
      state.tide,
      lit === need
        ? "HARBOR OPEN — ◆" + lit + "/" + state.chart.beacons.length + " beacons lit"
        : "BEACON LIT ◆" + lit + "/" + need + " for harbor · +" + reward.ink + " ink",
      nowSeconds(),
      2.6,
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
  if (!viaCurrent && state.tide.anchorHold <= 0) {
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
    const harborLocked =
      to.x === state.chart.harbor.x &&
      to.y === state.chart.harbor.y &&
      !harborOpen(state.chart.beacons);
    showBanner(
      state.tide,
      harborLocked
        ? "HARBOR LOCKED — needs ◆" + harborNeed(state.chart.beacons.length) +
          "/" + state.chart.beacons.length + " beacons lit"
        : "SLUICE SHUT THAT WAY — click its wheel to turn it",
      nowSeconds(),
      2.4,
    );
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

function dropAnchorTool() {
  if (state.phase !== "play" || state.tide.anchorHold > 0) return;
  if (state.anchors <= 0) {
    showBanner(state.tide, "NO ANCHORS LEFT — the tide runs", nowSeconds(), 2.2);
    audio.bumpShore();
    return;
  }
  state.anchors -= 1;
  dropAnchor(state.tide, nowSeconds());
  audio.anchorDrop();
  course = [];
}

// Lift a laid plank back into stock: the shortcut closes and the
// same boards can be relayed across another sandbar. The plank is
// a movable piece of the maze, not a spent counter.
function liftPlankTool(bar) {
  if (!liftPlankBackToStock(state.chart, bar)) return;
  state.planks += 1;
  // Remember where the boards stood: the chart keeps a ghost there
  // until they are relaid, then an arrow marks the move.
  state.plankLiftedFrom = { x: bar.x, y: bar.y, axis: bar.axis };
  state.plankRelay = null;
  showBanner(
    state.tide,
    "PLANK LIFTED — shortcut closed, B relays it elsewhere",
    nowSeconds(),
    2.6,
  );
  audio.sluiceCreak();
  course = [];
  state.score = computeScore();
}

// B is one reversible verb: beside a laid plank it lifts it back;
// beside an unbridged sandbar it lays one, joining two channels
// into a shortcut route that was land a second ago.
function layPlankTool(clicked) {
  if (state.phase !== "play") return;
  if (clicked && clicked.laid) {
    const d = Math.abs(clicked.x - state.boat.x) + Math.abs(clicked.y - state.boat.y);
    if (d <= 3) liftPlankTool(clicked);
    else showBanner(state.tide, "TOO FAR TO LIFT — sail beside the plank, press B", nowSeconds(), 2.4);
    return;
  }
  const laidNear = nearestLaidPlank(state.chart, state.boat, 2);
  const unlaidNear = nearestSandbar(state.chart, state.boat, 3);
  if (laidNear && (!unlaidNear || state.planks <= 0)) {
    liftPlankTool(laidNear);
    return;
  }
  const bar = clicked && !clicked.laid ? clicked : unlaidNear;
  if (!bar) {
    showBanner(state.tide, "NO SANDBAR NEAR — sail to a dashed sandbar, press B", nowSeconds(), 2.4);
    audio.bumpShore();
    return;
  }
  const dist = Math.abs(bar.x - state.boat.x) + Math.abs(bar.y - state.boat.y);
  if (dist > 3) {
    showBanner(state.tide, "TOO FAR TO LAY A PLANK — sail closer to the sandbar", nowSeconds(), 2.4);
    audio.bumpShore();
    return;
  }
  if (state.planks <= 0) {
    showBanner(state.tide, "NO PLANKS LEFT — B beside a laid plank lifts it back", nowSeconds(), 2.4);
    audio.bumpShore();
    return;
  }
  state.planks -= 1;
  layPlank(state.chart, bar);
  inkCell(state.inkMap, bar.x, bar.y, false);
  const liftedFrom = state.plankLiftedFrom;
  state.plankRelay =
    liftedFrom && (liftedFrom.x !== bar.x || liftedFrom.y !== bar.y)
      ? { from: liftedFrom, to: { x: bar.x, y: bar.y, axis: bar.axis } }
      : null;
  state.plankLiftedFrom = null;
  showBanner(state.tide, "PLANK LAID — shortcut open, B lifts & moves it", nowSeconds(), 2.6);
  audio.sluiceCreak();
  course = [];
  state.score = computeScore();
}

function turnGate(gate) {
  if (!gate || state.phase !== "play") return;
  // Never silt a canal shut under the hull.
  if (
    gate.canalCut && gate.canalSite &&
    state.boat.x === gate.canalSite.x && state.boat.y === gate.canalSite.y
  ) {
    showBanner(state.tide, "CANAL OCCUPIED — sail clear before silting it", nowSeconds(), 2.4);
    audio.bumpShore();
    return;
  }
  turnSluiceGate(state.tide, gate, nowSeconds(), state.chart);
  if (gate.canalCut && gate.canalSite) {
    inkCell(state.inkMap, gate.canalSite.x, gate.canalSite.y, false);
  }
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
    onDropAnchor() {
      audio.unlock();
      dropAnchorTool();
    },
    onLayPlank() {
      audio.unlock();
      layPlankTool(null);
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
      const bar = sandbarAt(state.chart, x, y);
      if (gate) turnGate(gate);
      else if (bar) layPlankTool(bar);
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

// Shot presets lay real planks through the same code path as play:
// nearest sandbar to the boat, tie-broken by the sail it saves.
function presetLayPlank() {
  const bars = state.chart.sandbars
    .filter((b) => !b.laid)
    .sort((a, b) => {
      const da = Math.abs(a.x - state.boat.x) + Math.abs(a.y - state.boat.y);
      const db = Math.abs(b.x - state.boat.x) + Math.abs(b.y - state.boat.y);
      return da - db || (a.axis === b.axis ? b.saving - a.saving : a.axis === "ew" ? -1 : 1);
    });
  if (bars.length > 0 && state.planks > 0) {
    state.planks -= 1;
    layPlank(state.chart, bars[0]);
    inkCell(state.inkMap, bars[0].x, bars[0].y, false);
  }
}

// The big-chart shot shows a real relay: the plank first bridges the
// nearer sandbar, is lifted back (shortcut closes), and the same
// boards are relaid across the next sandbar — ghost, arrow and label
// on the chart mark the move the player just made.
function presetRelayPlank() {
  const byBoat = state.chart.sandbars
    .filter((b) => !b.laid)
    .sort((a, b) => {
      const da = Math.abs(a.x - state.boat.x) + Math.abs(a.y - state.boat.y);
      const db = Math.abs(b.x - state.boat.x) + Math.abs(b.y - state.boat.y);
      return da - db || (a.axis === b.axis ? b.saving - a.saving : a.axis === "ew" ? -1 : 1);
    });
  if (byBoat.length < 2 || state.planks <= 0) return;
  const toBar = byBoat[0];
  const fromBar = byBoat
    .slice(1)
    .filter((b) => {
      const gap = Math.abs(b.x - toBar.x) + Math.abs(b.y - toBar.y);
      return gap >= 4 && gap <= 7;
    })
    // Prefer a cross-axis origin: its vertical ghost boards read as a
    // different, abandoned bridge next to the horizontal solid plank.
    .sort((a, b) => (a.axis === b.axis ? b.saving - a.saving : a.axis === "ns" ? -1 : 1))[0];
  if (!fromBar) return;
  state.planks -= 1;
  layPlank(state.chart, fromBar);
  inkCell(state.inkMap, fromBar.x, fromBar.y, false);
  relayPlankToNewSandbar(state.chart, fromBar, toBar);
  inkCell(state.inkMap, toBar.x, toBar.y, false);
  state.plankRelay = {
    from: { x: fromBar.x, y: fromBar.y, axis: fromBar.axis },
    to: { x: toBar.x, y: toBar.y, axis: toBar.axis },
  };
}

function presetShot(kind) {
  if (kind === "cover") {
    state = newRun(1, 3475);
    sailAlongSolution(0.52);
    state.tide.secondsLeft = 47;
    state.tide.elapsed = state.tide.secondsTotal - 47;
    state.tide.sluicesTurned = 2;
    state.tide.wrongTurns = 1;
    state.tide.anchorHold = 4.2;
    state.anchors = 1;
    state.inkMap.amount = 74;
    state.chart.beacons.forEach((b, i) => { b.lit = i < 3; });
    presetLayPlank();
    state.bannerOverride = "B lays a PLANK — shortcut route open";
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
    // A real sluice turn through the play code path: it cuts this
    // gate's new canal through its sandbar and reverses currents.
    turnSluiceGate(state.tide, gate, 0, state.chart);
    if (gate.canalSite) {
      inkCell(state.inkMap, gate.canalSite.x, gate.canalSite.y, false);
      inkSoundings(state.inkMap, state.chart, gate.canalSite.x, gate.canalSite.y, 1);
    }
    state.tide.sluicesTurned = 3;
    state.tide.wrongTurns = 2;
    state.tide.secondsLeft = state.tide.secondsTotal - 121;
    state.tide.elapsed = 121;
    state.inkMap.amount = 58;
    state.chart.beacons.forEach((b, i) => { b.lit = i < 2; });
    state.anchors = 2;
    state.bannerOverride = "SLUICE CUT A NEW CANAL — old route redrawn";
  } else if (kind === "big") {
    state = newRun(2, 9021);
    sailAlongSolution(0.42);
    state.tide.secondsLeft = state.tide.secondsTotal - 64;
    state.tide.elapsed = 64;
    state.tide.sluicesTurned = 1;
    state.tide.wrongTurns = 0;
    state.inkMap.amount = 121;
    state.chart.beacons.forEach((b, i) => { b.lit = i < 2; });
    presetRelayPlank();
    state.bannerOverride = "PLANK LIFTED → RELAID — same boards, new shortcut";
  } else if (kind === "win") {
    state = newRun(2, 9021);
    sailAlongSolution(1);
    // A full survey run: branches explored for beacons before the
    // harbor chain lifted, so almost every channel is inked.
    const onSolution = new Set(state.chart.solution.map((c) => cellKey(c.x, c.y)));
    for (const key of state.chart.water) {
      const [x, y] = key.split(",").map(Number);
      if (onSolution.has(key) || (x * 7 + y * 13) % 17 !== 0) {
        inkCell(state.inkMap, x, y, false);
      }
    }
    state.boat.x = state.chart.harbor.x;
    state.boat.y = state.chart.harbor.y;
    state.boat.px = state.chart.harbor.x;
    state.boat.py = state.chart.harbor.y;
    state.boat.heading = headingFor(1, -0.4);
    state.tide.elapsed = 132;
    state.tide.secondsLeft = state.tide.secondsTotal - 132;
    state.tide.sluicesTurned = 5;
    state.tide.wrongTurns = 2;
    state.anchors = 1;
    state.inkMap.amount = 102;
    state.steps = 164;
    state.chart.beacons.forEach((b) => { b.lit = true; });
    presetLayPlank();
    presetLayPlank();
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
