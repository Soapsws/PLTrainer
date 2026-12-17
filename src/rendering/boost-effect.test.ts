import test from 'node:test';
import assert from 'node:assert/strict';
import { maxStartingScore, newRoom } from '../domain/model.ts';
import { advanceTo, createRun } from '../simulation/engine.ts';
import { activeBoostEffect, boostEffectPalette, boostEffectStyle, paintBoostEffect } from './boost-effect.ts';
import { surfaceEdgeWidth } from './arena.ts';
import { defaultColors } from './colors.ts';

const room = {
  ...newRoom(),
  spawn:{x:5,y:10,direction:'right' as const},
  obstacles:[{id:'rail',x:4,y:10.4,width:5,height:1,boostable:true}],
};

function recordEffects() {
  const flares:number[][] = [];
  const paths:number[][][] = [];
  let current:number[][] = [];
  const ctx = {
    save(){}, restore(){}, rotate(){}, quadraticCurveTo(){}, closePath(){}, fill(){},
    translate(x:number,y:number){flares.push([x,y]);},
    createLinearGradient(){return {addColorStop(){}};},
    beginPath(){current=[];},
    moveTo(x:number,y:number){current.push([x,y]);},
    lineTo(x:number,y:number){current.push([x,y]);},
    stroke(){paths.push(current);},
  } as unknown as CanvasRenderingContext2D;
  return {ctx,flares,paths};
}

test('boost visuals use the calibrated range and stop when contact ends despite retained speed',()=>{
  const run = createRun(room);
  const range = run.profile.boost.distance;
  assert.equal(activeBoostEffect(run),null);
  advanceTo(run,.5);
  assert.equal(activeBoostEffect(run)?.point,run.activeBoost?.point);
  assert.equal(activeBoostEffect({...run,manualBoost:true}),null);
  assert.equal(activeBoostEffect(run)?.regime,'surface-flare');
  const source = run.activeBoost!;
  for (const [fraction,regime] of [[0,'dual-flare'],[.25,'dual-flare'],[.251,'surface-flare'],
    [.60,'surface-flare'],[.601,'arc'],[1,'arc'],[1.01,null]] as const) {
    const sample = {...run,activeBoost:{...source,distance:range*fraction}};
    assert.equal(activeBoostEffect(sample)?.regime ?? null,regime);
  }
  assert.equal(activeBoostEffect(run,{dualFlare:.55,surfaceFlare:.8})?.regime,'dual-flare');
  advanceTo(run,3.5);
  assert.ok(run.speed>run.profile.movement.baseSpeed);
  assert.equal(run.activeBoost,null);
  assert.equal(activeBoostEffect(run),null);
});

test('rubbing regimes draw the requested flares and attach the arc to the visible surfaces',()=>{
  for (const [distance,expectedFlares,expectedArc] of [[.12,2,false],[.4,1,true],[.68,0,true]] as const) {
    const run = createRun({...room,obstacles:[{...room.obstacles[0],y:10+distance}]});
    advanceTo(run,.5);
    const {ctx,flares,paths} = recordEffects();
    const pixel = 1/80;
    const width = run.profile.growth.thicknessForLength(run.bodyState.targetLength);
    paintBoostEffect(ctx,run,pixel,width,defaultColors.wallBorder);
    assert.equal(flares.length,expectedFlares);
    assert.equal(paths.length>0,expectedArc);
    const {x,y} = run.activeBoost!.point;
    const surfaceY = y-surfaceEdgeWidth('obstacle',pixel)/2;
    const playerY = run.head.y+width/2;
    if (expectedFlares) {
      assert.equal(flares[0][0],x);
      assert.ok(Math.abs(flares[0][1]-surfaceY)<1e-10);
    }
    if (expectedFlares===2) assert.deepEqual(flares[1],[run.head.x,playerY]);
    if (expectedArc) {
      assert.deepEqual(paths[0][0],[run.head.x,playerY]);
      const end = paths[0].at(-1)!;
      assert.equal(end[0],x);
      assert.ok(Math.abs(end[1]-surfaceY)<1e-10);
      run.time += .1;
      paintBoostEffect(ctx,run,1/80,width,defaultColors.wallBorder);
      assert.notDeepEqual(paths[0],paths.at(-1));
    }
  }
});

test('a rotated snake segment draws the arc and flare on its facing edge while boost still uses the centerline',()=>{
  const segment = {id:'segment',kind:'snake-segment' as const,rotation:30,x:3,y:10.55,width:5,height:.16,boostable:true};
  const run = createRun({...room,obstacles:[segment]});
  advanceTo(run,.1);
  const source = run.activeBoost!;
  const hitY = source.point.y-.08/Math.cos(Math.PI/6);
  const {ctx,flares,paths} = recordEffects();
  paintBoostEffect(ctx,run,1/80,.05,defaultColors.wallBorder,defaultColors.body);
  assert.equal(activeBoostEffect(run)?.regime,'surface-flare');
  assert.equal(run.activeBoost,source);
  assert.ok(Math.abs(flares[0][1]-hitY)<1e-10);
  assert.deepEqual(paths[0].at(-1),flares[0]);
});

test('flare bases scale independently with the active surface stroke and player thickness',()=>{
  const pixel = 1/80;
  const sizes = [0,3000,maxStartingScore].map(startingScore=>{
    const run = createRun({...room,obstacles:[{...room.obstacles[0],y:10.16}],startingScore});
    advanceTo(run,.5);
    const widths:number[] = [];
    const ctx = {
      save(){}, restore(){}, translate(){}, rotate(){}, beginPath(){}, quadraticCurveTo(){}, closePath(){}, fill(){},
      createLinearGradient(){return {addColorStop(){}};},
      moveTo(_x:number,y:number){widths.push(-2*y);},
    } as unknown as CanvasRenderingContext2D;
    const width = run.profile.growth.thicknessForLength(run.bodyState.targetLength);
    paintBoostEffect(ctx,run,pixel,width,defaultColors.wallBorder);
    return widths;
  });
  assert.equal(sizes[0][0],sizes[2][0]);
  assert.ok(sizes[0][2]<sizes[1][2] && sizes[1][2]<sizes[2][2]);
  assert.ok(surfaceEdgeWidth('boundary',pixel)>surfaceEdgeWidth('obstacle',pixel));
});

test('dark border colors keep their hue ordering with a brighter glow and emissive core',()=>{
  const {glow,core} = boostEffectPalette('#190820');
  assert.ok(glow[2]>glow[0] && glow[0]>glow[1]);
  const luma = (.2126*glow[0]+.7152*glow[1]+.0722*glow[2])/255;
  assert.ok(luma>=boostEffectStyle.minimumColorLuma-1/255);
  assert.ok(core.every((channel,index)=>channel>=glow[index]));
  assert.ok(core.some((channel,index)=>channel>glow[index]));
});
