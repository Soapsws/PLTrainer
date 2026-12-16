import { dalraeProfileId } from '../domain/model.ts';
import { firstCollision, sourceAt } from './geometry.ts';
import type { PhysicsProfile } from './profile.ts';
import { dalraeUnits, dalraeWorldCandidates, referenceLengthForScore, referenceRubIncrement, referenceSpeedAfterTick, referenceThickness, referenceZoom } from './reference.ts';
import { growWithTravel, resolveCardinalTurn, tailTravelAfterGrowth } from './shared-rules.ts';
import { clientCoordinatesPerWorldUnit } from './world-units.ts';

export const dalraeProfile:PhysicsProfile = {
  version:dalraeProfileId,
  movement:{
    baseSpeed:dalraeWorldCandidates.baseSpeed,
    candidateHighSpeed:dalraeWorldCandidates.rubbingSpeedCeiling,
    speedDuringTravel:(speed,elapsed,distance,base,max)=>distance===null
      ? Math.max(base,speed-.06*elapsed)
      : Math.max(base,Math.min(max,speed+referenceRubIncrement(distance)*.06*elapsed)),
  },
  boost:{
    distance:dalraeWorldCandidates.rubbingRadius,
    boundaryBoostable:false,
    cornerEligible:()=>true,
    sourceAt,
  },
  growth:{
    lengthForScore:referenceLengthForScore,
    thicknessForLength:referenceThickness,
    initialLength:Math.min,
    lengthAfterTravel:growWithTravel,
    tailTravelAfter:tailTravelAfterGrowth,
  },
  camera:{
    nominalViewport:{width:1500,height:850},
    scaleForLength:referenceZoom,
    easeScale:(current,target,elapsed)=>current+(target-current)*(1-.9**(60*elapsed)),
    focus:head=>head,
  },
  collision:{firstCollision},
  food:{
    intervalSeconds:dalraeUnits.updateSeconds,
    pickupRadius:dalraeWorldCandidates.foodRadius,
    scorePerPickup:dalraeUnits.foodScore,
    comboWindowSeconds:dalraeUnits.foodComboWindowSeconds,
    comboThreshold:dalraeUnits.foodComboThreshold,
    advanceVelocity:({speed,rubDistance,combo})=>({speed:referenceSpeedAfterTick(speed,rubDistance,combo),foodSpeed:0}),
  },
  timing:{
    resolveTurn:resolveCardinalTurn,
    retainSpeedOnTurn:speed=>speed,
    scheduleInput:(arrival,config)=>arrival+config.latencyMs/1000,
    predictTurnDistance:(distance,speed,delay)=>distance+speed*delay,
    minimumTurnInterval:.03,
    minimumTurnDistance:2/clientCoordinatesPerWorldUnit,
    rapidInputDelay:.03,
  },
};
