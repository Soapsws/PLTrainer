# Shell calibration ledger

Empirical candidates live in `src/physics/measurements.ts`; secondary normalized hypotheses live in `src/physics/reference.ts`; the active policies are in `src/physics/profile.ts`. See `REFERENCE_PHYSICS.md` for the source audit and unit conversion. Simulation units are nominal observed background-grid intervals, not asserted server units. These entries are not claims of exact equivalence.

| Entry | Status | Current value or function | Evidence / uncertainty | Next check |
|---|---|---|---|---|
| Base speed | provisional | 3.61 units/s | Four non-boost trials, ~127–128 captured px/s at ~35.26 px/grid interval | Repeat controlled trials |
| Candidate boosted ceiling | provisional | 9.7 units/s clamp; observed ~9.68 units/s, about 2.68× base | Exploratory recording `5125094b`; no verified hard cap | Controlled separation and food isolation |
| Boost interaction radius | provisional | 1.76 units, player centerline to boostable edge centerline | Screenshot pixel analysis; observed distance, not a verified maximum | Test controlled separations, orientation, and the actual threshold |
| Boost acceleration curve | defaulted, unverified hypothesis | `a(d) = A_max × max(0, 1 - d/R)^p`; `A_max = 0.4332 units/s²`, `p = 1`, `R = 1.76 units` | Curve and exponent are unverified; maximum rate uses Dalrae relative rub-speed change normalized to our measured base speed | Measure acceleration by cardinal separation |
| Boost decay | defaulted, unverified | `decayWithoutSource`: 0.1444 units/s² toward base speed | Dalrae relative speed decrement normalized to our measured base; low-confidence transfer from multiplayer rubbing | Measure departure and decay |
| Turn retention | defaulted, unverified | `retainSpeedOnTurn`: identity (no speed reset) | Turns observed; no evidence of inherent reset | Measure velocity before and after turns |
| Corner eligibility | defaulted, unverified | perpendicular projection must fall on the parallel edge; no diagonal-corner boost | Requested cardinal-distance rule; corner behavior not isolated | Measure stepped corners and gaps |
| Turn acceptance | defaulted | perpendicular accepted, same ignored, opposite rejected | Orthogonal turns observed, exact buffering unknown | Controlled rapid sequences |
| Minimum player length | provisional, high confidence | 4.85 units; new default and lower setting bound | Two reference screenshots normalized by grid pitch | Repeat across sizes and check initial-body geometry |
| Body length and growth | fixed length in MVP; reference hypothesis inactive | configured initial length; optional profile hook adds 0.30 unit per reference food item | Dalrae FoodValue=1.5 server units; no pickup gameplay implemented | Measure growth and add pickups only if requested |
| Visual body thickness | minimum provisional, approximate; progression reference hypothesis | 0.115 unit at minimum length; capped linear ratio from Dalrae for longer lengths | Minimum from two screenshots; progression unmeasured and may instead be stepped | Measure width by length, including threshold behavior |
| Camera zoom | minimum provisional, high confidence; progression reference hypothesis | 19.77-unit vertical scope at minimum length; Dalrae 1.4→1.0 relative zoom over +20 trainer units | Minimum from two screenshots; larger-size curve unmeasured | Measure scope at other lengths and viewport sizes |
| Horizontal camera scope | derived | vertical scope × viewport width / viewport height; at minimum length, 19.77 × aspect ratio | Aspect-ratio consequence of uniform zoom; no separate horizontal measurement | Check with wide and tall viewports |
| Collision | defaulted | point head, swept centerline intersection with solid obstacles, arena bounds, and nonadjacent body segments; zero inflation | Exact intersections are the requested shell rule; true reference-game geometry remains uncalibrated | Controlled wall/body cases |
| Goal tie | defaulted | death wins | Engineering choice | Revisit if evidence arrives |
| Input timing | defaulted | pass through; requested latency ignored | Two isolated-turn recordings suggest ~110–145 ms from keyboard event to visible turn, but this is not a calibrated latency law | Measure key to visible turn under controlled conditions |

Dalrae-derived acceleration and decay rates are low-confidence transfers and replace the prior hand-tuned 3 units/s² examples. The measured speed and geometry values take precedence. Existing local settings below 4.85 units are raised to the new minimum when loaded; room definitions remain unchanged. Visual thickness is separate from collision geometry and does not inflate any hit boundary. The boost function reevaluates the cardinal distance from the player head centerline to parallel boostable obstacle edges or arena boundaries every simulation substep. A diagonal corner alone cannot generate boost. Room boundaries provisionally generate boost. Acceleration, decay, turn retention, corner eligibility, and source selection are separate replaceable functions; the 1.76-unit observed radius is not a verified maximum. The gameplay connection line uses the active source computed by the simulator and disappears when that source is lost, even while speed decays.

Raw telemetry and external game assets are not part of this repository. The remaining experimental program includes controlled boost separations, growth, camera, collision, and latency trials.

The rounded, directional head is drawn solely in Canvas from the visual body thickness. It has no effect on point-head collision or boost eligibility.
