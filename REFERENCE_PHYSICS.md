# Historical sources for provisional physics

The current trainer boost model is documented in
[CALIBRATION.md](CALIBRATION.md). This page preserves source attribution for
earlier experiments and provisional rules informed by
[Dalrae1/Powerline.io at 166621a](https://github.com/Dalrae1/Powerline.io/tree/166621ad6b08d1ab68f2be041b0fdaae1e4ae3ff).
The source comparisons use 50 reference client coordinates or five reference
server coordinates per trainer world unit.

| Mechanic | Historical reference | Source |
|---|---|---|
| Movement | 1.50 units/s at base speed. Speed is held between 100 ms physics updates. Movement and corner crossings are presented continuously. | [Server updates](https://github.com/Dalrae1/Powerline.io/blob/166621ad6b08d1ab68f2be041b0fdaae1e4ae3ff/modules/Server.js#L188-L210), [server defaults](https://github.com/Dalrae1/Powerline.io/blob/166621ad6b08d1ab68f2be041b0fdaae1e4ae3ff/PowerlineServer.js#L245-L265) |
| Rubbing | Nearest Euclidean point on an eligible segment within 0.8 units. Per update, up to 0.018 units/s is added, with a plateau through 0.2 units and a decreasing increment farther out. An increment that would exceed 2.70 units/s is skipped. Speed decays by 0.006 units/s per update with neither rubbing nor food combo. | [Rubbing](https://github.com/Dalrae1/Powerline.io/blob/166621ad6b08d1ab68f2be041b0fdaae1e4ae3ff/modules/Snake.js#L397-L414), [speed updates](https://github.com/Dalrae1/Powerline.io/blob/166621ad6b08d1ab68f2be041b0fdaae1e4ae3ff/modules/Server.js#L300-L355) |
| Food and growth | Collection checks a 0.6-unit radius after the speed update. Each pickup adds 10 score and 0.30 units of target body length. The configured starting score uses the same conversion above the 2-unit minimum target length. The visible length grows with head travel. A combo of five follow-up pickups with less than 500 ms between pickups adds 0.012 units/s per update, up to 3.03 units/s. | [Food](https://github.com/Dalrae1/Powerline.io/blob/166621ad6b08d1ab68f2be041b0fdaae1e4ae3ff/modules/Food.js#L136-L145), [collection](https://github.com/Dalrae1/Powerline.io/blob/166621ad6b08d1ab68f2be041b0fdaae1e4ae3ff/modules/Server.js#L431-L446) |
| Size and camera | Default length 2 units. Stroke width starts at 0.05 units, adds 0.001 per additional unit, and caps at 0.16. Camera follows the head, with the advertised zoom easing from 2.0 to 1.5 over 20 units of additional length and using the reference viewport scaling. | [Width](https://github.com/Dalrae1/Powerline.io/blob/166621ad6b08d1ab68f2be041b0fdaae1e4ae3ff/webserver/codenzi/Snake.js#L449-L457), [camera](https://github.com/Dalrae1/Powerline.io/blob/166621ad6b08d1ab68f2be041b0fdaae1e4ae3ff/webserver/codenzi/Camera.js#L99-L119), [viewport](https://github.com/Dalrae1/Powerline.io/blob/166621ad6b08d1ab68f2be041b0fdaae1e4ae3ff/webserver/codenzi/App.js#L409-L429) |
| Turn prediction | The configured simulated latency defaults to 0 ms for local play. Inputs less than 30 ms apart can add 30 ms to prediction. The queue spaces corners by at least 0.04 units, validates against the last accepted direction, and carries remaining frame travel through the corner. | [Input](https://github.com/Dalrae1/Powerline.io/blob/166621ad6b08d1ab68f2be041b0fdaae1e4ae3ff/webserver/codenzi/Input.js#L318-L342), [turn queue](https://github.com/Dalrae1/Powerline.io/blob/166621ad6b08d1ab68f2be041b0fdaae1e4ae3ff/webserver/codenzi/Snake.js#L1622-L1649) |
| Visual turns | The rounded bulb follows the centerline head. Its taper is sampled by distance along the body. Inserting a corner without travel preserves the visible silhouette. | [Head and taper](https://github.com/Dalrae1/Powerline.io/blob/166621ad6b08d1ab68f2be041b0fdaae1e4ae3ff/webserver/codenzi/Snake.js#L842-L925) |
| Self collision | Swept centerline intersections ignore the two segments adjacent to the head. | [Segment checks](https://github.com/Dalrae1/Powerline.io/blob/166621ad6b08d1ab68f2be041b0fdaae1e4ae3ff/modules/Server.js#L241-L298) |

## Current trainer rules

The shared `calibratedProfile` uses the merged server boost update across all modes, trace recording, and bots. Players holding Shift receive the full rubbing rate without eating acceleration. Food placement remains part of the map format while gameplay pickups and eating are paused.

The trainer uses the score-to-length growth rule and width curve.
The play camera uses Dalrae’s score curve directly, from 2.0 at zero points
to 1.5 at about 667 points. A run starts at the zoom for its starting score,
then eases to the new target as score increases. Boostable surfaces require
parallel travel and a perpendicular projection onto the edge.

The default configured player latency is zero. Player turns sample up to
15 ms of jitter in either direction, limited so the latency stays
nonnegative. Bots use zero added latency and no jitter. The shared queue
enforces turn order, at least 30 ms between executed corners, and at
least 0.04 units between corners.

Bodies begin at the spawn point and grow along the path of the head.
In normal play, the tail starts moving when the body reaches its target
length. While recording a trace, the tail stays anchored for the entire
run. Swept collisions record the contact point.
