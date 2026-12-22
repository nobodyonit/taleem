import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as ReactDOM from 'react-dom';
import { LIB, SUBJECT_DEFS } from '../data/library.js';
import { Sound } from '../lib/sound.js';
import { levelText } from '../lib/levels.js';
import { PALETTE, cls, dayKey, dueInfo, fmtRel, hexA } from '../lib/utils.js';
import { store } from '../store/store.js';
import { Icon } from '../ui/Icon.jsx';
import { Btn, Chip, Drawer, IBtn, Kbd, useApp, useRows } from '../ui/primitives.jsx';

/* ================= APP SHELL ================= */
const NAV=[
  {group:'Overview',items:[{path:'dashboard',label:'Dashboard',icon:'dashboard'},{path:'classes',label:'My Classes',icon:'library'},{path:'messages',label:'Messages',icon:'chat'}]},
  {group:'Organize',items:[{path:'subjects',label:'My Subjects',icon:'book'},{path:'deadlines',label:'Deadline Manager',icon:'calendar'},{path:'documents',label:'My Documents',icon:'file'}]},
  {group:'Learn',items:[{path:'assistant',label:'AI Study Assistant',icon:'chat'},{path:'learn',label:'Learn & Quiz',icon:'cap'},{path:'detective',label:'Mistake Detective',icon:'bug'},{path:'mindmaps',label:'Mind Maps',icon:'network'},{path:'voice',label:'Voice Learning',icon:'headphones'}]},
  {group:'Insights',items:[{path:'progress',label:'My Progress',icon:'trendUp'},{path:'analytics',label:'Analytics',icon:'bars'}]},
  {group:'Account',items:[{path:'profile',label:'Profile',icon:'user'},{path:'settings',label:'Settings',icon:'settings'}]},
];
const TEACHER_NAV=[
  {group:'Teaching',items:[{path:'dashboard',label:'Dashboard',icon:'dashboard'},{path:'classes',label:'My Classes',icon:'library'},{path:'messages',label:'Messages',icon:'chat'}]},
  {group:'Account',items:[{path:'profile',label:'Profile',icon:'user'},{path:'settings',label:'Settings',icon:'settings'}]},
];
const SCHOOL_NAV=[
  {group:'School',items:[{path:'dashboard',label:'Dashboard',icon:'dashboard'},{path:'people',label:'People',icon:'user'},{path:'classes',label:'Classes',icon:'library'},{path:'news',label:'Announcements',icon:'bell'},{path:'fees',label:'Fees',icon:'percent'},{path:'family',label:'Family codes',icon:'key'},{path:'messages',label:'Messages',icon:'chat'}]},
  {group:'Account',items:[{path:'school',label:'School settings',icon:'shield'},{path:'settings',label:'Settings',icon:'settings'}]},
];
const PARENT_NAV=[
  {group:'My family',items:[{path:'dashboard',label:'My children',icon:'user'},{path:'messages',label:'Messages',icon:'chat'}]},
  {group:'Account',items:[{path:'profile',label:'Profile',icon:'user'},{path:'settings',label:'Settings',icon:'settings'}]},
];
const navFor=(role)=>role==='teacher'?TEACHER_NAV:role==='school'?SCHOOL_NAV:role==='parent'?PARENT_NAV:NAV;
const PAGE_TITLES={...Object.fromEntries([...NAV,...TEACHER_NAV,...SCHOOL_NAV,...PARENT_NAV].flatMap(g=>g.items.map(i=>[i.path,i.label]))),class:'Class',child:'My child'};
const isActivePath=(cur,path)=>cur==='/app/'+path||(path==='classes'&&cur==='/app/class')||(path==='dashboard'&&cur==='/app/child');
function NestMark({size=34}){
  return <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden="true" className="shrink-0">
    <rect width="40" height="40" rx="11" fill="#0D8576"/>
    <path d="M10.5 14.8c3.3-1.7 6.6-1.7 9.5.3 2.9-2 6.2-2 9.5-.3v9.6c-3.3-1.7-6.6-1.7-9.5.3-2.9-2-6.2-2-9.5-.3z" fill="#EAF4F1"/>
    <path d="M20 15.2v9.8" stroke="#0D8576" strokeWidth="1.3"/>
    <path d="M7.4 25.2c2.9 6.6 22.3 6.6 25.2 0" fill="none" stroke="#F4A62A" strokeWidth="2.6" strokeLinecap="round"/>
    <path d="M10.6 29.4c4.6 2.7 14.2 2.7 18.8 0" fill="none" stroke="#F4A62A" strokeWidth="1.7" strokeLinecap="round" opacity=".7"/>
  </svg>;
}
function Logo({size=26,withText=true,light}){
  return <span className="inline-flex items-center gap-2.5 select-none">
    <NestMark size={size+8}/>
    {withText&&<span className={cls('font-display font-bold tracking-tight',light?'text-lg':'text-[17px]')}>Taleem <span style={{color:'var(--nest)'}}>Nest</span></span>}</span>;
}
function Avatar({profile,size=32}){
  const name=profile?.name||'?';const initials=name.split(' ').map(w=>w[0]).slice(0,2).join('').toUpperCase();
  return profile?.avatar_url
    ?<img src={profile.avatar_url} alt={name} className="rounded-full object-cover shrink-0" style={{width:size,height:size}}/>
    :<span className="rounded-full flex items-center justify-center font-display font-bold text-white shrink-0" style={{width:size,height:size,fontSize:size*0.36,background:'linear-gradient(135deg,#0D8576,#C98A1E)'}}>{initials}</span>;
}
function useOutside(ref,onOut){useEffect(()=>{const h=e=>{if(ref.current&&!ref.current.contains(e.target))onOut();};document.addEventListener('mousedown',h);document.addEventListener('touchstart',h);return()=>{document.removeEventListener('mousedown',h);document.removeEventListener('touchstart',h);};},[ref,onOut]);}
function SyncPill(){
  const{nav}=useApp();const[open,setOpen]=useState(false);const ref=useRef(null);useOutside(ref,()=>setOpen(false));
  const[,force]=useState(0);useEffect(()=>{const u=store.sub('*',()=>force(x=>x+1));return u;},[]);
  const cloud=store.engine==='cloud';const off=!store.online;
  const label=cloud?(off?'Offline · '+store.outboxCount+' queued':'Cloud · live'):(off?'Offline · vault':'Local vault');
  const color=cloud&&!off?'mint':off?'amber':'violet';
  return <div className="relative" ref={ref}>
    <button onClick={()=>setOpen(o=>!o)} className="hidden sm:flex items-center gap-1.5 px-2.5 py-1.5 rounded-full text-[11px] font-semibold border transition-all hover:bg-surface2 focus-ring" style={{color:`var(--${color}-t)`,borderColor:hexA(PALETTE[color],0.35),background:hexA(PALETTE[color],0.08)}}>
      <span className={cls('w-1.5 h-1.5 rounded-full',!off&&'pulse-dot')} style={{background:PALETTE[color]}}/><Icon name={cloud?(off?'wifiOff':'cloud'):(off?'wifiOff':'database')} size={12}/>{label}</button>
    <button onClick={()=>setOpen(o=>!o)} className="sm:hidden p-2 rounded-xl text-mut" aria-label="Sync status"><span className="w-2.5 h-2.5 rounded-full block pulse-dot" style={{background:PALETTE[color]}}/></button>
    {open&&<div className="absolute right-0 top-full mt-2 w-72 card p-4 pop-in z-[45]">
      <div className="flex items-center gap-2 mb-2"><Icon name={cloud?'cloud':'database'} size={16} className="text-violet"/><span className="font-display font-semibold text-sm">{cloud?'Cloud account sync':'On-device vault'}</span></div>
      <p className="text-xs text-mut mb-3">{cloud?'Every chat, quiz and deadline is saved to your account; changes reach your other devices in about a second. Offline writes queue and flush on reconnect.':'Data lives in this browser\u2019s IndexedDB vault and syncs live across tabs. Sign in with an account to save it in the cloud.'}</p>
      <div className="space-y-1.5 text-xs mb-3">
        <div className="flex justify-between"><span className="text-mut">Engine</span><span className="font-semibold">{cloud?'Supabase + Realtime':'IndexedDB + BroadcastChannel'}</span></div>
        <div className="flex justify-between"><span className="text-mut">Connection</span><span className="font-semibold" style={{color:off?'var(--amber-t)':'var(--mint-t)'}}>{off?'Offline':'Online'}</span></div>
        <div className="flex justify-between"><span className="text-mut">Queued writes</span><span className="font-mono">{store.outboxCount}</span></div>
        {store.lastSync&&<div className="flex justify-between"><span className="text-mut">Last sync</span><span>{fmtRel(store.lastSync)}</span></div>}
      </div>
      <Btn size="sm" variant="s" icon="settings" className="w-full" onClick={()=>{setOpen(false);nav('/app/settings');}}>Sync settings</Btn>
    </div>}
  </div>;
}
function BellMenu(){
  const{nav,toast}=useApp();const deadlines=useRows('deadlines');
  const[open,setOpen]=useState(false);const ref=useRef(null);useOutside(ref,()=>setOpen(false));
  const pending=deadlines.filter(d=>d.status!=='done');
  const overdue=pending.filter(d=>new Date(d.due_at)<new Date());
  const soon=pending.filter(d=>new Date(d.due_at)>=new Date()).sort((a,b)=>a.due_at.localeCompare(b.due_at)).slice(0,5);
  const count=overdue.length+soon.filter(d=>(new Date(d.due_at)-Date.now())<2*86400000).length;
  const done=(d)=>{store.update('deadlines',d.id,{status:'done'});Sound.play('done');
    store.insert('study_activity',{type:'deadline',title:'Completed: '+d.title,minutes:0,day:dayKey(new Date()),meta:{}});
    toast('Deadline completed — nice.','success',{label:'Undo',fn:()=>store.update('deadlines',d.id,{status:d.status})});};
  return <div className="relative" ref={ref}>
    <IBtn icon="bell" label="Deadline alerts" badge={count} onClick={()=>setOpen(o=>!o)} active={open}/>
    {open&&<div className="absolute right-0 top-full mt-2 w-80 max-w-[calc(100vw-24px)] card pop-in z-[45] overflow-hidden">
      <div className="px-4 py-3 border-b border-line flex items-center justify-between"><span className="font-display font-semibold text-sm">Deadline alerts</span><Chip color={overdue.length?'coral':'mint'}>{overdue.length?overdue.length+' overdue':'All clear'}</Chip></div>
      <div className="max-h-72 overflow-y-auto">
        {overdue.length===0&&soon.length===0&&<p className="text-sm text-mut px-4 py-6 text-center">Nothing due. Future you says thanks. 🎉</p>}
        {overdue.map(d=><div key={d.id} className="px-4 py-2.5 border-b border-line flex items-center gap-2" style={{background:hexA(PALETTE.coral,0.06)}}>
          <Icon name="warn" size={14} className="text-coral shrink-0"/><div className="flex-1 min-w-0"><div className="text-xs font-semibold truncate">{d.title}</div><div className="text-[10px]" style={{color:'var(--coral-t)'}}>{dueInfo(d).label}</div></div>
          <Btn size="sm" variant="s" onClick={()=>done(d)}>Done</Btn></div>)}
        {soon.map(d=><div key={d.id} className="px-4 py-2.5 border-b border-line flex items-center gap-2">
          <Icon name="clock" size={14} className="text-amber shrink-0"/><div className="flex-1 min-w-0"><div className="text-xs font-semibold truncate">{d.title}</div><div className="text-[10px] text-mut">{dueInfo(d).label}</div></div>
          <Btn size="sm" variant="s" onClick={()=>done(d)}>Done</Btn></div>)}
      </div>
      <button className="w-full px-4 py-2.5 text-xs font-semibold text-violet hover:bg-surface2 flex items-center justify-center gap-1" onClick={()=>{setOpen(false);nav('/app/deadlines');}}>Open Deadline Manager<Icon name="arrowR" size={12}/></button>
    </div>}
  </div>;
}
function AvatarMenu(){
  const{profile,nav,signOut,role}=useApp();const[open,setOpen]=useState(false);const ref=useRef(null);useOutside(ref,()=>setOpen(false));
  const item=(icon,label,fn)=> <button className="w-full flex items-center gap-2.5 px-4 py-2.5 text-sm hover:bg-surface2 text-left" onClick={()=>{setOpen(false);fn();}}><Icon name={icon} size={15} className="text-mut"/>{label}</button>;
  return <div className="relative" ref={ref}>
    <button onClick={()=>setOpen(o=>!o)} className="rounded-full focus-ring hover:ring-2 hover:ring-violet/50 transition-shadow" aria-label="Account menu"><Avatar profile={profile} size={32}/></button>
    {open&&<div className="absolute right-0 top-full mt-2 w-64 card pop-in z-[45] overflow-hidden">
      <div className="px-4 py-3 border-b border-line flex items-center gap-3"><Avatar profile={profile} size={38}/>
        <div className="min-w-0"><div className="font-semibold text-sm truncate">{profile?.name}</div><div className="text-[11px] text-mut truncate">{role==='parent'?'Parent':profile?.university||'Student'}</div></div></div>
      {profile?.demo&&<div className="px-4 py-2 text-[11px] font-semibold flex items-center gap-1.5" style={{color:'var(--amber-t)',background:hexA(PALETTE.amber,0.08)}}><Icon name="sparkles" size={12}/>Demo workspace · sample data</div>}
      {item('user','Profile',()=>nav('/app/profile'))}
      {item('settings','Settings',()=>nav('/app/settings'))}
      {item('logout','Sign out',signOut)}
    </div>}
  </div>;
}
function CommandPalette({open,onClose}){
  const{nav,settings,updateSettings,toggleTheme,role}=useApp();
  const subjects=useRows('subjects');const deadlines=useRows('deadlines');
  const[q,setQ]=useState('');const[sel,setSel]=useState(0);const inputRef=useRef(null);
  useEffect(()=>{if(open){setQ('');setSel(0);setTimeout(()=>inputRef.current?.focus(),50);}},[open]);
  const items=useMemo(()=>{
    const list=[];
    navFor(role).flatMap(g=>g.items).forEach(i=>list.push({group:'Pages',icon:i.icon,label:i.label,hint:'Go to page',run:()=>nav('/app/'+i.path)}));
    if(role==='student'&&store.engine!=='cloud')LIB.forEach(t=>list.push({group:'Topics',icon:'cap',label:t.name,hint:SUBJECT_DEFS[t.subj].name+' · start lesson',run:()=>nav('/app/learn',{topicId:t.id})}));
    if(role==='student')subjects.forEach(s=>list.push({group:'Subjects',icon:s.icon||'book',label:s.name,hint:'Open subject',run:()=>nav('/app/subjects',{openSubject:s.id})}));
    if(role==='student')deadlines.filter(d=>d.status!=='done').forEach(d=>list.push({group:'Deadlines',icon:'calendar',label:d.title,hint:dueInfo(d).label,run:()=>nav('/app/deadlines',{highlight:d.id})}));
    if(role==='teacher')list.push({group:'Actions',icon:'plus',label:'New class',hint:'Create',run:()=>nav('/app/classes',{new:true})});
    if(role==='school')list.push({group:'Actions',icon:'plus',label:'New announcement',hint:'Create',run:()=>nav('/app/news')});
    if(role==='student'){list.push({group:'Actions',icon:'plus',label:'New deadline',hint:'Create',run:()=>nav('/app/deadlines',{new:true})});
    list.push({group:'Actions',icon:'plus',label:'New subject',hint:'Create',run:()=>nav('/app/subjects',{new:true})});
    list.push({group:'Actions',icon:'cap',label:'Start a quiz',hint:'Learn & Quiz',run:()=>nav('/app/learn')});}
    list.push({group:'Actions',icon:settings.theme==='dark'?'sun':'moon',label:'Toggle theme',hint:'Appearance',run:toggleTheme});
    list.push({group:'Actions',icon:settings.sound?'volX':'vol',label:settings.sound?'Mute sounds':'Unmute sounds',hint:'Audio',run:()=>updateSettings({sound:!settings.sound})});
    list.push({group:'Actions',icon:'shield',label:'Run diagnostics',hint:'Self-test suite',run:()=>nav('/app/settings',{scroll:'diagnostics',run:true})});
    if(!q.trim())return list.filter(i=>i.group==='Pages'||i.group==='Actions').slice(0,14);
    const nq=q.toLowerCase();
    return list.map(i=>{const l=i.label.toLowerCase();let score=0;if(l.includes(nq))score=100-l.indexOf(nq);else{let qi=0;for(const ch of l){if(ch===nq[qi])qi++;}if(qi>=nq.length)score=10;}return{...i,score};}).filter(i=>i.score>0).sort((a,b)=>b.score-a.score).slice(0,12);
  },[q,subjects,deadlines,settings]);
  useEffect(()=>{setSel(0);},[q]);
  if(!open)return null;
  const groups=[...new Set(items.map(i=>i.group))];
  const run=(i)=>{onClose();i.run();};
  return ReactDOM.createPortal(<div className="fixed inset-0 z-[70] flex justify-center pt-[12dvh] px-4">
    <div className="absolute inset-0" style={{background:'var(--scrim)',backdropFilter:'blur(5px)'}} onClick={onClose}/>
    <div className="relative w-full max-w-xl card overflow-hidden pop-in h-fit max-h-[70dvh] flex flex-col" onKeyDown={e=>{
      if(e.key==='ArrowDown'){e.preventDefault();setSel(s=>(s+1)%items.length);}
      if(e.key==='ArrowUp'){e.preventDefault();setSel(s=>(s-1+items.length)%items.length);}
      if(e.key==='Enter'&&items[sel])run(items[sel]);
      if(e.key==='Escape')onClose();}}>
      <div className="flex items-center gap-3 px-4 py-3.5 border-b border-line">
        <Icon name="search" size={17} className="text-violet"/><input ref={inputRef} value={q} onChange={e=>setQ(e.target.value)} placeholder="Search pages, topics, subjects, deadlines…" className="flex-1 bg-transparent outline-none text-sm placeholder:text-mut"/>
        <Kbd>esc</Kbd></div>
      <div className="overflow-y-auto py-2">
        {items.length===0&&<p className="text-sm text-mut text-center py-8">No matches for “{q}”.</p>}
        {groups.map(g=><div key={g}><div className="px-4 pt-2 pb-1 text-[10px] font-bold uppercase tracking-wider text-mut">{g}</div>
          {items.map((i,idx)=>i.group===g&&<button key={idx} onMouseEnter={()=>setSel(idx)} onClick={()=>run(i)} className={cls('w-full flex items-center gap-3 px-4 py-2.5 text-left transition-colors',sel===idx?'bg-violet/15':'hover:bg-surface2')}>
            <Icon name={i.icon} size={15} className={sel===idx?'text-violet':'text-mut'}/><span className="text-sm flex-1 truncate">{i.label}</span><span className="text-[10px] text-mut truncate max-w-[40%]">{i.hint}</span></button>)}
        </div>)}
      </div>
      <div className="px-4 py-2 border-t border-line flex items-center gap-3 text-[10px] text-mut"><span><Kbd>↑↓</Kbd> navigate</span><span><Kbd>↵</Kbd> open</span><span className="ml-auto flex items-center gap-1"><Icon name="command" size={10}/>K anywhere</span></div>
    </div></div>,document.body);
}
function SidebarContent({onNavigate}){
  const{route,nav,profile,role}=useApp();
  return <div className="flex flex-col h-full">
    <div className="px-5 pt-5 pb-4"><button onClick={()=>nav('/landing')} className="focus-ring rounded-lg" aria-label="Taleem Nest home"><Logo/></button></div>
    <nav className="flex-1 overflow-y-auto px-3 pb-4 space-y-4">
      {navFor(role).map(g=><div key={g.group}>
        <div className="px-2.5 pb-1.5 text-[10px] font-bold uppercase tracking-[0.12em] text-mut">{g.group}</div>
        {g.items.map(i=>{const active=isActivePath(route.path,i.path);
          return <button key={i.path} onClick={()=>{nav('/app/'+i.path);onNavigate&&onNavigate();}} className={cls('w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-[13px] font-medium transition-all duration-200 mb-0.5 focus-ring',active?'text-white shadow-glow':'text-mut hover:text-ink hover:bg-surface2')} style={active?{background:'linear-gradient(100deg,#0D8576,#0F7488)'}:{}}>
            <Icon name={i.icon} size={16} className={active?'text-cyan':''}/>{i.label}{active&&<span className="ml-auto w-1.5 h-1.5 rounded-full bg-cyan"/>}</button>;})}
      </div>)}
    </nav>
    <div className="px-4 py-4 border-t border-line flex items-center gap-2.5">
      <Avatar profile={profile} size={30}/><div className="min-w-0 flex-1"><div className="text-xs font-semibold truncate">{profile?.name}</div><div className="text-[10px] text-mut truncate">{role==='teacher'?'Teacher':role==='school'?'School account':role==='parent'?'Parent':profile?.demo?'Demo workspace':levelText(profile?.degree,profile?.semester)}</div></div>
    </div>
  </div>;
}
function Shell({children}){
  const{route,nav,settings,updateSettings,toggleTheme,profile,role}=useApp();
  const[drawer,setDrawer]=useState(false);const[palette,setPalette]=useState(false);
  useEffect(()=>{const h=e=>{if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='k'){e.preventDefault();setPalette(p=>!p);}};document.addEventListener('keydown',h);return()=>document.removeEventListener('keydown',h);},[]);
  const mainRef=useRef(null);
  useEffect(()=>{mainRef.current&&mainRef.current.scrollTo(0,0);setDrawer(false);},[route.path]);
  const tabs=role==='parent'?[{path:'dashboard',icon:'user',label:'Children'},{path:'profile',icon:'user',label:'Profile'},{path:'more',icon:'menu',label:'More'}]:role==='school'?[{path:'dashboard',icon:'dashboard',label:'Home'},{path:'people',icon:'user',label:'People'},{path:'classes',icon:'library',label:'Classes'},{path:'more',icon:'menu',label:'More'}]:role==='teacher'?[{path:'dashboard',icon:'dashboard',label:'Home'},{path:'classes',icon:'library',label:'Classes'},{path:'profile',icon:'user',label:'Profile'},{path:'more',icon:'menu',label:'More'}]:[{path:'dashboard',icon:'dashboard',label:'Home'},{path:'learn',icon:'cap',label:'Learn'},{path:'deadlines',icon:'calendar',label:'Due'},{path:'classes',icon:'library',label:'Classes'},{path:'assistant',icon:'chat',label:'Chat'},{path:'more',icon:'menu',label:'More'}];
  return <div className="h-full flex">
    <aside className="hidden lg:block w-60 shrink-0 border-r border-line bg-surface"><SidebarContent/></aside>
    <Drawer open={drawer} onClose={()=>setDrawer(false)} title="Navigate" side="left" width="max-w-[280px]"><div className="-mx-5 -my-4 h-full"><SidebarContent onNavigate={()=>setDrawer(false)}/></div></Drawer>
    <div className="flex-1 flex flex-col min-w-0">
      <header className="h-14 shrink-0 border-b border-line bg-surface/80 flex items-center gap-1 px-3 sm:px-4 sticky top-0 z-40" style={{backdropFilter:'blur(12px)'}}>
        <IBtn icon="menu" label="Open navigation" className="lg:hidden" onClick={()=>setDrawer(true)}/>
        <span className="lg:hidden mr-1"><Logo size={20} withText={false}/></span>
        <h2 className="font-display font-semibold text-sm hidden md:block truncate">{PAGE_TITLES[route.path.replace('/app/','')]||'Taleem Nest'}</h2>
        {profile?.demo&&<Chip color="amber" className="hidden md:inline-flex ml-2"><Icon name="sparkles" size={10}/>Demo data</Chip>}
        <div className="flex-1"/>
        <button onClick={()=>setPalette(true)} className="hidden sm:flex items-center gap-2 px-3 py-1.5 rounded-xl border border-line bg-surface2 text-mut text-xs hover:border-line2 transition-colors mr-1 focus-ring" aria-label="Search (Command K)">
          <Icon name="search" size={13}/>Search<Kbd>⌘K</Kbd></button>
        <IBtn icon="search" label="Search" className="sm:hidden" onClick={()=>setPalette(true)}/>
        <BellMenu/>
        <IBtn icon={settings.sound?'vol':'volX'} label={settings.sound?'Mute sounds':'Unmute sounds'} active={settings.sound} onClick={()=>{updateSettings({sound:!settings.sound});if(!settings.sound)setTimeout(()=>Sound.play('tick'),60);}}/>
        <IBtn icon={settings.theme==='dark'?'moon':settings.theme==='light'?'sun':'monitor'} label={'Theme: '+settings.theme+' (click to cycle)'} onClick={toggleTheme}/>
        <SyncPill/><div className="ml-1"><AvatarMenu/></div>
      </header>
      <main ref={mainRef} className="flex-1 overflow-y-auto overflow-x-hidden pb-24 lg:pb-8" id="main-scroll">
        <div key={route.path} className="page-in max-w-6xl mx-auto px-4 sm:px-6 py-5 sm:py-7">{children}</div>
      </main>
      <nav className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-surface/95 border-t border-line flex" style={{backdropFilter:'blur(12px)',paddingBottom:'env(safe-area-inset-bottom)'}}>
        {tabs.map(t=>{const active=t.path!=='more'&&isActivePath(route.path,t.path);
          return <button key={t.path} onClick={()=>t.path==='more'?setDrawer(true):nav('/app/'+t.path)} className={cls('flex-1 flex flex-col items-center gap-0.5 py-2.5 text-[10px] font-semibold transition-colors',active?'text-violet':'text-mut')}>
            <Icon name={t.icon} size={19}/>{t.label}</button>;})}
      </nav>
    </div>
    <CommandPalette open={palette} onClose={()=>setPalette(false)}/>
  </div>;
}

export { navFor, NestMark, Avatar, AvatarMenu, BellMenu, CommandPalette, Logo, NAV, PAGE_TITLES, Shell, SidebarContent, SyncPill, useOutside };
