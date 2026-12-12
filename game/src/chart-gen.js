// chart-gen.js — generates the archipelago maze: water channels carved
// between parchment islands, with a harbor, sluice gates and beacons.
// One job: turn a seed + level spec into a solvable chart.

export const CHARTS = [
  { name: "Chart I: The Shallows", cols: 25, rows: 11, gates: 3, beacons: 4, anchors: 2, planks: 2, sandbars: 4, tideSeconds: 150, ink: 110, seed: 1201 },
  { name: "Chart II: The Drowning Roads", cols: 29, rows: 13, gates: 5, beacons: 5, anchors: 2, planks: 2, sandbars: 5, tideSeconds: 185, ink: 135, seed: 3475 },
  { name: "Chart III: The Long Slack", cols: 33, rows: 15, gates: 7, beacons: 6, anchors: 3, planks: 3, sandbars: 6, tideSeconds: 220, ink: 165, seed: 9021 },
];

export const DIRS = [
  { name: "north", dx: 0, dy: -1, axis: "ns" },
  { name: "east", dx: 1, dy: 0, axis: "ew" },
  { name: "south", dx: 0, dy: 1, axis: "ns" },
  { name: "west", dx: -1, dy: 0, axis: "ew" },
];

export function cellKey(x, y) {
  return x + "," + y;
}

export function seededRandom(seed) {
  let state = (seed >>> 0) || 1;
  return function nextRandom() {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    state >>>= 0;
    return state / 4294967296;
  };
}

export function shuffleWith(list, rand) {
  const copy = list.slice();
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy;
}

// Carve a perfect maze on the odd lattice: land everywhere, then a
// depth-first walk digs water channels two cells at a time.
export function carveChannels(cols, rows, rand) {
  const water = new Set();
  const stack = [{ x: 1, y: 1 }];
  water.add(cellKey(1, 1));
  while (stack.length > 0) {
    const here = stack[stack.length - 1];
    const options = [];
    for (const dir of DIRS) {
      const nx = here.x + dir.dx * 2;
      const ny = here.y + dir.dy * 2;
      if (nx > 0 && ny > 0 && nx < cols - 1 && ny < rows - 1 && !water.has(cellKey(nx, ny))) {
        options.push({ dir, nx, ny });
      }
    }
    if (options.length === 0) {
      stack.pop();
      continue;
    }
    const pick = options[Math.floor(rand() * options.length)];
    water.add(cellKey(here.x + pick.dir.dx, here.y + pick.dir.dy));
    water.add(cellKey(pick.nx, pick.ny));
    stack.push({ x: pick.nx, y: pick.ny });
  }
  return water;
}

// Knock a few extra walls through so the chart has loops: a pure tree
// maze makes every sluice gate a hard lock, loops make it a route choice.
export function openLoops(water, cols, rows, rand, count) {
  let opened = 0;
  let guard = 0;
  while (opened < count && guard < 400) {
    guard++;
    const x = 1 + Math.floor(rand() * (cols - 2));
    const y = 1 + Math.floor(rand() * (rows - 2));
    if (water.has(cellKey(x, y))) continue;
    const horizontal = water.has(cellKey(x - 1, y)) && water.has(cellKey(x + 1, y));
    const vertical = water.has(cellKey(x, y - 1)) && water.has(cellKey(x, y + 1));
    if (horizontal !== vertical) {
      water.add(cellKey(x, y));
      opened++;
    }
  }
  return opened;
}

export function waterNeighbors(water, x, y) {
  const out = [];
  for (const dir of DIRS) {
    const nx = x + dir.dx;
    const ny = y + dir.dy;
    if (water.has(cellKey(nx, ny))) out.push({ x: nx, y: ny, dir });
  }
  return out;
}

export function placeHarbor(water, cols, rows) {
  // Harbor sits on the far shore: the water cell nearest the top-right
  // corner, so the run always crosses the whole chart.
  let best = null;
  let bestScore = -Infinity;
  for (const key of water) {
    const [x, y] = key.split(",").map(Number);
    const score = x * 2 - y * 3;
    if (score > bestScore) {
      bestScore = score;
      best = { x, y };
    }
  }
  return best;
}

export function findRoute(chart, from, to, passable) {
  const prev = new Map();
  const queue = [from];
  prev.set(cellKey(from.x, from.y), null);
  while (queue.length > 0) {
    const here = queue.shift();
    if (here.x === to.x && here.y === to.y) break;
    for (const next of waterNeighbors(chart.water, here.x, here.y)) {
      const key = cellKey(next.x, next.y);
      if (prev.has(key)) continue;
      if (passable && !passable(here, next, next.dir)) continue;
      prev.set(key, here);
      queue.push(next);
    }
  }
  if (!prev.has(cellKey(to.x, to.y))) return null;
  const route = [];
  let cursor = to;
  while (cursor) {
    route.unshift({ x: cursor.x, y: cursor.y });
    cursor = prev.get(cellKey(cursor.x, cursor.y));
  }
  return route;
}

