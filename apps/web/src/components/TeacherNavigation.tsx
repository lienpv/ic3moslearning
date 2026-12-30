import {useEffect,useRef,useState} from 'react';
import {NavLink,useLocation} from 'react-router-dom';
import {ChevronDown,Menu,X} from 'lucide-react';
import {teacherNavigation} from './teacher-menu';
import './teacher-navigation.css';
const compactQuery='(max-width: 1000px)';
export function TeacherNavigation({displayName,role='teacher'}:{displayName:string;role?:'admin'|'manager'|'teacher'}){
 const location=useLocation();
 const [expanded,setExpanded]=useState<string|null>('teaching');
 const [compact,setCompact]=useState(()=>window.matchMedia?.(compactQuery).matches??false);
 const [open,setOpen]=useState(false);
 const toggle=useRef<HTMLButtonElement>(null),sidebar=useRef<HTMLElement>(null);
 function close(){setOpen(false);toggle.current?.focus();}
 useEffect(()=>{
  const media=window.matchMedia?.(compactQuery);if(!media)return;
  const update=()=>{setCompact(media.matches);setOpen(false);};
  media.addEventListener('change',update);return()=>media.removeEventListener('change',update);
 },[]);
 useEffect(()=>{setOpen(false);},[location.key]);
 useEffect(()=>{
  if(!compact||!open)return;
  const previous=document.body.style.overflow;document.body.style.overflow='hidden';
  sidebar.current?.querySelector<HTMLButtonElement>('button')?.focus();
  function keydown(event:KeyboardEvent){
   if(event.key==='Escape'){event.preventDefault();close();}
   if(event.key!=='Tab')return;
   const elements=Array.from(sidebar.current?.querySelectorAll<HTMLElement>('button,a[href]')??[]).filter(el=>el.getClientRects().length>0);
   const first=elements[0],last=elements.at(-1);
   if(event.shiftKey&&document.activeElement===first){event.preventDefault();last?.focus();}
   else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first?.focus();}
  }
  document.addEventListener('keydown',keydown);
  return()=>{document.body.style.overflow=previous;document.removeEventListener('keydown',keydown);};
 },[compact,open]);
 return <>
  <button ref={toggle} className="teacher-menu-toggle" aria-label="Mở menu" aria-controls="teacher-navigation" aria-expanded={open} onClick={()=>setOpen(value=>!value)}><Menu size={22}/></button>
  {compact&&open&&<div className="teacher-menu-backdrop" onClick={close} aria-hidden="true"/>}
  <aside ref={sidebar} id="teacher-navigation" className={'teacher-sidebar teacher-navigation'+(open?' is-open':'')} aria-hidden={compact&&!open?true:undefined} inert={compact&&!open} role={compact&&open?'dialog':undefined} aria-modal={compact&&open?true:undefined} aria-label="Menu giáo viên">
   <div className="teacher-brand"><span>IC</span>IC3Learning<button className="teacher-menu-close" aria-label="Đóng menu" onClick={close}><X size={22}/></button></div>
   <nav aria-label="Quản lý giảng dạy">{teacherNavigation.map(group=><section className="teacher-nav-group" key={group.id}>
    <button className="teacher-nav-heading" aria-expanded={expanded===group.id} aria-controls={'teacher-group-'+group.id} onClick={()=>setExpanded(value=>value===group.id?null:group.id)}><span>{group.title}</span><ChevronDown size={15}/></button>
    <div className="teacher-nav-links" id={'teacher-group-'+group.id} hidden={expanded!==group.id}>{group.items.filter(item=>!('adminOnly'in item&&item.adminOnly)||role==='admin').map(item=><NavLink key={item.path} to={item.path} end={item.path==='/giao-vien'} onClick={()=>{if(compact)close();}}><item.icon size={18}/><span>{item.title}</span></NavLink>)}</div>
   </section>)}</nav>
   <div className="teacher-identity"><span>{displayName.slice(0,1).toUpperCase()}</span><div><b>{displayName}</b><small>{role==='admin'?'Quản trị':role==='manager'?'Quản lý':'Giáo viên'}</small></div></div>
  </aside>
 </>;
}
