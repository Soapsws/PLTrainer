# Secondary physics reference audit

Inspected [Dalrae1/Powerline.io](https://github.com/Dalrae1/Powerline.io/tree/166621ad6b08d1ab68f2be041b0fdaae1e4ae3ff) at commit `166621ad6b08d1ab68f2be041b0fdaae1e4ae3ff` (2026-06-30). This is an independently developed emulator with its own fixes, not ground truth. No source code, assets, network protocol, or map was imported into the trainer. `src/physics/reference.ts` contains our own unit conversion and replaceable hypotheses derived from its constants. The simulator remains independent of browser rendering and network timing.

## Unit conversion

The [client grid](https://github.com/Dalrae1/Powerline.io/blob/166621ad6b08d1ab68f2be041b0fdaae1e4ae3ff/webserver/codenzi/Grid.js) uses 50 client-coordinate units per interval; [client coordinates](https://github.com/Dalrae1/Powerline.io/blob/166621ad6b08d1ab68f2be041b0fdaae1e4ae3ff/webserver/codenzi/main.js) scale server coordinates by 10. Thus **1 trainer unit = 1 grid interval = 5 reference server-coordinate units** for spatial hypotheses. Its [server config](https://github.com/Dalrae1/Powerline.io/blob/166621ad6b08d1ab68f2be041b0fdaae1e4ae3ff/PowerlineServer.js) defaults to a 100 ms update interval; [movement](https://github.com/Dalrae1/Powerline.io/blob/166621ad6b08d1ab68f2be041b0fdaae1e4ae3ff/modules/Server.js) multiplies the speed coefficient by 3 each update.

| Reference quantity | Raw | Normalized into trainer units | Decision |
|---|---:|---:|---|
| Base movement | `0.25 × 3` server units/update | **1.50 units/s** | Rejected; our four non-boost trials indicate **3.61 units/s**. |
| Rub-only speed ceiling | `(0.25 + 0.200) × 3` server units/update | **2.70 units/s** | Rejected; not the measured sustained high speed. |
| Food-boost candidate ceiling | `(0.25 + 0.255) × 3` server units/update | **3.03 units/s** | Rejected; our sustained observation is ~**9.68 units/s**. The trainer retains its 9.7 candidate clamp. |
| Rubbing radius | 4 server units | **0.80 unit** | Rejected in favor of observed **1.76-unit** interaction distance. This reference radius applies to other snakes, not obstacle edges. |
| Default length | 10 server units | **2.00 units** | Rejected in favor of measured **4.85-unit** minimum. |
| Food length addition | 1.5 server units per item | **0.30 unit** | Inactive `lengthAfterPickup` hook only; no pickups or active growth in this MVP. |
| Zoom progression span | 100 server units beyond default length | **20 units** | Low-confidence reference hypothesis, anchored to our measured minimum-size camera scope. |

The large speed mismatch means geometric conversion alone is unsuitable for acceleration and decay. For those unresolved rates, `referenceRateNormalizedToBase` preserves the **dimensionless change relative to base speed per update** and anchors it to the measured 3.61 units/s. The [reference rub code](https://github.com/Dalrae1/Powerline.io/blob/166621ad6b08d1ab68f2be041b0fdaae1e4ae3ff/modules/Snake.js) adds at most `0.003 / 0.25 = 1.2%` of base speed per 100 ms; this becomes a provisional **0.4332 units/s²** at zero cardinal distance. The [reference decay](https://github.com/Dalrae1/Powerline.io/blob/166621ad6b08d1ab68f2be041b0fdaae1e4ae3ff/modules/Server.js) removes `0.001 / 0.25 = 0.4%` of base speed per 100 ms; this becomes **0.1444 units/s²** toward base speed. Both are low-confidence transfers from multiplayer mechanics to obstacle practice. They replace the former hand-tuned 3 units/s² rates.

The trainer retains the earlier requested **linear cardinal-distance falloff**, `a(d) = A_max × max(0, 1 − d/1.76)`, with exponent 1. Dalrae's rubbing distance formula and other-snake proximity geometry differ. Our radius and curve remain separate replaceable functions. One nearest eligible source drives acceleration; there is no stacking.

## Growth, width, camera, collision, and input

The [reference client width](https://github.com/Dalrae1/Powerline.io/blob/166621ad6b08d1ab68f2be041b0fdaae1e4ae3ff/webserver/codenzi/Snake.js) is a capped linear function of length. We use only its **relative** width progression, anchored to our approximate measured **0.115-unit** minimum. This is low confidence: the owner's step-function hypothesis remains untested, and glow and antialiasing affect screenshot width. The width function is visual only and cannot change collision.

The [reference client zoom](https://github.com/Dalrae1/Powerline.io/blob/166621ad6b08d1ab68f2be041b0fdaae1e4ae3ff/webserver/codenzi/Snake.js) linearly changes from 1.4 to 1.0 over 100 server-length units. We apply that **ratio** over 20 trainer units above the measured 4.85-unit minimum, anchored to the measured **19.77-unit vertical scope**. The camera still centers the head. This curve is a low-confidence hypothesis for larger lengths; only the minimum-size scope is supported by screenshots.

The [reference server](https://github.com/Dalrae1/Powerline.io/blob/166621ad6b08d1ab68f2be041b0fdaae1e4ae3ff/modules/Server.js) uses line intersections for bodies, strict barrier interior checks, and delayed checks to reconcile multiplayer input and server state. The trainer keeps the requested **point-head, exact swept centerline collision** with no visual-width inflation. That policy is a local practice default, not a claim about the reference game. The reference's delayed kills, ping compensation, anti-teleport corrections, tick rate, and synchronization are **not adopted**. Its [turn code](https://github.com/Dalrae1/Powerline.io/blob/166621ad6b08d1ab68f2be041b0fdaae1e4ae3ff/modules/Snake.js) also rejects same/opposite directions, but our turn policy is still provisional because sequential-input behavior and current-game latency remain uncalibrated.

### Turn presentation and snap-back

Dalrae's [client turn input](https://github.com/Dalrae1/Powerline.io/blob/166621ad6b08d1ab68f2be041b0fdaae1e4ae3ff/webserver/codenzi/Input.js) queues a predicted local turn; its [snake update and `fixPoints`](https://github.com/Dalrae1/Powerline.io/blob/166621ad6b08d1ab68f2be041b0fdaae1e4ae3ff/webserver/codenzi/Snake.js) carry the remaining interpolation distance into the new direction. The same file explicitly describes a remote-player correction: on a confirmed turn it resets the interpolation origin to the confirmed position so the rendered head does not travel backward from an old-direction dead-reckoned position. This is a multiplayer reconciliation fix, not a calibrated turn animation. Dalrae's [local camera](https://github.com/Dalrae1/Powerline.io/blob/166621ad6b08d1ab68f2be041b0fdaae1e4ae3ff/webserver/codenzi/Camera.js) follows the player directly; position damping is disabled.

The trainer has no server reconciliation. Its simulation already preserves position and traveled distance through turns. The visible snap was in the cosmetic head: its forward tip sat 1.45 visual widths ahead of the collision point and instantly swung to the new axis. The tip is now anchored at the centerline head, and its orientation eases for a provisional 90 ms via `src/rendering/turn.ts`. Rapid turns start from the current visual angle. The body polyline, collision point, speed, and camera still use the exact simulation state, so turns remain spatially square. The 90 ms presentation duration is a manually chosen, uncalibrated value, separate from the observed 110–145 ms input-to-visible-turn interval.

## Source precedence and replacement

1. Empirical grid-normalized observations: base speed, sustained high speed, minimum length, minimum visual width, minimum-size camera scope, observed interaction distance.
2. Secondary reference hypotheses: relative acceleration/decay rates, width and zoom progression, inactive food-growth increment.
3. Local engineering rules: obstacle/boundary boost eligibility, exact collision, zero-extra-delay input scheduling, turn retention, and no active pickup system.

Replace `src/physics/reference.ts` derivations or the relevant functions in `src/physics/profile.ts` when controlled telemetry supersedes these hypotheses. Room JSON and the editor contain no physics values.
