import { isObjectColorField, objectFieldValue, selectionBounds, sharedObjectFields, type MapObject,
  type ObjectColorField, type ObjectField, type ObjectFieldValue } from './object-selection.ts';

const labels:Record<ObjectField,string> = {
  width:'Width',height:'Height',boostable:'Boostable',radius:'Half-size',
  color:'Color',borderColor:'Border color',tracerColor:'X-Ray color',
  startMin:'First warning min (s)',startMax:'First warning max (s)',
  warningMin:'Warning min (s)',warningMax:'Warning max (s)',
  activeMin:'Lethal min (s)',activeMax:'Lethal max (s)',
  repeat:'Repeat hotspots',repeatMin:'Time between spawns min (s)',repeatMax:'Time between spawns max (s)',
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

function SharedNumber({label,value,onCommit}:{label:string;value:number|undefined;onCommit:(value:number)=>boolean}) {
  return <label>{label}<input key={value ?? 'mixed'} type="number" step="any" defaultValue={value ?? ''}
    placeholder={value===undefined ? 'Mixed' : undefined}
    onKeyDown={event=>{
      if (event.key==='Enter') event.currentTarget.blur();
      if (event.key==='Escape') {
        event.currentTarget.value = value===undefined ? '' : String(value);
        event.currentTarget.blur();
      }
    }}
    onBlur={event=>{
      const input = event.currentTarget;
      if (!Number.isFinite(input.valueAsNumber) || input.valueAsNumber===value || !onCommit(input.valueAsNumber)) {
        input.value = value===undefined ? '' : String(value);
      }
    }}/></label>;
}

export function SelectionInspector({objects,onMove,onField,onCopy,onDelete}:{
  objects:MapObject[];onMove:(axis:'x'|'y',value:number)=>boolean;
  onField:(key:ObjectField,value:ObjectFieldValue)=>boolean;onCopy:()=>void;onDelete:()=>void;
}) {
  const segments = objects.every(object=>object.kind==='wall' && object.value.kind==='snake-segment');
  const fields = sharedObjectFields(objects);
  const toggles = ['boostable','repeat'] as const;
  const sharedValue = (key:ObjectField) => {
    const value = objectFieldValue(objects[0],key);
    return objects.every(object=>objectFieldValue(object,key)===value) ? value : undefined;
  };
  const position = selectionBounds(objects);
  return <section className="selected group-selection" aria-label="Selected objects">
    <h3>{objects.length} objects selected</h3>
    <div className="actions compact">
      <button type="button" onClick={onCopy}>Copy selection</button>
      <button type="button" aria-keyshortcuts="Backspace Delete" onClick={onDelete}>Delete selection</button>
    </div>
    <div className="field-grid">
      <SharedNumber label="Selection X" value={position.x} onCommit={value=>onMove('x',value)}/>
      <SharedNumber label="Selection Y" value={position.y} onCommit={value=>onMove('y',value)}/>
      {fields.filter(key=>key!=='boostable' && key!=='repeat' && !isObjectColorField(key)).map(key=>{
        const value = sharedValue(key);
        const label = segments && key==='height' ? 'Thickness' : segments && key==='width' ? 'Length' : labels[key];
        return <SharedNumber key={key} label={label} value={typeof value==='number' ? value : undefined}
          onCommit={next=>onField(key,next)}/>;
      })}
    </div>
    {toggles.filter(key=>fields.includes(key)).map(key=><label className="check" key={key}>
      <input type="checkbox" checked={sharedValue(key)===true}
        ref={input=>{if(input)input.indeterminate=sharedValue(key)===undefined}}
        onChange={event=>onField(key,event.currentTarget.checked)}/> {labels[key]}
    </label>)}
    {objects.every(object=>object.kind==='wall') && <ObjectColors objects={objects} onChange={onField}/>}
  </section>;
}
