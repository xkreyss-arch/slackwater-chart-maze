// input.js — helm controls: WASD / arrow keys sail, B lays or lifts
// a movable plank bridge, Q drops anchor, E or Space turns the
// nearest sluice gate (cutting or silting its canal), mouse clicks
// a gate, a plank or water. One job: keyboard + mouse.

const KEY_DIRS = {
  ArrowUp: { dx: 0, dy: -1, name: "north", axis: "ns" },
  KeyW: { dx: 0, dy: -1, name: "north", axis: "ns" },
  ArrowRight: { dx: 1, dy: 0, name: "east", axis: "ew" },
  KeyD: { dx: 1, dy: 0, name: "east", axis: "ew" },
  ArrowDown: { dx: 0, dy: 1, name: "south", axis: "ns" },
  KeyS: { dx: 0, dy: 1, name: "south", axis: "ns" },
  ArrowLeft: { dx: -1, dy: 0, name: "west", axis: "ew" },
  KeyA: { dx: -1, dy: 0, name: "west", axis: "ew" },
};

export function bindHelm(canvas, board, handlers) {
  const held = new Set();

  function onKeyDown(event) {
    if (event.repeat) {
      if (KEY_DIRS[event.code]) event.preventDefault();
      return;
    }
    const dir = KEY_DIRS[event.code];
    if (dir) {
      event.preventDefault();
      held.add(event.code);
      handlers.onSail(dir);
      return;
    }
    if (event.code === "KeyE" || event.code === "Space") {
      event.preventDefault();
      handlers.onTurnNearestGate();
    } else if (event.code === "KeyB") {
      event.preventDefault();
      handlers.onLayPlank();
    } else if (event.code === "KeyQ") {
      event.preventDefault();
      handlers.onDropAnchor();
    } else if (event.code === "KeyR") {
      handlers.onRestart();
    } else if (event.code === "Enter") {
      handlers.onConfirm();
    }
  }

  function onKeyUp(event) {
    held.delete(event.code);
  }

  function heldDirection() {
    for (const code of held) {
      if (KEY_DIRS[code]) return KEY_DIRS[code];
    }
    return null;
  }

  function canvasPoint(event) {
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    return {
      x: (event.clientX - rect.left) * scaleX,
      y: (event.clientY - rect.top) * scaleY,
    };
  }

  function onClick(event) {
    const point = canvasPoint(event);
    const cell = board.cellAtPoint(point.x, point.y);
    if (cell) handlers.onCellClick(cell.x, cell.y);
    else handlers.onPanelClick(point.x, point.y);
  }

  function onMove(event) {
    const point = canvasPoint(event);
    handlers.onHover(board.cellAtPoint(point.x, point.y));
  }

  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);
  canvas.addEventListener("click", onClick);
  canvas.addEventListener("mousemove", onMove);

  return {
    heldDirection,
    dispose() {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      canvas.removeEventListener("click", onClick);
      canvas.removeEventListener("mousemove", onMove);
    },
  };
}

export function nearestGate(gates, boat) {
  let best = null;
  let bestDist = Infinity;
  for (const gate of gates) {
    const dist = Math.abs(gate.x - boat.x) + Math.abs(gate.y - boat.y);
    if (dist < bestDist) {
      bestDist = dist;
      best = gate;
    }
  }
  return bestDist <= 3 ? best : null;
}
