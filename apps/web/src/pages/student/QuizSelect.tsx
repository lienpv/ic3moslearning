import {useEffect, useId, useRef, useState, type KeyboardEvent} from 'react';

interface Props {
 label: string;
 value: number;
 options: readonly {i: number; text: string}[];
 disabled: boolean;
 onChange: (value: number) => void;
}

export default function QuizSelect({label, value, options, disabled, onChange}: Props) {
 const id = useId();
 const root = useRef<HTMLDivElement>(null);
 const trigger = useRef<HTMLButtonElement>(null);
 const [open, setOpen] = useState(false);
 const [active, setActive] = useState(0);
 const items = [{i: -1, text: '- Chọn -'}, ...options];

 useEffect(() => {
  if (!open) return;
  function outside(event: PointerEvent) {
   if (event.button === 0 && !root.current?.contains(event.target as Node)) setOpen(false);
  }
  document.addEventListener('pointerdown', outside);
  return () => document.removeEventListener('pointerdown', outside);
 }, [open]);

 useEffect(() => {if (disabled) setOpen(false);}, [disabled]);

 function choose(index: number) {
  onChange(items[index].i);
  setOpen(false);
  trigger.current?.focus();
 }

 function keyDown(event: KeyboardEvent<HTMLDivElement>) {
  if (disabled) return;
  if (event.key === 'Tab') {setOpen(false); return;}
  if (event.key === 'Escape') {
   event.preventDefault();
   setOpen(false);
   trigger.current?.focus();
   return;
  }
  if (event.key === 'Enter' || event.key === ' ') {
   event.preventDefault();
   if (open) choose(active);
   else {setActive(Math.max(0, items.findIndex(item => item.i === value))); setOpen(true);}
   return;
  }
  if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
  event.preventDefault();
  const current = open ? active : Math.max(0, items.findIndex(item => item.i === value));
  const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 :
   (current + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
  setActive(next);
  setOpen(true);
 }

 return <div ref={root} className="study-grid-select" onKeyDown={keyDown}
  onPointerDown={event => {if (event.button === 2) event.preventDefault();}}
  onContextMenu={event => event.preventDefault()}>
  <button ref={trigger} type="button" role="combobox" aria-label={label}
   aria-expanded={open} aria-haspopup="listbox" aria-controls={open ? id : undefined}
   aria-activedescendant={open ? id + '-' + active : undefined} disabled={disabled}
   onClick={() => {
    setActive(Math.max(0, items.findIndex(item => item.i === value)));
    setOpen(current => !current);
   }}>
   {items.find(item => item.i === value)?.text ?? '- Chọn -'}
  </button>
  {open && <div id={id} role="listbox" aria-label={label} className="study-grid-options">
   {items.map((item, index) => <button key={item.i} id={id + '-' + index} type="button"
    role="option" aria-selected={item.i === value} tabIndex={-1} disabled={disabled}
    className={index === active ? 'active' : undefined} onClick={() => choose(index)}>
    {item.text}
   </button>)}
  </div>}
 </div>;
}
