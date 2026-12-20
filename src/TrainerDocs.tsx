/// <reference types="vite/client" />

import { useEffect, useRef } from 'react';
import guide from '../GUIDE.md?raw';

const githubGuide = 'https://github.com/Soapsws/PLTrainer/blob/main/GUIDE.md';
const [introduction, ...sections] = guide.trim().split(/\n\n(?=## )/);
const [title, intro] = introduction.split('\n\n');

function guideText(text:string) {
  return text.split(/(\*\*[^*]+\*\*)/).map((part,index)=>
    part.startsWith('**') ? <strong key={index}>{part.slice(2,-2)}</strong> : part);
}

function guideSection(section:string, index:number) {
  const [heading,...blocks] = section.split('\n\n');
  return <section key={heading} aria-labelledby={`docs-section-${index}`}>
    <h3 id={`docs-section-${index}`} tabIndex={-1}>{heading.slice(3)}</h3>
    {blocks.map((block,blockIndex)=>{
      if (block.startsWith('### ')) return <h4 key={blockIndex}>{block.slice(4)}</h4>;
      if (block.startsWith('- ')) return <ul key={blockIndex}>
        {block.split('\n- ').map((item,itemIndex)=>
          <li key={itemIndex}>{guideText(itemIndex===0 ? item.slice(2) : item)}</li>)}
      </ul>;
      return <p key={blockIndex}>{guideText(block)}</p>;
    })}
  </section>;
}

export function TrainerDocs({onClose}:{onClose:()=>void}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(()=>{dialog.current?.showModal()},[]);

  return <dialog ref={dialog} className="modal appearance trainer-docs" aria-labelledby="docs-title"
    onCancel={event=>{event.preventDefault();onClose()}}>
    <div className="docs-header">
      <h2 id="docs-title">{title.slice(2)}</h2>
      <button type="button" className="side-brackets" onClick={onClose} autoFocus>Close</button>
    </div>
    <div className="docs-navigation">
      <label>Jump to
        <select defaultValue="" onChange={event=>{
          const heading = dialog.current?.querySelector<HTMLElement>(`#${event.currentTarget.value}`);
          event.currentTarget.value = '';
          heading?.focus();
        }}>
          <option value="" disabled>Choose a section</option>
          {sections.map((section,index)=><option key={index} value={`docs-section-${index}`}>
            {section.split('\n',1)[0].slice(3)}
          </option>)}
        </select>
      </label>
      <a href={githubGuide} target="_blank" rel="noreferrer">Guide on GitHub</a>
    </div>
    <div className="docs-content" tabIndex={0} aria-label="Trainer guide" role="region">
      <p>{guideText(intro)}</p>
      {sections.map(guideSection)}
    </div>
  </dialog>;
}
