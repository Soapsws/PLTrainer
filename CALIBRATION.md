# Calibration ledger

## Calibrated rubbing v1 · December 16, 2026

Ten roughly 30-second numerical recordings from ordinary gameplay cover sustained,
irregular, inward and outward rubbing, engagement toggles, and repeated turns.
The recorder sampled rendered frames at about 120 Hz, with new velocities
generally arriving every 100 ms. The analysis deduplicated repeated observations
and used synchronized destination-head and rubbing-point positions while rubbing
was active. A saved rubbing point can be stale after disengagement.

Recording suffixes for `movement-boost-pilot-*.json` were
`1797456518971`, `1797456721965`, `1797457058846`, `1797457213398`,
`1797457370682`, `1797457579010`, `1797457934468`, `1797458094466`,
`1797458458543`, and `1797458859138`.

One trainer world unit is 50 client coordinates, or five reference server
coordinates. Multiply a reported speed by 0.2 to get trainer units/s.

| Quantity | Value | Status |
|---|---:|---|
| Base speed | 1.50 units/s | Measured at 7.5 reported |
| Highest rubbing speed observed | 4.1863 units/s | Measured at 20.9314 reported |
| Full-charge speed | 4.20 units/s | Fitted at 21 reported |
| Full-charge contribution above base | 2.70 units/s | Derived from fitted ceiling and measured base |
| Interaction radius | 0.80 units | Fitted round value. Controlled toggles bracketed it at 39.89–42.21 client coordinates |
| Equivalent step | 1/30 s | Fitted equivalent cadence, original internal tick rate unverified |
| Charge increment cap and distance coefficient | 1/9 and 16/81 | Fitted and rounded |
| Distance exponent | 2 | Rounded fit from 1.9992 |
| Charge retention outside eligible contact | 0.95 per step | Inferred from the observed 100 ms retention |
| Velocity response gains | 1/120 rising, 1/150 falling | Inferred from growth-free observations |

The state starts at zero charge and base velocity. With an eligible surface
strictly inside the radius, charge increases by
`min(1/9, (16/81) × (1 − distance/radius)²)` per step and caps at one.
Otherwise it retains 95% each step. Velocity approaches
`1.50 + 2.70 × charge` using the rising or falling gain after the charge
update. Turning and switching surfaces carry charge forward. Runtime uses
the actual local head geometry at each step.

There were 17 sequences with 2,832 deduplicated velocity observations. A
one-second warm-up was excluded, leaving 2,662 scored observations, of
which 1,990 were growth-free. Leave-one-recording-out evaluation refit the
model on nine recordings at a time. The model family had already been
selected using all recordings. Both models were driven by observed
rubbing geometry.

| Evaluation | RMSE, units/s |
|---|---:|
| Calibrated one-step, growth-free | 0.00190 |
| Calibrated continuous, growth-free | 0.02433 |
| Calibrated continuous, all scored samples | 0.21329 |
| Rounded runtime constants, continuous, growth-free | 0.02573 |
| Dalrae continuous, growth-free | 0.52509 |

The validation alignment used two preceding-input substeps and one
current-input substep per telemetry interval. The runtime uses current
geometry. The report's errors summarize fitted model performance and
were not recalculated as part of the trainer integration.

The trainer requires parallel movement and a perpendicular projection onto
the authored segment for calibrated rubbing. This is a provisional policy
for endpoints and corners. Map borders remain collision-only. Food pickup,
growth and combo timing still use the reference 100 ms update. In the
calibrated profile, the reference combo contributes a separate provisional
food speed on top of the rubbing velocity. Its ceiling does not limit
rubbing speed; combined behavior is unvalidated. Turning, collision,
width and camera remain the existing trainer behaviors.
See [the Dalrae fallback and shared mechanics](REFERENCE_PHYSICS.md).

Cal v1 owns its provisional food, growth, turn, and camera policies in
`src/physics/calibrated-profile.ts`. The Dalrae profile is configured
separately in `src/physics/dalrae-profile.ts`. Both use the same authored
map units and simulation loop. The arena dots repeat every 0.416 world
units, so visual dot counts need conversion before comparing them with
simulation distances or velocities.

## Earlier original-game observations

The earlier speed and range estimates used a different pixel
normalization and should not be used as constants in the current unit
convention.

| Observation | Value | Evidence and uncertainty |
|---|---:|---|
| Base speed | 3.61 units/s | Four non-boost trials at approximately 127–128 captured pixels/s and 35.26 pixels per grid interval. |
| Sustained boosted speed | 9.68 units/s | Exploratory recording `5125094b`. Maximum unverified. |
| Observed boost interaction distance | 1.76 units | Screenshot pixel analysis. Maximum unverified. |
| Minimum length | 4.85 units | Two grid-normalized screenshots. |
| Minimum visual thickness | 0.10–0.13 units | Approximate due to glow and antialiasing. |
| Possible width steps | Around 1,200 and 3,200 score | Player observation. Dalrae's living body width grows linearly to a cap, and its separate high-quality dashed overlay fades in around 2,600–2,933 score. Measure body stroke width in grid units immediately before and after the suspected steps. |
| Minimum-size vertical camera scope | 19.77 units | Two grid-normalized screenshots. |
| Keypress to visible isolated turn | Approximately 110–145 ms | Two recordings. Additional sequences are needed to calibrate turn timing. |

Raw telemetry and external game assets are outside this repository. Remaining
experiments include controlled boost separation, growth, camera, collision, and
input and frame timing trials.
