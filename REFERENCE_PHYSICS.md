# Dalrae provisional physics

The movement trainer retains an independent reference implementation of the physics in
[Dalrae1/Powerline.io at 166621a](https://github.com/Dalrae1/Powerline.io/tree/166621ad6b08d1ab68f2be041b0fdaae1e4ae3ff).
The values below come from the reference source and are provisional for the
original game. The selectable calibrated profile uses the separate rubbing
model documented in [CALIBRATION.md](CALIBRATION.md). One trainer world unit equals 50 reference client coordinates
or five reference server coordinates. The visible floor-dot pitch is 0.416 world units. Time is in seconds internally.

| Mechanic | Trainer behavior | Source |
|---|---|---|
| Movement | 1.50 units/s at base speed. Speed is held between 100 ms physics updates. Movement and corner crossings are presented continuously. | [Server updates](https://github.com/Dalrae1/Powerline.io/blob/166621ad6b08d1ab68f2be041b0fdaae1e4ae3ff/modules/Server.js#L188-L210), [server defaults](https://github.com/Dalrae1/Powerline.io/blob/166621ad6b08d1ab68f2be041b0fdaae1e4ae3ff/PowerlineServer.js#L245-L265) |
| Rubbing | Nearest Euclidean point on an eligible segment within 0.8 units. Per update, up to 0.018 units/s is added, with a plateau through 0.2 units and a decreasing increment farther out. An increment that would exceed 2.70 units/s is skipped. Speed decays by 0.006 units/s per update with neither rubbing nor food combo. | [Rubbing](https://github.com/Dalrae1/Powerline.io/blob/166621ad6b08d1ab68f2be041b0fdaae1e4ae3ff/modules/Snake.js#L397-L414), [speed updates](https://github.com/Dalrae1/Powerline.io/blob/166621ad6b08d1ab68f2be041b0fdaae1e4ae3ff/modules/Server.js#L300-L355) |
| Food and growth | Collection checks a 0.6-unit radius after the speed update. Each pickup adds 10 score and 0.30 units of target body length. The configured starting score uses the same conversion above the 2-unit spawn body. The visible length grows with head travel. A combo of five follow-up pickups with less than 500 ms between pickups adds 0.012 units/s per update, up to 3.03 units/s. | [Food](https://github.com/Dalrae1/Powerline.io/blob/166621ad6b08d1ab68f2be041b0fdaae1e4ae3ff/modules/Food.js#L136-L145), [collection](https://github.com/Dalrae1/Powerline.io/blob/166621ad6b08d1ab68f2be041b0fdaae1e4ae3ff/modules/Server.js#L431-L446) |
| Size and camera | Default length 2 units. Stroke width starts at 0.05 units, adds 0.001 per additional unit, and caps at 0.16. Camera follows the head, with the advertised zoom easing from 2.0 to 1.5 over 20 units of additional length and using the reference viewport scaling. | [Width](https://github.com/Dalrae1/Powerline.io/blob/166621ad6b08d1ab68f2be041b0fdaae1e4ae3ff/webserver/codenzi/Snake.js#L449-L457), [camera](https://github.com/Dalrae1/Powerline.io/blob/166621ad6b08d1ab68f2be041b0fdaae1e4ae3ff/webserver/codenzi/Camera.js#L99-L119), [viewport](https://github.com/Dalrae1/Powerline.io/blob/166621ad6b08d1ab68f2be041b0fdaae1e4ae3ff/webserver/codenzi/App.js#L409-L429) |
| Turn prediction | The configured simulated latency defaults to 0 ms for local play. Inputs less than 30 ms apart can add 30 ms to prediction. The queue spaces corners by at least 0.04 units, validates against the last accepted direction, and carries remaining frame travel through the corner. | [Input](https://github.com/Dalrae1/Powerline.io/blob/166621ad6b08d1ab68f2be041b0fdaae1e4ae3ff/webserver/codenzi/Input.js#L318-L342), [turn queue](https://github.com/Dalrae1/Powerline.io/blob/166621ad6b08d1ab68f2be041b0fdaae1e4ae3ff/webserver/codenzi/Snake.js#L1622-L1649) |
| Visual turns | The rounded bulb follows the centerline head. Its taper is sampled by distance along the body. Inserting a corner without travel preserves the visible silhouette. | [Head and taper](https://github.com/Dalrae1/Powerline.io/blob/166621ad6b08d1ab68f2be041b0fdaae1e4ae3ff/webserver/codenzi/Snake.js#L842-L925) |
| Self collision | Swept centerline intersections ignore the two segments adjacent to the head. | [Segment checks](https://github.com/Dalrae1/Powerline.io/blob/166621ad6b08d1ab68f2be041b0fdaae1e4ae3ff/modules/Server.js#L241-L298) |

The earlier local profile added the reference server's advertised 90 ms prediction window to every keypress. The nominal local delay now defaults to zero. Each accepted turn samples a uniform jitter offset capped at half the profile's minimum turn interval, currently 15 ms, with the distribution truncated to keep input delay nonnegative. The turn queue still enforces accepted input order and the minimum spacing. The jitter range is a provisional trainer choice derived from that guard.

The trainer enforces a 30 ms floor between executed corners. A direct opposite
input is rejected against the latest accepted heading. A rapid U-turn queues
two perpendicular inputs and executes them as distinct right-angle corners.

Practice rooms supply authored spawns, starting bodies, placed food, and
boostable obstacle edges. Arena boundaries are collision surfaces. Starting bodies fill the
clear space behind the spawn up to the configured length. If that space is too
short, the tail stays anchored while the body grows with the head’s travel. Dalrae rubs against other
snakes. The trainer applies that distance and speed model to boostable obstacle edges. The
trainer stops at swept obstacle, arena, body, or goal contact and records the
contact point. Dalrae's server samples barriers and boundaries and delays
collision confirmation for multiplayer reconciliation. The trainer uses its
local path directly. Its original colors, geometry, and room data remain local.

The fallback is configured in `src/physics/dalrae-profile.ts`, with its
reference formulas in `src/physics/reference.ts`. Cal v1 defines its own
provisional policies in `src/physics/calibrated-profile.ts` and its fitted
charge and response model in `src/physics/calibrated-rubbing.ts`. They
share map units and simulation infrastructure.
