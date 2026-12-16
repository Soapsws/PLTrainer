import { calibratedProfileId } from '../domain/model.ts';
import { advanceRubbing, rubbingCalibration } from './calibrated-rubbing.ts';
import { firstCollision, sourceAt } from './geometry.ts';
import type { CornerEligibility, PhysicsProfile } from './profile.ts';
import { growWithTravel, resolveCardinalTurn, tailTravelAfterGrowth } from './shared-rules.ts';
import { clientCoordinatesPerWorldUnit } from './world-units.ts';

// These rules preserve the trainer's pre-split behavior. The rubbing fit
// does not validate food, growth, turn timing, or the rendered camera.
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

const provisionalGrowth = {
  spawnLength:2,
  lengthPerPickup:.3,
  scorePerGrowthIncrement:10,
  spawnWidthClient:2.5,
  widthPerClientLength:.001,
  maximumWidthClient:8,
};

const provisionalCamera = {
  nominalViewport:{width:1500,height:850},
  zoomStartLength:2,
  spawnZoom:2,
  minimumZoom:1.5,
  zoomLengthSpan:20,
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
  const horizontal = a.y===b.y;
  if (horizontal !== (heading==='left' || heading==='right')) return false;
  const [position,start,end] = horizontal ? [head.x,a.x,b.x] : [head.y,a.y,b.y];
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
  version:calibratedProfileId,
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
    lengthForScore:score=>provisionalGrowth.spawnLength+score/provisionalGrowth.scorePerGrowthIncrement*provisionalGrowth.lengthPerPickup,
    thicknessForLength:length=>{
      const g = provisionalGrowth;
      const addedLengthClient = (length-g.spawnLength)*clientCoordinatesPerWorldUnit;
      return Math.min(g.maximumWidthClient,g.spawnWidthClient+addedLengthClient*g.widthPerClientLength)/clientCoordinatesPerWorldUnit;
    },
    initialLength:Math.min,
    lengthAfterTravel:growWithTravel,
    tailTravelAfter:tailTravelAfterGrowth,
  },
  camera:{
    nominalViewport:provisionalCamera.nominalViewport,
    scaleForLength:(length,viewport)=>{
      const {nominalViewport,zoomStartLength,spawnZoom,minimumZoom,zoomLengthSpan,viewportFactor} = provisionalCamera;
      const progress = Math.max(0,Math.min(1,(length-zoomStartLength)/zoomLengthSpan));
      const zoom = spawnZoom+(minimumZoom-spawnZoom)*progress;
      return clientCoordinatesPerWorldUnit*zoom*viewportFactor*
        Math.max(viewport.height/nominalViewport.height,viewport.width/nominalViewport.width);
    },
    easeScale:(current,target,elapsed)=>current+(target-current)*
      (1-provisionalCamera.zoomRetention**(provisionalCamera.zoomReferenceHz*elapsed)),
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
    scheduleInput:(arrival,config)=>arrival+config.latencyMs/1000,
    predictTurnDistance:(distance,speed,delay)=>distance+speed*delay,
    ...provisionalTiming,
  },
};
