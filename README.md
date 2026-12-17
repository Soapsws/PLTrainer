# Movement trainer

An offline movement practice tool that runs in your browser.

## Play the demo

Players can open a hosted demo URL in their browser. Node.js and npm are for building or running the source locally. To host the demo, run the production build and serve the generated `dist/` folder on a static site host.

## Run from source

Install [Node.js 24 LTS](https://nodejs.org/en/download) with npm. From a fresh checkout, run:

```sh
git clone https://github.com/Soapsws/Powerline.io-Trainer.git
cd Powerline.io-Trainer
npm ci
npm run dev
```

Open the URL printed by Vite. The server listens on `127.0.0.1:5173` by default. Press **Ctrl+C** in the terminal to stop it. On later launches, run `npm run dev` from the same folder. Run `npm ci` again if the lockfile changes. It installs the locked dependencies and replaces any existing `node_modules`. Installation needs npm registry access. The app runs locally without a backend, an account, or API keys.

If port 5173 is in use, stop the old dev server or run `npm run dev -- --port 5188`. Saved maps belong to the browser and exact origin, so return to the same host and port to reopen the same library. Use a private window to try a fresh library, or export maps via **JSON** before clearing site data.

## Maps

The demo starts with an empty library. Select **New map** or **Import map** to get started. Existing browser libraries keep their saved maps.

Each map has **Play**, **Edit**, **Player settings**, **JSON**, **Colors**, and **Delete** controls. Click its row to preview it. Scroll at the pointer to zoom the preview and drag to pan. Star a map to pin it above unstarred maps. **JSON** lets you view, copy, or download the map definition.

In the editor, drag walls to move them, use their four arrow handles to resize them, or enter exact values. Scroll to zoom and drag empty space to pan.

Every map has a **Countdown** field in seconds in the editor. The default is 0. The run timer, movement, and Survival hotspot timing start when the countdown finishes. During play, the arena fills the browser viewport, with the HUD and results on translucent overlays. Press **X** to cycle through Snake, Snake + X-Ray, and X-Ray Only.

The map preview, editor, JSON, and simulation use trainer world units. One editor grid interval equals one world unit. The decorative floor dots repeat every 0.416 world units, and screen pixels per world unit vary with zoom and viewport. Diagnostics reports distances in world units and speeds in world units per second. The player score is measured in points.

Personal bests are saved per map in the browser and shown in the Maps list and preview. Survival tracks longest time, Tracer tracks highest path accuracy on ended attempts, and Navigation is verified when you reach the goal. Freestyle has no personal best. Saving changes to the course resets its record. Renaming a map or changing its countdown keeps the record.

## Gamemodes

- **Freestyle** is the default for new maps. Practice until you collide. Older maps with a goal open as **Navigation** and finish when the head reaches that goal.
- **Tracer** starts at the first point of an ordered cardinal path. In the editor, choose **Draw trace**, click the start, drag to aim, and press **Space** to commit each vertex. Use **Move corners** to reshape the path. The end box follows the last vertex by default. Drag the box to move it, drag its arrow handles to resize it, or enter exact values under **End box**. **Follow trace end** restores automatic placement. The run ends on head contact with the box or on collision. The box does not alter the target path, so extend that path if a relocated box requires a connector you want to score. Accuracy pairs nearby samples of the two paths in travel order, using each sample at most once. A detour reduces accuracy until you rejoin and start earning credit again. Live accuracy compares against the part of the target reached so far. Final accuracy includes the whole target, including skipped sections. The difficulty sets the full-credit distance. Beyond that distance, credit falls quadratically to zero at one world unit of error.
- **Play to Create Trace** records your route from the editor’s shared spawn. Press **Space** to finish before colliding. **Confirm** replaces the target trace in the draft, **Retry** restarts recording, and **Exit** returns to the draft. Use **Save map** to keep the new trace.
- **Survival** measures time until collision. Switching a map to Survival pre-places three square hotspots. Drag a center to move a hotspot or its lower-right handle to resize it. Use **Place hotspot** to add more. The inspector lets you set the first warning, warning duration, lethal duration, and optional repeat period. In play the warning expands to fill the square, then becomes lethal on head contact.

The JSON editor supports `mode`, `trace` (an array of `{x,y}` vertices), `goal` (an optional Tracer end box), and `hotspots`. Hotspot timing fields (`start`, `warning`, `active`, and optional `repeat`) use seconds. The existing `radius` field stores half the side length of the square.

Changing gamemodes asks for confirmation and removes the outgoing mode’s goal, trace, or hotspots from the draft. Save the draft to update the library. The arena, walls, food, and shared spawn carry over when you use the mode selector. Tracer derives its playable start and direction from the first segment while keeping the shared spawn available for the other modes.

## Provisional rules

**Calibrated rubbing v1** runs every map, including maps saved with an older physics setting. Its rubbing model is fitted to food-free telemetry. Food speed remains provisional and is added separately. See [CALIBRATION.md](CALIBRATION.md) for the fit and [REFERENCE_PHYSICS.md](REFERENCE_PHYSICS.md) for the historical sources behind provisional rules.

Set **Starting score** and **Additional latency** with the map’s **Player settings** button or in its editor. Both values travel with the map JSON and default to 0. Zero points starts with a 2-unit body, and each 10 points adds 0.30 units. If the full starting body cannot fit behind the spawn, the tail stays at the end of the available space while the body grows to the configured length. The body has its score-based width from spawn. Previously saved scores, player sizes, and latency values carry over when the library loads. **Additional latency** sets the nominal local input delay in milliseconds. Each accepted turn samples up to 15 ms of jitter on either side of that delay, with a floor of 0 ms.

For food practice, add an optional `"food": [{"x": 10, "y": 8}]` field to a room's JSON. Positions use the same world units as obstacles. Pickups reset with each run.

## Development checks

```sh
npm test
npm run build
```

The build checks TypeScript and writes the static site to `dist/`.

## Manual check

- Create two rooms, edit/save/cancel geometry, then refresh and verify names and previews.
- Import exported JSON via paste and file; reject invalid schema without changing saved rooms.
- Play, steer with arrows and WASD, die, inspect death marker, respawn, change the starting score in the map editor, and exit.
- Check keyboard shortcuts do not fire while editing fields or using a modal.
- Inspect a 120 Hz desktop Chromium display with a long body and obstacles before claiming 120 FPS performance.
