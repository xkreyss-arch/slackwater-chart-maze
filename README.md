# SLACKWATER CHART

**The tide redraws the maze.** This is not a lantern, ember or fog
maze where you reveal a fixed layout and collect keys: the maze
itself is reversible, and you edit it while you sail it. Turn one
sluice gate and it cuts a brand-new canal through a sandbar — land
becomes water, two channels join — while **every current on the
chart reverses**, so the shortcut you just opened also flips every
push that was carrying you home; turn it again and the canal silts
shut. Lay your one scarce plank across a sandbar, then lift it back
and relay the same boards elsewhere: the old shortcut closes, a new
one opens. Progress is ink: every channel you sail turns from pale
pencil sketch to permanent dark ink on the chart and minimap, and
ink is also the resource a wrong turn burns. Light beacons to unlock
the harbor, drop anchor to hold the tide, and ink the route home
before the tide gauge fills. The tools do not spend counters; they
redraw the maze itself — and every redraw has a price somewhere
else on the chart.

You are the chart-keeper of a small sailing boat in a parchment
archipelago. The maze is the water: channels wind between islands,
and every channel you sail turns from pale pencil sketch to permanent
dark ink — on the chart itself and on the side-panel minimap, whose
"% CHARTED" counter fills as you go. The exit is the red-striped
harbor lighthouse, labelled HARBOR, sweeping its beam across the
chart. The run is timed by the tide gauge and counted in steps,
beacons, ink and score, all in large type on the panel.

## How to play

- **WASD / arrow keys** — sail one channel at a time (hold to keep sailing).
- **Mouse click a sluice wheel** (or press **E** / **Space** near one) —
  rotate that gate 90 degrees. It **cuts a new canal** through its
  sandbar, joining two channels that needed a long sail around (the
  gold-banked `NEW CANAL cut` water), its open axis flips, and
  **every current arrow on the chart reverses**. Turn the same
  sluice again and the canal **silts shut**, restoring the old
  route. Which sluice you turn chooses where the new route appears,
  but the reversed current is the price everywhere.
- **Mouse click water** — chart a course there and sail it automatically.
- **Currents** (white arrows) push your hull one extra channel when you
  enter them. After a sluice turn they push the other way — the same
  channel can carry you home or strand you.
- **Beacons** (gold diamonds in side channels) are the harbor keys:
  the harbor stays locked until all but one are lit (the panel and
  the harbor label both show `HARBOR needs ◆x/y`). Lighting one also
  refills ink and eases the tide back.
- **B — lay, lift and move a plank bridge** (or click a dashed
  sandbar / a laid plank near you): you carry a limited stock of
  planks. Laying one across a narrow sandbar joins the two channels
  it separates and opens a shortcut route that was land a second
  ago, labelled `PLANK laid · B lift`. Press **B** beside it again
  to **lift it back into stock** — the shortcut closes — and relay
  the same boards across a different sandbar. One plank, redrawn
  routes all run long; the panel counts stock left vs laid. After a
  relay the chart keeps a crossed-out ghost of the lifted plank with
  a gold arrow to its new sandbar, labelled `PLANK LIFTED → RELAID`,
  so the moved shortcut is visible at a glance.
- **Q — drop anchor**: freezes the tide gauge and the currents for
  6 seconds. Anchor stock is limited per chart (panel: DROP ANCHOR).
- **Wrong turns cost**: entering a dead-end channel burns 4 ink, and
  sailing itself slowly spends ink. Run out of ink, or let the tide
  gauge fill, and the chart is lost.
- **R** restarts the chart, **Enter** advances after a harbor arrival.

Three charts of growing size and sluice count: The Shallows,
The Drowning Roads, and The Long Slack. Finish a chart for a grade
(S/A/B/C) from beacons lit, ink left, tide left and steps taken.

## Running

Open `game/index.html` in a desktop browser (any static server, or
`file://`). Fully offline: no network requests, no libraries, all art
drawn on canvas, all sound synthesized with WebAudio.

`node main.ts` copies `game/` and `screenshots/` into
`$MAKEFUN_OUTPUT_DIR` (default `/output`) and writes `dossier.json`
via `buildDossier` from `vendor/makefun-game.ts`.

## Source layout

- `game/src/chart-gen.js` — archipelago generation: carve channels,
  place harbor, sluice gates and current cells from a seed.
- `game/src/tide.js` — tide gauge, sluice canal cutting/silting
  (`cutSluiceCanalThroughSandbar`, `siltOldChannelShut`), current
  reversal, wrong-turn ink cost.
- `game/src/ink-map.js` — inked channels, chart percent, minimap, trail.
- `game/src/beacons.js` — beacon placement and lighting rewards.
- `game/src/planks.js` — sandbar sites scored by the sail they save,
  reversible plank laying/lifting/relaying
  (`liftPlankBackToStock`, `relayPlankToNewSandbar`).
- `game/src/render.js` — parchment chart, islands, gates, lighthouse,
  boat, HUD panel and footer receipt strip.
- `game/src/input.js` — keyboard helm and mouse gate/course clicks.
- `game/src/audio.js` — synthesized bell, water, creak and chimes.
- `game/src/main.js` — boot, state machine, sailing loop, shot presets.
- `main.ts` — entrypoint: copy game + screenshots, build the dossier.
- `vendor/makefun-game.ts` — kit library, copied unchanged.

Screenshot states are deterministic: `game/index.html?shot=cover`,
`?shot=gate`, `?shot=big` and `?shot=win` render fixed-seed frames.
