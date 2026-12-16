# Vector / Lab

An original offline movement practice tool. Requires Node 20.19+.

```sh
npm install
npm run dev
npm test
npm run typecheck
npm run build
```

Open the local URL printed by Vite. Maps and each map’s player settings and latest death marker live in this browser’s local storage. Browser data clearance removes them. Each map has **Play**, **Edit**, **JSON**, **Colors**, and **Delete** controls in the Maps panel. Open **JSON** to view, copy, or download the map definition. **Import map** accepts a file or pasted JSON. The editor supports drag to move, dragging the four arrow handles of a selected wall to resize, and exact numeric fields. Scroll over the map to zoom at the pointer, drag empty space to pan, and use Fit map to reset the view. Changes must pass validation before saving.

A fresh library includes five starter maps. Click anywhere on a map row outside its action buttons to preview it. In the preview, scroll at the pointer to zoom, left-drag to pan, or use **Fit map** to reset. **Player settings** is below the scrolling map list.

## Provisional rules

The default provisional physics uses the pinned Dalrae reference. See [REFERENCE_PHYSICS.md](REFERENCE_PHYSICS.md) for the normalized values, turn behavior, and local practice rules. See [CALIBRATION.md](CALIBRATION.md) for earlier gameplay measurements.

Player settings use starting score. Zero points starts with a 2-unit body, and each 10 points adds 0.30 units. If the full starting body cannot fit behind the spawn, the tail stays at the end of the available space while the body grows to the configured length. The body has its score-based width from spawn. Existing player sizes are converted when loaded. Additional latency is in milliseconds and adds to local input and display delay.

For food practice, add an optional `"food": [{"x": 10, "y": 8}]` field to a room's JSON. Positions use the same world units as obstacles. Pickups reset with each run.

Leave Vite running for live reload, or reopen the exact URL printed by a fresh dev server. If the default port is occupied, Vite reports the conflict. Use `npm run dev -- --port 5188` to start on a different port explicitly. The browser stores rooms per origin, so keep using the same host and port to see the same rooms.

The app makes no network calls during ordinary use. It uses local system fonts.

## Manual check

- Create two rooms, edit/save/cancel geometry, then refresh and verify names and previews.
- Import exported JSON via paste and file; reject invalid schema without changing saved rooms.
- Play, steer with arrows and WASD, die, inspect death marker, respawn, configure length, and exit.
- Check keyboard shortcuts do not fire while editing fields or using a modal.
- Inspect a 120 Hz desktop Chromium display with a long body and obstacles before claiming 120 FPS performance.
