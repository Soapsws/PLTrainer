export function CommitNumberField({label,value,ariaLabel,onCommit}:{
  label:string;value:number|undefined;ariaLabel?:string;onCommit:(value:number)=>boolean|void;
}) {
  return <label>{label}<input key={value ?? 'mixed'} data-commit-number type="number" step="any" defaultValue={value ?? ''}
    aria-label={ariaLabel} placeholder={value===undefined ? 'Mixed' : undefined}
    onKeyDown={event=>{
      if (event.key==='Enter' || event.key==='Escape') {
        event.preventDefault();
        if (event.key==='Escape') event.currentTarget.value = value===undefined ? '' : String(value);
        event.currentTarget.blur();
      }
    }}
    onBlur={event=>{
      const input = event.currentTarget;
      const next = input.valueAsNumber;
      if (!Number.isFinite(next) || next===value || onCommit(next)===false) {
        input.value = value===undefined ? '' : String(value);
      }
    }}/></label>;
}
