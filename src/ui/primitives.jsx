import React, { createContext, useContext, useEffect, useState } from 'react';
import * as ReactDOM from 'react-dom';
import { BAND_META } from '../engines/learning.js';
import { PALETTE, clamp, cls, hexA } from '../lib/utils.js';
import { store } from '../store/store.js';
import { Icon } from './Icon.jsx';

/* ================= UI PRIMITIVES ================= */
const Ctx=createContext(null);
const useApp=()=>useContext(Ctx);
function useRows(t){const[rows,setRows]=useState(()=>store.ready?store.list(t):[]);
  useEffect(()=>{const read=()=>setRows(store.list(t));read();const u1=store.sub(t,read),u2=store.sub('*',read);return()=>{u1();u2();};},[t]);
  return rows;}
function Btn({children,variant='s',size='md',icon,loading,className='',disabled,...rest}){
  const sz=size==='sm'?'text-xs px-2.5 py-1.5':size==='lg'?'text-sm px-5 py-3':'text-sm px-3.5 py-2';
  return <button className={cls('btn focus-ring',`btn-${variant}`,sz,className)} disabled={disabled||loading} {...rest}>
    {loading?<Icon name="loader" size={15} className="spin"/>:icon?<Icon name={icon} size={size==='sm'?14:16}/>:null}{children}</button>;
}
function IBtn({icon,label,onClick,active,size=17,className='',badge,...rest}){
  return <button aria-label={label} title={label} onClick={onClick} className={cls('relative p-2 rounded-xl transition-all duration-200 focus-ring',active?'text-violet bg-violet/10':'text-mut hover:text-ink hover:bg-surface2',className)} {...rest}>
    <Icon name={icon} size={size}/>{badge>0&&<span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-coral text-white text-[9px] font-bold flex items-center justify-center">{badge>9?'9+':badge}</span>}</button>;
}
function Chip({color='violet',children,className='',dot}){
  const hex=PALETTE[color]||PALETTE.violet;
  return <span className={cls('inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold whitespace-nowrap',className)} style={{color:`var(--${color}-t, ${hex})`,background:hexA(hex,0.13),border:`1px solid ${hexA(hex,0.28)}`}}>{dot&&<span className="w-1.5 h-1.5 rounded-full" style={{background:hex}}/>}{children}</span>;
}
function BandChip({band}){const m=BAND_META[band]||BAND_META.none;return <Chip color={m.color}><Icon name={m.icon} size={11}/>{m.label}</Chip>;}
function Field({label,error,children,hint}){
  return <label className="block"><span className="block text-xs font-semibold text-mut mb-1.5">{label}</span>{children}
    {error&&<span className="flex items-center gap-1 text-xs mt-1.5" style={{color:'var(--coral-t)'}}><Icon name="warn" size={12}/>{error}</span>}
    {!error&&hint&&<span className="block text-[11px] text-mut mt-1.5">{hint}</span>}</label>;
}
function Toggle({checked,onChange,label}){
  return <button role="switch" aria-checked={checked} aria-label={label} onClick={()=>onChange(!checked)} className={cls('relative w-10 h-[22px] rounded-full transition-colors duration-200 focus-ring shrink-0',checked?'bg-violet':'bg-surface2 border border-line')}>
    <span className={cls('absolute top-[3px] w-4 h-4 rounded-full bg-white transition-all duration-200 shadow',checked?'left-[21px]':'left-[3px]')}/></button>;
}
function Slider({label,value,min,max,step=1,onChange,fmt,className=''}){
  const pct=((value-min)/(max-min))*100;
  return <div className={cls('flex items-center gap-2',className)}>
    {label&&<span className="text-[11px] font-semibold text-mut whitespace-nowrap">{label}</span>}
    <input type="range" min={min} max={max} step={step} value={value} onChange={e=>onChange(parseFloat(e.target.value))} style={{'--fill':pct+'%'}} className="flex-1 min-w-[60px]" aria-label={label}/>
    {fmt&&<span className="text-[11px] font-mono text-mut w-9 text-right">{fmt(value)}</span>}</div>;
}
function Seg({options,value,onChange,size='md'}){
  return <div className="inline-flex bg-surface2 border border-line rounded-xl p-0.5 gap-0.5">
    {options.map(o=>{const v=o.value!==undefined?o.value:o;const l=o.label!==undefined?o.label:o;
      return <button key={v} onClick={()=>onChange(v)} className={cls('rounded-[10px] font-semibold transition-all duration-200 focus-ring',size==='sm'?'px-2 py-1 text-[11px]':'px-3 py-1.5 text-xs',value===v?'bg-violet text-white shadow-glow':'text-mut hover:text-ink')}>{o.icon&&<Icon name={o.icon} size={12} className="inline mr-1 -mt-0.5"/>}{l}</button>;})}
  </div>;
}
function Modal({open,onClose,title,children,footer,width='max-w-lg'}){
  useEffect(()=>{if(!open)return;const h=e=>{if(e.key==='Escape')onClose();};document.addEventListener('keydown',h);return()=>document.removeEventListener('keydown',h);},[open,onClose]);
  if(!open)return null;
  return ReactDOM.createPortal(<div className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center p-0 sm:p-6" role="dialog" aria-modal="true">
    <div className="absolute inset-0" style={{background:'var(--scrim)',backdropFilter:'blur(4px)'}} onClick={onClose}/>
    <div className={cls('relative w-full pop-in card !rounded-b-none sm:!rounded-b-[1.1rem] max-h-[92dvh] flex flex-col',width)}>
      <div className="flex items-center justify-between px-5 py-4 border-b border-line shrink-0">
        <h3 className="font-display font-semibold text-base">{title}</h3><IBtn icon="x" label="Close" onClick={onClose}/></div>
      <div className="px-5 py-4 overflow-y-auto">{children}</div>
      {footer&&<div className="px-5 py-3.5 border-t border-line flex justify-end gap-2 shrink-0">{footer}</div>}
    </div></div>,document.body);
}
function Drawer({open,onClose,title,children,width='max-w-md',side='right'}){
  useEffect(()=>{if(!open)return;const h=e=>{if(e.key==='Escape')onClose();};document.addEventListener('keydown',h);return()=>document.removeEventListener('keydown',h);},[open,onClose]);
  if(!open)return null;
  return ReactDOM.createPortal(<div className="fixed inset-0 z-50">
    <div className="absolute inset-0" style={{background:'var(--scrim)',backdropFilter:'blur(3px)'}} onClick={onClose}/>
    <div className={cls('absolute top-0 bottom-0 w-full bg-surface border-line flex flex-col',side==='right'?'right-0 border-l drawer-in':'left-0 border-r drawer-l',width)}>
      <div className="flex items-center justify-between px-5 py-4 border-b border-line shrink-0"><h3 className="font-display font-semibold">{title}</h3><IBtn icon="x" label="Close" onClick={onClose}/></div>
      <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
    </div></div>,document.body);
}
function Empty({icon,title,body,cta,onCta,small}){
  return <div className={cls('flex flex-col items-center justify-center text-center',small?'py-8':'py-14')}>
    <div className="w-14 h-14 rounded-2xl flex items-center justify-center mb-4" style={{background:'linear-gradient(135deg,'+hexA(PALETTE.violet,.2)+','+hexA(PALETTE.cyan,.14)+')',border:'1px solid '+hexA(PALETTE.violet,.3)}}><Icon name={icon} size={24} className="text-violet"/></div>
    <h3 className="font-display font-semibold text-base mb-1">{title}</h3>
    <p className="text-sm text-mut max-w-sm mb-4">{body}</p>
    {cta&&<Btn variant="p" icon="plus" onClick={onCta}>{cta}</Btn>}</div>;
}
function Skel({className=''}){return <div className={cls('skel',className)}/>;}
function Ring({value,size=64,stroke=6,color=PALETTE.violet,label}){
  const r=(size-stroke)/2,c=2*Math.PI*r;
  return <div className="relative inline-flex items-center justify-center" style={{width:size,height:size}}>
    <svg width={size} height={size} className="-rotate-90"><circle cx={size/2} cy={size/2} r={r} fill="none" stroke="var(--surface2)" strokeWidth={stroke}/>
      <circle cx={size/2} cy={size/2} r={r} fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c*(1-clamp(value,0,100)/100)} style={{transition:'stroke-dashoffset .8s cubic-bezier(.2,.7,.2,1)'}}/></svg>
    <div className="absolute text-center"><div className="font-display font-bold" style={{fontSize:size*0.26}}>{Math.round(value)}</div>{label&&<div className="text-[8px] text-mut uppercase tracking-wide">{label}</div>}</div></div>;
}
function Spark({data,color=PALETTE.violet,w=72,h=22}){
  if(!data||data.length<2)return <div className="text-[10px] text-mut">—</div>;
  const max=100,min=0;const pts=data.map((v,i)=>[i/(data.length-1)*(w-4)+2,h-2-((v-min)/(max-min))*(h-4)]);
  return <svg width={w} height={h}><polyline points={pts.map(p=>p.join(',')).join(' ')} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>{pts.length&&<circle cx={pts[pts.length-1][0]} cy={pts[pts.length-1][1]} r="2.5" fill={color}/>}</svg>;
}
function PageHead({title,sub,actions}){
  return <div className="flex flex-wrap items-start justify-between gap-3 mb-5">
    <div><h1 className="font-display font-bold text-xl sm:text-2xl">{title}</h1>{sub&&<p className="text-sm text-mut mt-0.5">{sub}</p>}</div>
    {actions&&<div className="flex items-center gap-2 flex-wrap">{actions}</div>}</div>;
}
function SearchBox({value,onChange,placeholder,className=''}){
  return <div className={cls('relative',className)}><Icon name="search" size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-mut"/>
    <input className="inp !pl-9 !pr-8" value={value} onChange={e=>onChange(e.target.value)} placeholder={placeholder} aria-label={placeholder}/>
    {value&&<button className="absolute right-2.5 top-1/2 -translate-y-1/2 text-mut hover:text-ink" onClick={()=>onChange('')} aria-label="Clear search"><Icon name="x" size={13}/></button>}</div>;
}
function Kbd({children}){return <span className="kbd">{children}</span>;}

export { BandChip, Btn, Chip, Ctx, Drawer, Empty, Field, IBtn, Kbd, Modal, PageHead, Ring, SearchBox, Seg, Skel, Slider, Spark, Toggle, useApp, useRows };
