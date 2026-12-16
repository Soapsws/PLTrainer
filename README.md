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

All mechanical policy lives in `src/physics/profile.ts`. The documented evidence and outstanding work are in `CALIBRATION.md`; `REFERENCE_PHYSICS.md` audits the secondary emulator and unit conversion. The simulator in `src/simulation/engine.ts` has no browser dependencies. Input execution times are split from frame advances; motion uses bounded 1/240 s substeps and swept point-versus-rectangle and point-versus-polyline queries. Collision uses centerlines with zero boundary inflation; visual line width and boost radius do not affect hits. Goal/collision tie goes to death. Focus loss interrupts a run. The minimum starting length is 4.85 units. The minimum-size camera uses a 19.77-unit vertical scope and derives horizontal scope from viewport aspect ratio. Boostable obstacle edges and room boundaries can generate boost under the provisional rule. The nearest cardinal-distance source drives a provisional linear acceleration falloff; speed then persists and decays when the source is lost. Turns do not reset speed. A thin line shows the current source during play. The rounded directional head is cosmetic and shares its width scale with the visual body. Its tip is anchored at the centerline head, and a short visual-only orientation transition removes the snap at turns. The currently requested latency value is saved but its timing function passes input through unchanged.

The app makes no network calls during ordinary use. It uses local system fonts.

## Manual check

- Create two rooms, edit/save/cancel geometry, then refresh and verify names and previews.
- Import exported JSON via paste and file; reject invalid schema without changing saved rooms.
- Play, steer with arrows and WASD, die, inspect death marker, respawn, configure length, and exit.
- Check keyboard shortcuts do not fire while editing fields or using a modal.
- Inspect a 120 Hz desktop Chromium display with a long body and obstacles before claiming 120 FPS performance.
