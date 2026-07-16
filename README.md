# SKIPPING STONES — v3 · complete

A quiet 3D stone-skipping game. One lake, one hand, hundreds of stones.
Built as a single monolithic `index.html` with Three.js — no build step, no assets,
everything (terrain, water, stones, hand, sound) is procedural.

**v2:** forgiving stone targeting (no more pixel-hunting), the game plays fully
even when the browser refuses pointer lock (opening the file directly, iframes, after
pressing esc — the cursor aims, click-drag looks), a small reticle when the mouse is
captured, `e` also picks up the stone you're looking at, clearer first-session hints,
and the jetty is walkable — throw from the end of the deck.

**v3.3 — the low sidearm:** hold **`c` to crouch** — the release height is yours, and it
matters: the same modest throw that slaps down at nine metres from standing kisses the
water clean at eight from a crouch and runs half again as long. The arm now visibly
winds with the pull-back, stones settle into the grip by their size, and Eli no longer
waits for some arbitrary count — meet him, he says *"Throw a few. I'll watch."*, and
three throws where he can see are enough.

**v3.2 — way-finding & legs:** the notebook's journal now opens with a handwritten
*today —* line that always knows the next step (find the old man, the poster on the
jetty, the next event, the next water), rare whispered nudges if you seem stuck, the
Open now unlocks by simply throwing enough even if you never linger near Eli, and
**shift runs** — no meter, your legs just give out quietly and you hear your breath
(push the touch stick to its edge, or the VR stick fully, for the same).

**v3.1 — presence & the other hand:** footfalls (sand, loose stone, concrete, and the
hollow knock of the jetty boards), a skyline in The Cut's haze, and proper left-handed
play — the setting existed, now the game notices a lefty sweep and offers it.

**v3 — the full campaign.** The Stillwater Open is only the local shore event now.
Winning it starts the ladder the design document promised: **North Quarry** (cold, dense
stones, echoing walls), **Kasa Inlet** (wide tidal water, wind, long target courses),
**Mirror Basin** (dead-calm dawn, thin air — stones carry further), **The Cut** (an urban
canal, crowds close to the water), and finally **Grey Sound** — heavy waves, a dark sky,
and Eli waiting with one stone. Each venue genuinely alters the throwing problem: wind,
wave height, air, stone character, even the echo of a good skip. Two new competition
modes complete the set from the document: **Call Your Line** (declare ring → plate → bell
before you throw; strike it in order) and **Stones Drawn** (six stones laid on a table,
both skippers read the same set). Rivals remember you between matches, the notebook
gains a *series* page for travel and entries, replays show a faint ghost of your best
throw, and the credits wait at the far end of the ladder — after which the game returns
you, as it must, to the first beach.

**v2.1:** a real windup — pull the hand back and sweep across for more pace and a calmer
release (the notebook may eventually call it a "long run-up"); a faint glint keeps far
stones visible; passing clouds breathe across the light; low mist drifts over the water
on pale mornings; the moon lays a glitter path at night; leaves blow through autumn wind;
wildflowers in the meadow; a loon calls at dusk; Jun practises strange throws at the
lagoon once you've settled in; the tournament poster now closes properly (walk away,
esc, or click outside it).

## Run

Open `index.html` in a modern browser (it loads Three.js from a CDN), or serve the folder:

```
python3 -m http.server 8741
# → http://localhost:8741
```

Landscape is the preferred throwing orientation. Works on desktop, touch, and VR (WebXR).

## How to play

Walk the shore. Look at a stone. Pick it up. Feel it. Throw it.

**Desktop**
- `w a s d` — walk · mouse — look (click open water once to capture the pointer;
  everything also works without capturing — the cursor aims, click-drag looks)
- **left-handed?** notebook › settings › hand mirrors the whole rig — and if your
  sweeps consistently go the other way, the game will quietly suggest it
- look at a stone (it glows faintly) and click, or press `e` — you crouch and pick it up
- `e` / right-click while holding — bring the stone up and look at it; move the mouse to turn it in your fingers
- right-drag — adjust grip (roll / tilt) · mouse wheel — seat the stone deeper or shallower
- **hold left button, sweep the mouse, release** — that is the throw. The speed, path,
  curvature and late snap of your hand become velocity, loft, curve and spin.
- `shift` — run (until your legs quietly give out) · `c` — crouch for the low sidearm
- `g` — put the stone down · `r` — watch the last throw again · `n` — notebook
- `esc` during a replay — back to the shore

**Touch**
- left thumb — walk · drag — look · tap a stone — pick it up
- touch near your hand, sweep, and lift — throw
- while inspecting: drag to turn the stone

**VR (WebXR)**
- "enter vr" appears bottom-left when a headset is available
- point at a stone and pull the trigger to take it (or physically reach down and squeeze)
- hold the trigger, swing your arm, let go of the trigger as you release — the stone
  leaves your hand with your real tracked velocity and wrist spin
- left stick — move · right stick — snap turn · point at the jetty poster to enter the Open

## The game

There is no tutorial, only the lake. Throw until the water starts telling you things.
Someone down the shore skips stones better than you will ever manage. Talk to them, or don't.
A poster near the jetty mentions **THE STILLWATER OPEN — QUALIFIER, SATURDAY**:
pure skip, distance, target skip, and — eventually — one stone. Win the Open and word
travels: five more waters will have you (notebook › series), ending at the Grey Sound
Championship. Losing is never final; relaxing mode never disappears; every venue can be
wandered freely once it knows your name.

Wind matters. Rain wets the stones. Evening light makes the water hard to read.
Thin stones from the west beach turn over in crosswind. The notebook (`n`) remembers
what you've noticed, your bests, and — after enough throws — the shape of your own hand.

Progress saves to `localStorage`.

## Dev notes

- All systems live in `index.html`, organised by section: Weather / Sky / Terrain / Water /
  Stones / Hand / Gesture / Physics / Interaction / Eli / Jun / Targets / Opponents /
  Competition / Replay / Notebook / VR / Loop.
- `window.DBG` exposes every system in the console for poking at
  (e.g. `DBG.Weather.set('moon', true)`, `DBG.Competition.start(0)`).

## Tests

Headless end-to-end tests drive the real game (pickup, synthetic gestures, physics,
competition, targets, jetty, `file://` loading) in `tests/`:

```
npm i          # once — installs playwright-core only
npm test       # all suites
npm run test:core | test:physics | test:competition | test:world | test:shots
```

Browsers are found automatically in the local `ms-playwright` cache (or installed Chrome).
`test:shots` writes a screenshot tour to `tests/shots/` for visual review.
Notes for agents: headless tabs throttle `requestAnimationFrame`, so physics assertions
step the simulation synchronously via `DBG.Physics.update(1/60)`; headless Chromium
*grants* pointer lock, so aim via `GAME.look` rather than cursor position after any click.