function spacedPicks(candidates, count, minGap) {
  const picked = [];
  for (const cell of candidates) {
    if (picked.length >= count) break;
    const farEnough = picked.every(
      (p) => Math.abs(p.x - cell.x) + Math.abs(p.y - cell.y) >= minGap,
    );
    if (farEnough) picked.push(cell);
  }
  return picked;
}

export function placeSluiceGates(chart, spec, rand) {
  const route = findRoute(chart, chart.start, chart.harbor, null) || [];
  const onRoute = new Set(route.map((c) => cellKey(c.x, c.y)));
  const candidates = [];
  for (const key of chart.water) {
    const [x, y] = key.split(",").map(Number);
    if (x === chart.start.x && y === chart.start.y) continue;
    if (x === chart.harbor.x && y === chart.harbor.y) continue;
    const degree = waterNeighbors(chart.water, x, y).length;
    if (degree < 2) continue;
    // Prefer gates on the true route: turning one must matter.
    candidates.push({ x, y, weight: (onRoute.has(key) ? 0 : 10) + rand() * 6 });
  }
  candidates.sort((a, b) => a.weight - b.weight);
  const picked = spacedPicks(candidates, spec.gates, 4);
  return picked.map((cell, i) => {
    const neighbors = waterNeighbors(chart.water, cell.x, cell.y);
    const hasEW = neighbors.some((n) => n.dir.axis === "ew");
    const hasNS = neighbors.some((n) => n.dir.axis === "ns");
    return {
      id: i,
      x: cell.x,
      y: cell.y,
      // A gate starts open along the axis the channel already runs,
      // so the chart is sailable before the first turn.
      axis: hasEW && !hasNS ? "ew" : hasNS && !hasEW ? "ns" : i % 2 === 0 ? "ew" : "ns",
      turns: 0,
      spin: 0,
    };
  });
}

export function placeCurrentCells(chart, gates, rand) {
  const gateKeys = new Set(gates.map((g) => cellKey(g.x, g.y)));
  const currents = [];
  for (const key of chart.water) {
    if (gateKeys.has(key)) continue;
    const [x, y] = key.split(",").map(Number);
    if (x === chart.start.x && y === chart.start.y) continue;
    if (x === chart.harbor.x && y === chart.harbor.y) continue;
    const neighbors = waterNeighbors(chart.water, x, y);
    if (neighbors.length !== 2) continue;
    if (rand() > 0.18) continue;
    const dir = neighbors[Math.floor(rand() * neighbors.length)].dir;
    currents.push({ x, y, dx: dir.dx, dy: dir.dy });
  }
  return currents;
}

export function generateChart(levelIndex, seedOverride) {
  const spec = CHARTS[levelIndex];
  const rand = seededRandom(seedOverride != null ? seedOverride : spec.seed);
  const water = carveChannels(spec.cols, spec.rows, rand);
  openLoops(water, spec.cols, spec.rows, rand, 3 + levelIndex * 2);
  const chart = {
    levelIndex,
    spec,
    cols: spec.cols,
    rows: spec.rows,
    water,
    start: { x: 1, y: spec.rows - 2 },
    harbor: null,
    gates: [],
    currents: [],
    beacons: [],
    sandbars: [],
    totalWater: water.size,
  };
  if (!water.has(cellKey(chart.start.x, chart.start.y))) {
    chart.start = { x: 1, y: 1 };
  }
  chart.harbor = placeHarbor(water, spec.cols, spec.rows);
  chart.gates = placeSluiceGates(chart, spec, rand);
  chart.currents = placeCurrentCells(chart, chart.gates, rand);
  chart.solution = findRoute(chart, chart.start, chart.harbor, null) || [];
  return chart;
}

export function gateAt(chart, x, y) {
  return chart.gates.find((g) => g.x === x && g.y === y) || null;
}

export function currentAtCell(chart, x, y) {
  return chart.currents.find((c) => c.x === x && c.y === y) || null;
}

export function isDeadEnd(chart, x, y) {
  if (x === chart.start.x && y === chart.start.y) return false;
  if (x === chart.harbor.x && y === chart.harbor.y) return false;
  return waterNeighbors(chart.water, x, y).length === 1;
}
