# Shell calibration ledger

The measured geometry values are centralized in `src/physics/measurements.ts` and used by `src/physics/profile.ts`. Simulation units are nominal observed background-grid intervals, not asserted server units. These entries are not claims of exact equivalence.

| Entry | Status | Current value or function | Evidence / uncertainty | Next check |
|---|---|---|---|---|
| Base speed | provisional | 3.61 units/s | Four non-boost trials, ~127–128 captured px/s at ~35.26 px/grid interval | Repeat controlled trials |
| Candidate boosted ceiling | provisional | 9.7 units/s clamp | Exploratory recording `5125094b` sustained ~9.68; no verified hard cap | Controlled separation and food isolation |
| Boost interaction radius | provisional | 1.76 units, player centerline to boostable edge centerline | Screenshot pixel analysis; observed distance, not a verified maximum | Test controlled separations, orientation, and the actual threshold |
| Boost acceleration/decay | defaulted | 3 units/s² each | Example tuning only | Measure entry, exit, turns |
| Turn acceptance | defaulted | perpendicular accepted, same ignored, opposite rejected | Orthogonal turns observed, exact buffering unknown | Controlled rapid sequences |
| Minimum player length | provisional, high confidence | 4.85 units; new default and lower setting bound | Two reference screenshots normalized by grid pitch | Repeat across sizes and check initial-body geometry |
| Body length behavior | defaulted | configured fixed length, backwards initial body | Shell geometry; growth not measured | Measure growth/length |
| Minimum visual body thickness | provisional, approximate | 0.115 unit excluding glow; current `thicknessForLength` returns this at all lengths | Two reference screenshots; glow and antialiasing limit precision | Measure width and size-dependent steps |
| Minimum-size vertical camera scope | provisional, high confidence | 19.77 units; `zoomForLength` returns viewport CSS height / 19.77 pixels per unit | Two reference screenshots normalized by grid pitch | Measure scope at other lengths and viewport sizes |
| Horizontal camera scope | derived | 19.77 × viewport width / viewport height units | Aspect-ratio consequence of uniform zoom; no separate horizontal measurement | Check with wide and tall viewports |
| Collision | defaulted | 0.08 unit head clearance; swept solids/arena; no self-collision | Geometry uncalibrated | Controlled wall/body cases |
| Goal tie | defaulted | death wins | Engineering choice | Revisit if evidence arrives |
| Input timing | defaulted | pass through; requested latency ignored | Ping relationship unmeasured | Measure key to visible turn |

Existing local settings below 4.85 units are raised to the new minimum when loaded; room definitions remain unchanged. Visual thickness is separate from the provisional 0.08-unit collision clearance. The boost function tests distance from the player head centerline to an eligible obstacle edge segment while moving parallel; that geometric rule remains a shell approximation.

Raw telemetry and external game assets are not part of this repository. The remaining experimental program includes controlled boost separations, growth, camera, collision, and latency trials.
