import { useEffect, useRef, useState } from 'react';

export function MapDescriptionButton({name,onOpen,editing=false,disabled=false}:{
  name:string;onOpen:()=>void;editing?:boolean;disabled?:boolean;
}) {
  return <button type="button" className="map-description-button" aria-haspopup="dialog" disabled={disabled}
    aria-label={editing ? undefined : `Description for ${name}`} onClick={onOpen}>
    <span className="map-description-icon" aria-hidden="true">i</span>
    {editing && 'Edit Description'}
  </button>;
}

export function MapDescriptionDialog({name,description,onClose,onSave}:{
  name:string;description?:string;onClose:()=>void;onSave?:(description:string)=>void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [value,setValue] = useState(description ?? '');
  useEffect(()=>{dialog.current?.showModal()},[]);
  return <dialog ref={dialog} className="modal appearance" aria-labelledby="map-description-title"
    onCancel={event=>{event.preventDefault();onClose()}}>
    <h2 id="map-description-title">{onSave ? 'Edit Description' : name}</h2>
    {onSave ? <form onSubmit={event=>{
      event.preventDefault();
      onSave(value.trim());
    }}>
      <label>Description<textarea autoFocus value={value} onChange={event=>setValue(event.currentTarget.value)}/></label>
      <div className="actions">
        <button type="button" onClick={onClose}>Cancel</button>
        <button type="submit" className="primary">Apply to draft</button>
      </div>
    </form> : <>
      <p className="map-description-text">{description}</p>
      <div className="actions"><button type="button" autoFocus onClick={onClose}>Close</button></div>
    </>}
  </dialog>;
}
