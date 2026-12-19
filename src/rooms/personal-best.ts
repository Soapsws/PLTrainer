import { defaultTraceDifficulty, modeFor, type GameMode, type PersonalBest, type RoomDefinition } from '../domain/model.ts';
import type { SimulationState } from '../simulation/engine.ts';
import { traceAccuracy, traceScoringVersion } from '../simulation/trace-scoring.ts';

export function readPersonalBest(value: unknown, mode: GameMode): PersonalBest|undefined {
  if (!value || typeof value !== 'object' || !('mode' in value) || value.mode !== mode) return;
  if (mode === 'navigation') return {mode};
  if (mode === 'survival' && 'seconds' in value && typeof value.seconds === 'number' &&
    Number.isFinite(value.seconds) && value.seconds >= 0) return {mode,seconds:value.seconds};
  if (mode === 'tracer' && 'accuracy' in value && typeof value.accuracy === 'number' &&
    Number.isFinite(value.accuracy) && value.accuracy >= 0 && value.accuracy <= 100) {
    const scoringVersion = 'scoringVersion' in value ? value.scoringVersion : undefined;
    if (scoringVersion === undefined) return {mode,accuracy:value.accuracy};
    if (typeof scoringVersion === 'number' && Number.isSafeInteger(scoringVersion) && scoringVersion > 0) {
      return {mode,accuracy:value.accuracy,scoringVersion};
    }
  }
}

export function bestAfterRun(current: PersonalBest|undefined, run: SimulationState): PersonalBest|undefined {
  if (!run.result || run.recordedPath) return current;
  switch (run.mode) {
    case 'survival': {
      const seconds = run.result.elapsed;
      return current?.mode !== 'survival' || seconds > current.seconds ? {mode:'survival',seconds} : current;
    }
    case 'tracer': {
      if (!run.trace) return current;
      const accuracy = Math.min(100,traceAccuracy(run.trace));
      const scoringVersion = traceScoringVersion(run.room.traceDifficulty);
      if (current?.mode === 'tracer' && current.scoringVersion === scoringVersion &&
        accuracy <= current.accuracy) return current;
      return {mode:'tracer',accuracy,scoringVersion};
    }
    case 'navigation':
      return run.result.kind === 'completed' && current?.mode !== 'navigation' ? {mode:'navigation'} : current;
    case 'freestyle':
      return undefined;
  }
}

export function sameCourse(a: RoomDefinition, b: RoomDefinition) {
  const course = (room:RoomDefinition) => {
    const mode = modeFor(room);
    const {arena,spawn,obstacles,goal,food,trace,hotspots,passiveTargets} = room;
    return {
      mode,arena,spawn:mode==='tracer' ? undefined : spawn,
      obstacles:obstacles.map(({color:_,borderColor:__,tracerColor:___,...obstacle})=>obstacle),
      goal,food:food ?? [],trace:trace ?? [],
      startingScore:room.startingScore ?? 0,
      latencyMs:room.latencyMs ?? 0,
      speedMultiplier:room.speedMultiplier ?? 1,
      traceDifficulty:mode==='tracer' ? room.traceDifficulty ?? defaultTraceDifficulty : undefined,
      hotspots:hotspots ?? [],passiveTargets,
    };
  };
  return JSON.stringify(course(a)) === JSON.stringify(course(b));
}
