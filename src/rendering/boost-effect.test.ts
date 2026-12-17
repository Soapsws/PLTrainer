import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultConfig, maxStartingScore, newRoom, physicsProfileIds } from '../domain/model.ts';
import { advanceTo, createRun } from '../simulation/engine.ts';
import { activeBoostEffect, boostEffectPalette, boostEffectStyle, paintBoostEffect } from './boost-effect.ts';
import { surfaceEdgeWidth } from './arena.ts';
import { defaultColors } from './colors.ts';

const room = {
  ...newRoom(),
  spawn:{x:5,y:10,direction:'right' as const},
  obstacles:[{id:'rail',x:4,y:10.4,width:5,height:1,boostable:true}],
};

test('boost visuals use each profile range and stop when contact ends despite retained speed',()=>{
  for (const physicsProfile of physicsProfileIds) {
    const run = createRun(room,{...defaultConfig,physicsProfile});
    const range = run.profile.boost.distance;
    assert.equal(activeBoostEffect(run),null);
    advanceTo(run,.5);
    assert.equal(activeBoostEffect(run)?.point,run.activeBoost?.point);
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
  }
});

test('rubbing regimes draw the requested flares and pin both ends of the animated arc',()=>{
  for (const [distance,expectedFlares,expectedArc] of [[.12,2,false],[.4,1,true],[.68,0,true]] as const) {
    const run = createRun({...room,obstacles:[{...room.obstacles[0],y:10+distance}]},defaultConfig);
    advanceTo(run,.5);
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
    const width = run.profile.growth.thicknessForLength(run.bodyState.targetLength);
    paintBoostEffect(ctx,run,1/80,width,defaultColors.wallBorder);
    assert.equal(flares.length,expectedFlares);
    assert.equal(paths.length>0,expectedArc);
    const {x,y} = run.activeBoost!.point;
    if (expectedFlares) assert.deepEqual(flares[0],[x,y]);
    if (expectedFlares===2) assert.deepEqual(flares[1],[run.head.x,run.head.y]);
    if (expectedArc) {
      assert.deepEqual(paths[0][0],[run.head.x,run.head.y]);
      assert.deepEqual(paths[0].at(-1),[x,y]);
      run.time += .1;
      paintBoostEffect(ctx,run,1/80,width,defaultColors.wallBorder);
      assert.notDeepEqual(paths[0],paths.at(-1));
    }
  }
});

test('flare bases scale independently with the active surface stroke and player thickness',()=>{
  const pixel = 1/80;
  for (const physicsProfile of physicsProfileIds) {
    const sizes = [0,3000,maxStartingScore].map(startingScore=>{
      const run = createRun({...room,obstacles:[{...room.obstacles[0],y:10.16}]},{...defaultConfig,physicsProfile,startingScore});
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
  }
});

test('dark border colors keep their hue ordering with a brighter glow and emissive core',()=>{
  const {glow,core} = boostEffectPalette('#190820');
  assert.ok(glow[2]>glow[0] && glow[0]>glow[1]);
  const luma = (.2126*glow[0]+.7152*glow[1]+.0722*glow[2])/255;
  assert.ok(luma>=boostEffectStyle.minimumColorLuma-1/255);
  assert.ok(core.every((channel,index)=>channel>=glow[index]));
  assert.ok(core.some((channel,index)=>channel>glow[index]));
});
