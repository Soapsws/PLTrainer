import { useEffect, useRef } from 'react';
import { captureResolutions, type ScreenCamSettings } from './rendering/screen-cam.ts';

export function ScreenCamDialog({settings,onChange,onClose}:{
  settings:ScreenCamSettings; onChange:(settings:ScreenCamSettings)=>void; onClose:()=>void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(()=>{dialog.current?.showModal()},[]);

  return <dialog ref={dialog} className="modal appearance screen-cam-settings" aria-labelledby="screen-cam-title"
    onCancel={event=>{event.preventDefault();onClose()}}>
    <h2 id="screen-cam-title">ScreenCam Settings</h2>
    <label className="screen-cam-toggle">
      <input type="checkbox" checked={settings.enabled}
        onChange={event=>onChange({...settings,enabled:event.currentTarget.checked})}/>
      Enable ScreenCam
    </label>
    <label>PNG resolution
      <select value={settings.height} onChange={event=>{
        const resolution = captureResolutions.find(({height})=>String(height)===event.currentTarget.value);
        if (resolution) onChange({...settings,height:resolution.height});
      }}>
        {captureResolutions.map(({width,height})=><option key={height} value={height}>{width} × {height}</option>)}
      </select>
    </label>
    <dl className="screen-cam-shortcuts">
      <dt><kbd>1</kbd></dt><dd>Download current visible screen</dd>
      <dt><kbd>2</kbd></dt><dd>Download current map state</dd>
    </dl>
    <p className="note">Both show the current run, including your snake, with the HUD hidden.</p>
    <div className="actions"><button type="button" className="primary" onClick={onClose}>Done</button></div>
  </dialog>;
}
