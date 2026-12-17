# Movement trainer

An original offline movement practice tool. Requires Node 20.19+.

```sh
npm install
npm run dev
npm test
npm run typecheck
npm run build
```

Open the local URL printed by Vite. Maps and each map’s player settings and latest death marker live in this browser’s local storage. Browser data clearance removes them. Each map has **Play**, **Edit**, **JSON**, **Colors**, and **Delete** controls in the Maps panel. Open **JSON** to view, copy, or download the map definition. **Import map** accepts a file or pasted JSON. The editor supports drag to move, dragging the four arrow handles of a selected wall to resize, and exact numeric fields. Scroll over the map to zoom at the pointer, and drag empty space to pan. Changes must pass validation before saving.

A fresh library includes seven starter maps. **Tracer switchbacks** and **Survival bloom** also appear in existing libraries. They can be edited or deleted like any other map. Click anywhere on a map row outside its action buttons to preview it. In the preview, scroll at the pointer to zoom and left-drag to pan. Star a map to pin it above unstarred maps. **Player settings** is below the scrolling map list.

Every map has a **Countdown** field in seconds in the editor. The default is 0. The run timer, movement, and Survival hotspot timing start when the countdown finishes. During play, the arena fills the browser viewport, with the HUD and results on translucent overlays.

The map preview, editor, JSON, and simulation use trainer world units. One editor grid interval equals one world unit. The decorative floor dots repeat every 0.416 world units, and screen pixels per world unit vary with zoom and viewport. Diagnostics reports distances in world units and speeds in world units per second. The Length readout is in score points.

Personal bests are saved per map and physics profile in the browser and shown in the Maps list, preview, and end-run panel. Survival tracks longest time, Tracer tracks highest path accuracy on ended attempts, and Navigation is verified when you reach the goal. Freestyle has no personal best. Saving changes to the course resets its record. Renaming a map or changing its countdown keeps the record.

## Gamemodes

- **Freestyle** is the default for new maps. Practice until you collide. Older maps with a goal open as **Navigation** and finish when the head reaches that goal.
- **Tracer** starts at the first point of an ordered cardinal path. In the editor, choose **Draw trace**, click the start, drag to aim, and press **Space** to commit each vertex. Use **Move corners** to reshape the path. The visible goal box begins at the final vertex, and the run ends when your head enters it or collides. Accuracy compares positions at equal distances along each path. Live accuracy covers the sampled portion, and final accuracy accounts for the full target and extra travel. The difficulty sets the full-credit distance. Beyond that distance, credit falls quadratically to zero at one world unit of error.
- **Play to Create Trace** records your route from the editor’s shared spawn. Press **Space** to finish before colliding. **Confirm** replaces the target trace in the draft, **Retry** restarts recording, and **Exit** returns to the draft. Use **Save map** to keep the new trace.
- **Survival** measures time until collision. Switching a map to Survival pre-places three square hotspots. Drag a center to move a hotspot or its lower-right handle to resize it. Use **Place hotspot** to add more. The inspector lets you set the first warning, warning duration, lethal duration, and optional repeat period. In play the warning expands to fill the square, then becomes lethal on head contact.

The JSON editor supports the same `mode`, `trace` (an array of `{x,y}` vertices), and `hotspots` fields. Hotspot timing fields (`start`, `warning`, `active`, and optional `repeat`) use seconds. The existing `radius` field stores half the side length of the square.

Changing gamemodes asks for confirmation and removes the outgoing mode’s goal, trace, or hotspots from the draft. Save the draft to update the library. The arena, walls, food, and shared spawn carry over when you use the mode selector. Tracer derives its playable start and direction from the first segment while keeping the shared spawn available for the other modes.

## Provisional rules

**Calibrated rubbing v1** is the default for all maps. Older libraries open with the calibrated profile, and **Dalrae reference** can be selected manually in Player settings for any map. A manual selection applies on the next run. The rubbing model is calibrated on food-free telemetry. Food speed remains provisional and is added separately. See [CALIBRATION.md](CALIBRATION.md) for the measured and fitted values and [REFERENCE_PHYSICS.md](REFERENCE_PHYSICS.md) for the reference profile and shared mechanics.

Player settings use starting score. Zero points starts with a 2-unit body, and each 10 points adds 0.30 units. If the full starting body cannot fit behind the spawn, the tail stays at the end of the available space while the body grows to the configured length. The body has its score-based width from spawn. Existing player sizes are converted when loaded. Additional latency sets the nominal local input delay in milliseconds. Each accepted turn samples up to 15 ms of jitter on either side of that delay, with a floor of 0 ms.

For food practice, add an optional `"food": [{"x": 10, "y": 8}]` field to a room's JSON. Positions use the same world units as obstacles. Pickups reset with each run.

Leave Vite running for live reload, or reopen the exact URL printed by a fresh dev server. If the default port is occupied, Vite reports the conflict. Use `npm run dev -- --port 5188` to start on a different port explicitly. The browser stores rooms per origin, so keep using the same host and port to see the same rooms.

The app makes no network calls during ordinary use. It uses local system fonts.

## Before publishing

- Trim the default Maps library to a small set of polished starter maps. Keep development test maps available as fixtures, and preserve maps users already saved in their browser.

## Manual check

- Create two rooms, edit/save/cancel geometry, then refresh and verify names and previews.
- Import exported JSON via paste and file; reject invalid schema without changing saved rooms.
- Play, steer with arrows and WASD, die, inspect death marker, respawn, configure length, and exit.
- Check keyboard shortcuts do not fire while editing fields or using a modal.
- Inspect a 120 Hz desktop Chromium display with a long body and obstacles before claiming 120 FPS performance.
