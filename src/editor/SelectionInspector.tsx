import { isObjectColorField, objectFieldValue, selectionBounds, sharedObjectFields, type MapObject,
  type ObjectColorField, type ObjectField, type ObjectFieldValue } from './object-selection.ts';
import { CommitNumberField } from './CommitNumberField.tsx';
import { hotspotTimingError } from './hotspot-fields.ts';

const labels:Record<ObjectField,string> = {
  width:'Width',height:'Height',boostable:'Boostable',radius:'Half-size',
  color:'Color',borderColor:'Border color',tracerColor:'X-Ray color',
  startMin:'First warning min (s)',startMax:'First warning max (s)',
  warningMin:'Warning min (s)',warningMax:'Warning max (s)',
  activeMin:'Lethal min (s)',activeMax:'Lethal max (s)',
  repeat:'Repeat hotspots',repeatMin:'Respawn delay min (s)',repeatMax:'Respawn delay max (s)',
};

type ObstacleSelection = Extract<MapObject,{kind:'wall'}>;

export function ObjectColors({objects,onChange}:{
  objects:ObstacleSelection[]; onChange:(key:ObjectColorField,value:string)=>void;
}) {
  const sameKind = objects.every(object=>object.value.kind===objects[0].value.kind);
  return <div className="color-fields">{sharedObjectFields(objects).filter(isObjectColorField).map(key=>{
    const first = String(objectFieldValue(objects[0],key));
    const mixed = objects.some(object=>objectFieldValue(object,key)!==first);
    const label = key==='color' && sameKind ? (objects[0].value.kind ? 'Body color' : 'Fill color') : labels[key];
    return <div key={key}>
      <label>{label}<input type="color" value={first} onChange={event=>onChange(key,event.currentTarget.value)}/>
        <span>{mixed ? 'Mixed' : first}</span>
      </label>
      {mixed && <button type="button" onClick={()=>onChange(key,first)}>Apply {first} to all</button>}
    </div>;
  })}</div>;
}

export function SelectionInspector({objects,onMove,onField,onCopy,onDelete}:{
  objects:MapObject[];onMove:(axis:'x'|'y',value:number)=>boolean;
  onField:(key:ObjectField,value:ObjectFieldValue)=>boolean;onCopy:()=>void;onDelete:()=>void;
}) {
  const segments = objects.every(object=>object.kind==='wall' && object.value.kind==='snake-segment');
  const fields = sharedObjectFields(objects);
  const toggles = ['boostable','repeat'] as const;
  const numericFields = fields.filter(key=>key!=='boostable' && key!=='repeat' && !isObjectColorField(key));
  const sharedValue = (key:ObjectField) => {
    const value = objectFieldValue(objects[0],key);
    return objects.every(object=>objectFieldValue(object,key)===value) ? value : undefined;
  };
  const position = selectionBounds(objects);
  const timingError = objects.filter(object=>object.kind==='hotspot')
    .map(object=>hotspotTimingError(object.value)).find(Boolean);
  return <section className="selected group-selection" aria-label="Selected objects">
    <h3>{objects.length} objects selected</h3>
    <fieldset className="inspector-subgroup">
      <legend>Position</legend>
      <div className="field-grid">
        <CommitNumberField label="Selection X" value={position.x} onCommit={value=>onMove('x',value)}/>
        <CommitNumberField label="Selection Y" value={position.y} onCommit={value=>onMove('y',value)}/>
      </div>
    </fieldset>
    {(numericFields.length>0 || toggles.some(key=>fields.includes(key))) && <fieldset className="inspector-subgroup">
      <legend>Shared properties</legend>
      <div className="field-grid">
        {numericFields.map(key=>{
          const value = sharedValue(key);
          const label = segments && key==='height' ? 'Thickness' : segments && key==='width' ? 'Length' : labels[key];
          return <CommitNumberField key={key} label={label} value={typeof value==='number' ? value : undefined}
            onCommit={next=>onField(key,next)}/>;
        })}
      </div>
      {fields.includes('repeatMin') && <p className="note">Respawn delay starts when the lethal phase ends.</p>}
      {toggles.filter(key=>fields.includes(key)).map(key=><label className="check" key={key}>
        <input type="checkbox" checked={sharedValue(key)===true}
          ref={input=>{if(input)input.indeterminate=sharedValue(key)===undefined}}
          onChange={event=>onField(key,event.currentTarget.checked)}/> {labels[key]}
      </label>)}
      {timingError && <p className="error" role="alert">{timingError}</p>}
    </fieldset>}
    {objects.every(object=>object.kind==='wall') && <fieldset className="inspector-subgroup">
      <legend>Appearance</legend>
      <ObjectColors objects={objects} onChange={onField}/>
    </fieldset>}
    <div className="actions compact inspector-footer">
      <button type="button" onClick={onCopy}>Copy selection</button>
      <button type="button" className="inspector-delete" aria-keyshortcuts="Backspace Delete" onClick={onDelete}>Delete selection</button>
    </div>
  </section>;
}
