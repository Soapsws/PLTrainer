# Calibration ledger

## Current trainer boost

The trainer uses the server boost update from [PR #1](https://github.com/Soapsws/PLTrainer/pull/1) in every gamemode, in trace recording, and for passive targets and their movement forecasts. The runtime updates at 30 Hz on the simulation clock. Base speed is 1.50 world units/s, the boost ceiling is 4.20 world units/s, and rubbing requires an eligible surface within 0.80 world units. The map speed multiplier scales these speeds.

Charge rises with proximity and decays after contact ends. Each update accelerates toward the ceiling at `charge / 120` and coasts toward base speed at `(1 − charge) / 150`. The eating contribution in the merged model uses the larger of the rubbing and fresh food growth gains and pauses coasting while food growth contributes. Holding Shift gives the player the rubbing rate for zero surface distance and suppresses eating acceleration for that interval. Bots gain speed through rubbing.

Food is temporarily paused in gameplay. Maps and exports still store food placements, and the editor can display them. The model and its tests retain the eating path for when play resumes.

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
Otherwise it retains 95% each step. In this historical fit, velocity approaches
`1.50 + 2.70 × charge` using the rising or falling gain after the charge
update. Turning and switching surfaces carry charge forward.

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
current-input substep per telemetry interval. The errors summarize the
historical fitted model.

In the trainer, rubbing requires parallel movement and a perpendicular projection onto the eligible segment. Arena borders are collision-only. The arena dots repeat every 0.416 world units. See [historical sources for provisional rules](REFERENCE_PHYSICS.md).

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
