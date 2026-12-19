import { advanceRubbing, rubbingCalibration } from './calibrated-rubbing.ts';
import { firstCollision, sourceAt } from './geometry.ts';
import type { CornerEligibility, PhysicsProfile } from './profile.ts';
import { growWithTravel, resolveCardinalTurn, tailTravelAfterGrowth } from './shared-rules.ts';
import { clientCoordinatesPerWorldUnit } from './world-units.ts';
import { lengthForScore, thicknessForLength } from './snake-size.ts';

// These rules preserve the trainer's pre-split behavior. The rubbing fit
// does not validate food, growth, or turn timing.
const provisionalFood = {
  intervalSeconds:.1,
  pickupRadius:.6,
  scorePerPickup:10,
  comboWindowSeconds:.5,
  comboThreshold:5,
  comboIncrement:2,
  comboCap:255,
  decay:1,
  speedPerComboUnit:.006,
};

const referenceCamera = {
  nominalViewport:{width:1500,height:850},
  spawnZoom:2,
  minimumZoom:1.5,
  // Dalrae reaches minimum zoom at 100 added server units (10 points per 1.5 units).
  minimumZoomScore:100 / 1.5 * 10,
  viewportFactor:.92,
  zoomRetention:.9,
  zoomReferenceHz:60,
};

const provisionalTiming = {
  minimumTurnInterval:.03,
  minimumTurnDistance:.04,
  rapidInputDelay:.03,
};

const parallelWithinSegment:CornerEligibility = (head,a,b,heading) => {
  const horizontal = heading==='left' || heading==='right';
  const [position,start,end] = horizontal ? [head.x,a.x,b.x] : [head.y,a.y,b.y];
  const perpendicular = horizontal ? Math.abs(b.y-a.y) : Math.abs(b.x-a.x);
  if (start===end || Math.abs(end-start)+1e-12<perpendicular) return false;
  return position >= Math.min(start,end) && position <= Math.max(start,end);
};

function nextFoodSpeed(foodSpeed:number, combo:boolean) {
  const food = provisionalFood;
  const base = rubbingCalibration.baseSpeed;
  let extra = Math.max(0,((base+foodSpeed)-base)/food.speedPerComboUnit);
  if (combo && extra<food.comboCap) extra = Math.min(food.comboCap,extra+food.comboIncrement);
  else if (!combo) extra = Math.max(0,extra-food.decay);
  return (base+extra*food.speedPerComboUnit)-base;
}

const speedWithFood = (speed:number,foodSpeed:number)=>speed+foodSpeed;

export const calibratedProfile:PhysicsProfile = {
  movement:{
    baseSpeed:rubbingCalibration.baseSpeed,
    candidateHighSpeed:rubbingCalibration.speedAtFullCharge,
  },
  boost:{
    distance:rubbingCalibration.radius,
    boundaryBoostable:false,
    cornerEligible:parallelWithinSegment,
    sourceAt,
  },
  growth:{
    lengthForScore,
    thicknessForLength,
    lengthAfterTravel:growWithTravel,
    tailTravelAfter:tailTravelAfterGrowth,
  },
  camera:{
    nominalViewport:referenceCamera.nominalViewport,
    scaleForScore:(score,viewport)=>{
      const {nominalViewport,spawnZoom,minimumZoom,minimumZoomScore,viewportFactor} = referenceCamera;
      const progress = Math.max(0,Math.min(1,score/minimumZoomScore));
      const zoom = spawnZoom+(minimumZoom-spawnZoom)*progress;
      return clientCoordinatesPerWorldUnit*zoom*viewportFactor*
        Math.max(viewport.height/nominalViewport.height,viewport.width/nominalViewport.width);
    },
    easeScale:(current,target,elapsed)=>current+(target-current)*
      (1-referenceCamera.zoomRetention**(referenceCamera.zoomReferenceHz*elapsed)),
    focus:head=>head,
  },
  collision:{firstCollision},
  food:{
    intervalSeconds:provisionalFood.intervalSeconds,
    pickupRadius:provisionalFood.pickupRadius,
    scorePerPickup:provisionalFood.scorePerPickup,
    comboWindowSeconds:provisionalFood.comboWindowSeconds,
    comboThreshold:provisionalFood.comboThreshold,
    advanceVelocity:({foodSpeed,rubbingSpeed,combo})=>{
      const next = nextFoodSpeed(foodSpeed,combo);
      return {speed:speedWithFood(rubbingSpeed,next),foodSpeed:next};
    },
  },
  rubbing:{
    intervalSeconds:rubbingCalibration.intervalSeconds,
    advance:advanceRubbing,
    speedWithFood,
  },
  timing:{
    resolveTurn:resolveCardinalTurn,
    retainSpeedOnTurn:speed=>speed,
    scheduleInput:(arrival,latencyMs)=>arrival+latencyMs/1000,
    predictTurnDistance:(distance,speed,delay)=>distance+speed*delay,
    ...provisionalTiming,
  },
};
