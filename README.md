# Vector / Lab

An original offline movement practice tool. Requires Node 20.19+.

```sh
npm install
npm run dev
npm test
npm run typecheck
npm run build
```

Open the local URL printed by Vite. Rooms and each room's player settings and latest death marker live in this browser's local storage. Browser data clearance removes them. Use **Download JSON** or **Copy JSON** to share only the versioned room definition; import by file or pasted JSON. The editor supports drag to move, lower-right drag to resize, and exact numeric fields. Changes must pass validation before saving.

## Provisional rules

All mechanical policy lives in `src/physics/profile.ts`. The documented evidence and outstanding work are in `CALIBRATION.md`. The simulator in `src/simulation/engine.ts` has no browser dependencies. Input execution times are split from frame advances; motion uses bounded 1/240 s substeps and swept rectangle queries. Goal/collision tie goes to death. Focus loss interrupts a run. The minimum starting length is 4.85 units. The minimum-size camera uses a 19.77-unit vertical scope and derives horizontal scope from viewport aspect ratio. The currently requested latency value is saved but its timing function passes input through unchanged.

The app makes no network calls during ordinary use. It uses local system fonts.

## Manual check

- Create two rooms, edit/save/cancel geometry, then refresh and verify names and previews.
- Import exported JSON via paste and file; reject invalid schema without changing saved rooms.
- Play, steer with arrows and WASD, die, inspect death marker, respawn, configure length, and exit.
- Check keyboard shortcuts do not fire while editing fields or using a modal.
- Inspect a 120 Hz desktop Chromium display with a long body and obstacles before claiming 120 FPS performance.
