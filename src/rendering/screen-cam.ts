import type { RoomDefinition } from '../domain/model.ts';
import { fit, paint, type SnakeDisplayMode } from './canvas.ts';
import type { Colors } from './colors.ts';

export const captureResolutions = [
  {width:1280,height:720},
  {width:1920,height:1080},
  {width:3840,height:2160},
] as const;

type Resolution = (typeof captureResolutions)[number];
export type ScreenCamSettings = {enabled:boolean; height:Resolution['height']};
const storageKey = 'pltrainer-screen-cam';
const defaults:ScreenCamSettings = {enabled:true,height:1080};

export function loadScreenCamSettings():ScreenCamSettings {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) ?? 'null');
    const resolution = captureResolutions.find(({height})=>height===saved?.height);
    return {enabled:saved?.enabled!==false,height:resolution?.height ?? defaults.height};
  } catch {
    return defaults;
  }
}

export function saveScreenCamSettings(settings:ScreenCamSettings) {
  localStorage.setItem(storageKey,JSON.stringify(settings));
}

export const loadScreenCapture = () => import('html2canvas');

export async function capturePNG(kind:'screen'|'map', settings:ScreenCamSettings, room:RoomDefinition|null,
  colors:Colors, displayMode:SnakeDisplayMode):Promise<Blob> {
  const resolution = captureResolutions.find(({height})=>height===settings.height) ?? captureResolutions[1];
  const canvas = document.createElement('canvas');
  canvas.width = resolution.width;
  canvas.height = resolution.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Image capture is unavailable in this browser.');

  if (kind==='map') {
    if (!room) throw new Error('Select a map before taking a map shot.');
    const padding = Math.round(resolution.height * .023);
    paint(ctx,room,fit(room,canvas.width,canvas.height,padding),null,null,undefined,{colors,displayMode,devicePixelRatio:1});
  } else {
    const {default:renderScreen} = await loadScreenCapture();
    const root = document.documentElement;
    const width = root.clientWidth;
    const height = root.clientHeight;
    const background = getComputedStyle(root).backgroundColor;
    const scale = Math.min(canvas.width/width,canvas.height/height);
    const screen = await renderScreen(root,{
      width,height,x:window.scrollX,y:window.scrollY,scale,backgroundColor:background,logging:false,
    });
    ctx.fillStyle = background;
    ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.drawImage(screen,Math.floor((canvas.width-screen.width)/2),Math.floor((canvas.height-screen.height)/2));
  }

  return new Promise((resolve,reject)=>{
    canvas.toBlob(blob=>blob ? resolve(blob) : reject(new Error('The PNG could not be created.')),'image/png');
  });
}
