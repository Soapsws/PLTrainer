import { advanceRubbing, rubbingCalibration } from './calibrated-rubbing.ts';
import { firstCollision, sourceAt } from './geometry.ts';
import type { CornerEligibility, PhysicsProfile } from './profile.ts';
import { growWithTravel, resolveCardinalTurn, tailTravelAfterGrowth } from './shared-rules.ts';
import { clientCoordinatesPerWorldUnit } from './world-units.ts';
import { lengthForScore, thicknessForLength } from './snake-size.ts';

const provisionalFood = {
  intervalSeconds:.1,
  pickupRadius:.6,
  scorePerPickup:10,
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
  },
  rubbing:{
    intervalSeconds:rubbingCalibration.intervalSeconds,
    advance:advanceRubbing,
  },
  timing:{
    resolveTurn:resolveCardinalTurn,
    retainSpeedOnTurn:speed=>speed,
    scheduleInput:(arrival,latencyMs)=>arrival+latencyMs/1000,
    predictTurnDistance:(distance,speed,delay)=>distance+speed*delay,
    ...provisionalTiming,
  },
};
