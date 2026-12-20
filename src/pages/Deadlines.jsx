import { ClassWorkStrip } from '../classroom/schedule.jsx';
import React, { useEffect, useMemo, useState } from 'react';
import { Sound } from '../lib/sound.js';
import { PALETTE, cls, dayKey, dueInfo, fmtDateFull, hexA, toLocalInput } from '../lib/utils.js';
import { store } from '../store/store.js';
import { Icon } from '../ui/Icon.jsx';
import { Btn, Chip, Empty, Field, IBtn, Modal, PageHead, SearchBox, Seg, useApp, useRows } from '../ui/primitives.jsx';

/* ================= DEADLINES PAGE ================= */
function DeadlineModal({open,onClose,existing,presetDate}){
  const{toast}=useApp();const subjects=useRows('subjects');
  const blank=()=>{const d=new Date();d.setDate(d.getDate()+3);d.setHours(17,0,0,0);return{title:'',subject_id:'',due_at:d.toISOString(),priority:'medium',status:'todo',notes:''};};
  const[form,setForm]=useState(blank());const[err,setErr]=useState({});
  useEffect(()=>{if(open){const base=existing?{title:existing.title,subject_id:existing.subject_id||'',due_at:existing.due_at,priority:existing.priority,status:existing.status,notes:existing.notes||''}:blank();
    if(presetDate&&!existing){const d=new Date(presetDate+'T17:00');base.due_at=d.toISOString();}
    setForm(base);setErr({});}},[open,existing,presetDate]);
  const save=()=>{const e={};if(!form.title.trim())e.title='What needs doing?';if(!form.due_at||isNaN(new Date(form.due_at)))e.due='Pick a valid due date & time.';
    if(Object.keys(e).length){setErr(e);return;}
    const data={...form,title:form.title.trim(),subject_id:form.subject_id||null};
    if(existing){store.update('deadlines',existing.id,data);toast('Deadline updated.','success');}
    else{store.insert('deadlines',{...data,position:store.list('deadlines').length});toast('Deadline added.','success');}
    onClose();};
  return <Modal open={open} onClose={onClose} title={existing?'Edit deadline':'New deadline'} footer={<><Btn variant="ghost" onClick={onClose}>Cancel</Btn><Btn variant="p" icon="check" onClick={save}>{existing?'Save':'Add deadline'}</Btn></>}>
    <div className="space-y-4">
      <Field label="Title" error={err.title}><input className={cls('inp',err.title&&'inp-err')} value={form.title} onChange={e=>setForm(f=>({...f,title:e.target.value}))} placeholder="e.g. Problem Set 5 — Eigenvalues" autoFocus/></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Due date & time" error={err.due}><input type="datetime-local" className={cls('inp',err.due&&'inp-err')} value={toLocalInput(form.due_at)} onChange={e=>{if(e.target.value)setForm(f=>({...f,due_at:new Date(e.target.value).toISOString()}));}}/></Field>
        <Field label="Subject"><select className="inp" value={form.subject_id} onChange={e=>setForm(f=>({...f,subject_id:e.target.value}))}><option value="">No subject</option>{subjects.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></Field>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Priority"><Seg options={[{value:'low',label:'Low'},{value:'medium',label:'Med'},{value:'high',label:'High'}]} value={form.priority} onChange={v=>setForm(f=>({...f,priority:v}))} size="sm"/></Field>
        <Field label="Status"><select className="inp" value={form.status} onChange={e=>setForm(f=>({...f,status:e.target.value}))}><option value="todo">To do</option><option value="doing">In progress</option><option value="done">Done</option></select></Field>
      </div>
      <Field label="Notes"><textarea className="inp min-h-[70px]" value={form.notes} onChange={e=>setForm(f=>({...f,notes:e.target.value}))} placeholder="Optional details, links, page numbers…"/></Field>
    </div>
  </Modal>;
}
function CalendarMonth({deadlines,onPick,picked}){
  const[cur,setCur]=useState(()=>{const d=new Date();return{y:d.getFullYear(),m:d.getMonth()};});
  const first=new Date(cur.y,cur.m,1);const startDow=(first.getDay()+6)%7;const dim=new Date(cur.y,cur.m+1,0).getDate();
  const cells=[];for(let i=0;i<startDow;i++)cells.push(null);for(let d=1;d<=dim;d++)cells.push(d);
  const byDay={};deadlines.forEach(d=>{const k=dayKey(d.due_at);(byDay[k]=byDay[k]||[]).push(d);});
  const todayK=dayKey(new Date());
  return <div className="card p-4">
    <div className="flex items-center justify-between mb-3">
      <IBtn icon="chevL" label="Previous month" onClick={()=>setCur(c=>({y:c.m===0?c.y-1:c.y,m:(c.m+11)%12}))}/>
      <span className="font-display font-semibold">{new Date(cur.y,cur.m).toLocaleDateString('en-US',{month:'long',year:'numeric'})}</span>
      <div className="flex gap-1"><Btn size="sm" variant="ghost" onClick={()=>{const d=new Date();setCur({y:d.getFullYear(),m:d.getMonth()});}}>Today</Btn>
        <IBtn icon="chevR" label="Next month" onClick={()=>setCur(c=>({y:c.m===11?c.y+1:c.y,m:(c.m+1)%12}))}/></div></div>
    <div className="grid grid-cols-7 gap-1 mb-1">{['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(d=><div key={d} className="text-center text-[10px] font-bold text-mut py-1">{d}</div>)}</div>
    <div className="grid grid-cols-7 gap-1">
      {cells.map((d,i)=>{if(!d)return <div key={i} className="min-h-[64px]"/>;
        const k=dayKey(new Date(cur.y,cur.m,d));const items=byDay[k]||[];const today=k===todayK;
        return <button key={i} onClick={()=>onPick(k)} className={cls('min-h-[64px] rounded-xl border p-1.5 text-left transition-colors focus-ring align-top',picked===k?'border-violet bg-violet/10':'border-line hover:border-line2',today&&'ring-1 ring-violet')}>
          <span className={cls('text-[11px] font-semibold',today?'text-violet':'text-mut')}>{d}</span>
          <div className="space-y-0.5 mt-1">{items.slice(0,2).map(it=><div key={it.id} className="text-[9px] leading-tight truncate rounded px-1 py-0.5 font-medium" style={{background:hexA(PALETTE[it.status==='done'?'mint':it.priority==='high'?'coral':it.priority==='medium'?'amber':'sky'],0.16),color:`var(--${it.status==='done'?'mint':it.priority==='high'?'coral':it.priority==='medium'?'amber':'sky'}-t)`}}>{it.title}</div>)}
            {items.length>2&&<div className="text-[9px] text-mut px-1">+{items.length-2} more</div>}</div>
        </button>;})}
    </div></div>;
}
function DeadlinesPage(){
  const{toast,intent,clearIntent}=useApp();
  const deadlines=useRows('deadlines'),subjects=useRows('subjects'),views=useRows('saved_views').filter(v=>v.page==='deadlines');
  const[view,setView]=useState('list');const[modal,setModal]=useState(null);const[q,setQ]=useState('');
  const[status,setStatus]=useState('all');const[priority,setPriority]=useState('all');const[subjF,setSubjF]=useState('all');const[sort,setSort]=useState('due');
  const[selected,setSelected]=useState(new Set());const[dragId,setDragId]=useState(null);const[dropId,setDropId]=useState(null);
  const[pickedDay,setPickedDay]=useState(null);const[highlight,setHighlight]=useState(null);
  const[savingView,setSavingView]=useState(false);const[viewName,setViewName]=useState('');
  useEffect(()=>{if(intent?.new){setModal({});clearIntent();}
    if(intent?.view){setView(intent.view);clearIntent();}
    if(intent?.highlight){setHighlight(intent.highlight);setTimeout(()=>setHighlight(null),2500);clearIntent();}},[intent]);
  const overdue=deadlines.filter(d=>d.status!=='done'&&new Date(d.due_at)<new Date()).sort((a,b)=>a.due_at.localeCompare(b.due_at));
  const filtered=useMemo(()=>{
    let list=deadlines.filter(d=>!(d.status!=='done'&&new Date(d.due_at)<new Date()));
    if(status!=='all')list=list.filter(d=>d.status===status);
    if(priority!=='all')list=list.filter(d=>d.priority===priority);
    if(subjF!=='all')list=list.filter(d=>subjF==='none'?!d.subject_id:d.subject_id===subjF);
    if(q.trim())list=list.filter(d=>(d.title+' '+(d.notes||'')).toLowerCase().includes(q.toLowerCase()));
    const priW={high:0,medium:1,low:2};
    if(sort==='due')list.sort((a,b)=>a.due_at.localeCompare(b.due_at));
    else if(sort==='dueDesc')list.sort((a,b)=>b.due_at.localeCompare(a.due_at));
    else if(sort==='priority')list.sort((a,b)=>priW[a.priority]-priW[b.priority]||a.due_at.localeCompare(b.due_at));
    else if(sort==='created')list.sort((a,b)=>b.created_at.localeCompare(a.created_at));
    else list.sort((a,b)=>(a.position||0)-(b.position||0));
    return list;
  },[deadlines,status,priority,subjF,q,sort]);
  const complete=(d)=>{const prev=d.status;store.update('deadlines',d.id,{status:'done'});Sound.play('done');
    store.insert('study_activity',{type:'deadline',title:'Completed: '+d.title,minutes:0,day:dayKey(new Date()),meta:{}});
    toast('“'+d.title+'” completed.','success',{label:'Undo',fn:()=>store.update('deadlines',d.id,{status:prev})});};
  const del=(ids)=>{const rows=deadlines.filter(d=>ids.includes(d.id));store.removeRows('deadlines',ids);setSelected(new Set());
    toast(ids.length+' deadline'+(ids.length>1?'s':'')+' deleted.','info',{label:'Undo',fn:()=>store.restore([{t:'deadlines',rows}])});};
  const bulkComplete=()=>{const ids=[...selected];store.updateMany('deadlines',ids.map(id=>({id,patch:{status:'done'}})));Sound.play('done');
    const prev=deadlines.filter(d=>ids.includes(d.id)).map(d=>({id:d.id,status:d.status}));
    setSelected(new Set());toast(ids.length+' completed.','success',{label:'Undo',fn:()=>store.updateMany('deadlines',prev.map(p=>({id:p.id,patch:{status:p.status}})))});};
  const onDrop=(targetId)=>{if(!dragId||dragId===targetId){setDragId(null);setDropId(null);return;}
    const order=filtered.map(d=>d.id);const from=order.indexOf(dragId),to=order.indexOf(targetId);
    order.splice(to,0,...order.splice(from,1));store.updateMany('deadlines',order.map((id,i)=>({id,patch:{position:i}})));
    setSort('manual');setDragId(null);setDropId(null);};
  const applyView=(v)=>{setQ(v.config.q||'');setStatus(v.config.status||'all');setPriority(v.config.priority||'all');setSubjF(v.config.subject||'all');setSort(v.config.sort||'due');toast('View "'+v.name+'" applied.','info');};
  const saveView=()=>{if(!viewName.trim())return;store.insert('saved_views',{page:'deadlines',name:viewName.trim(),config:{q,status,priority,subject:subjF,sort}});setViewName('');setSavingView(false);toast('View saved.','success');};
  const toggleSel=(id)=>setSelected(s=>{const n=new Set(s);n.has(id)?n.delete(id):n.add(id);return n;});
  const Row=({d,overdueRow})=>{const info=dueInfo(d);const subj=subjects.find(s=>s.id===d.subject_id);
    return <div draggable onDragStart={e=>{setDragId(d.id);e.dataTransfer.effectAllowed='move';}} onDragEnd={()=>{setDragId(null);setDropId(null);}}
      onDragOver={e=>{e.preventDefault();setDropId(d.id);}} onDrop={e=>{e.preventDefault();onDrop(d.id);}}
      className={cls('card px-3.5 py-3 flex items-center gap-2.5 transition-all',dragId===d.id&&'dragging',dropId===d.id&&dragId!==d.id&&'drop-target',highlight===d.id&&'ring-2 ring-violet')}
      style={overdueRow?{borderColor:hexA(PALETTE.coral,0.4),background:hexA(PALETTE.coral,0.05)}:{}}>
      <span className="cursor-grab text-mut hover:text-ink hidden sm:block shrink-0" title="Drag to reorder"><Icon name="grip" size={14}/></span>
      <button onClick={()=>toggleSel(d.id)} aria-label="Select" className={cls('w-5 h-5 rounded-md border flex items-center justify-center transition-colors shrink-0',selected.has(d.id)?'bg-violet border-violet text-white':'border-line2 text-transparent hover:border-violet')}><Icon name="check" size={11}/></button>
      <button onClick={()=>d.status==='done'?store.update('deadlines',d.id,{status:'todo'}):complete(d)} aria-label={d.status==='done'?'Mark to do':'Mark done'} className={cls('w-6 h-6 rounded-full border-2 flex items-center justify-center transition-all shrink-0',d.status==='done'?'bg-mint border-mint text-white':'border-line2 text-transparent hover:border-mint hover:text-mint')}><Icon name="check" size={12}/></button>
      <div className="min-w-0 flex-1">
        <div className={cls('text-sm font-semibold truncate',d.status==='done'&&'line-through opacity-50')}>{d.title}</div>
        <div className="flex items-center gap-2 text-[10px] text-mut flex-wrap mt-0.5">
          <span className="font-semibold" style={{color:`var(--${info.tone}-t)`}}>{info.label}</span>
          {subj&&<span className="inline-flex items-center gap-1"><span className="w-1.5 h-1.5 rounded-full" style={{background:PALETTE[subj.color]}}/>{subj.name}</span>}
          {d.status==='doing'&&<Chip color="sky" className="!text-[9px] !py-0">In progress</Chip>}
        </div></div>
      <Chip color={d.priority==='high'?'coral':d.priority==='medium'?'amber':'sky'} className="hidden sm:inline-flex">{d.priority}</Chip>
      <IBtn icon="pencil" label="Edit" size={14} onClick={()=>setModal(d)}/>
      <IBtn icon="trash" label="Delete" size={14} onClick={()=>del([d.id])}/>
    </div>;};
  return <div>
    <PageHead title="Deadline Manager" sub={overdue.length?overdue.length+' overdue need attention':'Everything is on schedule'} actions={<>
      <Seg options={[{value:'list',label:'List',icon:'list'},{value:'calendar',label:'Calendar',icon:'calDays'}]} value={view} onChange={setView}/>
      <Btn variant="p" icon="plus" onClick={()=>setModal({})}>New deadline</Btn></>}/>
    <ClassWorkStrip/>
    <div className="flex flex-wrap items-center gap-2 mb-3">
      <SearchBox value={q} onChange={setQ} placeholder="Search deadlines…" className="w-full sm:w-56"/>
      <select className="inp !w-auto !py-2 !text-xs" value={status} onChange={e=>setStatus(e.target.value)} aria-label="Filter status"><option value="all">All statuses</option><option value="todo">To do</option><option value="doing">In progress</option><option value="done">Done</option></select>
      <select className="inp !w-auto !py-2 !text-xs" value={priority} onChange={e=>setPriority(e.target.value)} aria-label="Filter priority"><option value="all">All priorities</option><option value="high">High</option><option value="medium">Medium</option><option value="low">Low</option></select>
      <select className="inp !w-auto !py-2 !text-xs" value={subjF} onChange={e=>setSubjF(e.target.value)} aria-label="Filter subject"><option value="all">All subjects</option><option value="none">No subject</option>{subjects.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select>
      <select className="inp !w-auto !py-2 !text-xs" value={sort} onChange={e=>setSort(e.target.value)} aria-label="Sort"><option value="due">Due soonest</option><option value="dueDesc">Due latest</option><option value="priority">Priority</option><option value="created">Newest</option><option value="manual">Manual</option></select>
      <div className="flex-1"/>
      {savingView?<div className="flex gap-1.5 items-center"><input className="inp !w-36 !py-1.5 !text-xs" placeholder="View name" value={viewName} onChange={e=>setViewName(e.target.value)} onKeyDown={e=>e.key==='Enter'&&saveView()} autoFocus/>
        <Btn size="sm" variant="p" onClick={saveView}>Save</Btn><Btn size="sm" variant="ghost" onClick={()=>setSavingView(false)}>×</Btn></div>
      :<Btn size="sm" variant="s" icon="bookmark" onClick={()=>setSavingView(true)}>Save view</Btn>}
    </div>
    {views.length>0&&<div className="flex gap-1.5 flex-wrap mb-4">{views.map(v=><span key={v.id} className="inline-flex items-center gap-1 pl-3 pr-1.5 py-1 rounded-full bg-surface2 border border-line text-xs font-medium">
      <button className="hover:text-violet" onClick={()=>applyView(v)}>{v.name}</button>
      <button className="text-mut hover:text-coral p-0.5" aria-label="Delete view" onClick={()=>{const removed=store.removeRows('saved_views',[v.id]);toast('View deleted.','info',{label:'Undo',fn:()=>store.restore([{t:'saved_views',rows:removed}])});}}><Icon name="x" size={11}/></button></span>)}</div>}
    {selected.size>0&&<div className="card px-4 py-2.5 mb-4 flex items-center gap-2 pop-in flex-wrap" style={{borderColor:hexA(PALETTE.violet,0.4)}}>
      <span className="text-sm font-semibold">{selected.size} selected</span><div className="flex-1"/>
      <Btn size="sm" variant="s" icon="check" onClick={bulkComplete}>Complete</Btn>
      <Btn size="sm" variant="danger" icon="trash" onClick={()=>del([...selected])}>Delete</Btn>
      <Btn size="sm" variant="ghost" onClick={()=>setSelected(new Set())}>Clear</Btn></div>}
    {view==='calendar'
      ?<div className="space-y-3">
        <CalendarMonth deadlines={deadlines} picked={pickedDay} onPick={setPickedDay}/>
        {pickedDay&&<div className="card p-4 pop-in">
          <div className="flex items-center justify-between mb-3"><h3 className="font-display font-semibold text-sm">{fmtDateFull(pickedDay+'T12:00')}</h3>
            <Btn size="sm" variant="p" icon="plus" onClick={()=>setModal({preset:pickedDay})}>Add on this day</Btn></div>
          {deadlines.filter(d=>dayKey(d.due_at)===pickedDay).length===0?<p className="text-sm text-mut">Nothing on this day.</p>
          :<div className="space-y-2">{deadlines.filter(d=>dayKey(d.due_at)===pickedDay).map(d=><Row key={d.id} d={d}/>)}</div>}
        </div>}
      </div>
      :<div className="space-y-4">
        {overdue.length>0&&<div>
          <h3 className="flex items-center gap-2 font-display font-semibold text-sm mb-2" style={{color:'var(--coral-t)'}}><Icon name="warn" size={15}/>Overdue — {overdue.length}</h3>
          <div className="space-y-2">{overdue.map(d=><Row key={d.id} d={d} overdueRow/>)}</div></div>}
        {filtered.length===0&&overdue.length===0
          ?<div className="card"><Empty icon="calendar" title={q||status!=='all'?'Nothing matches these filters':'No deadlines yet'} body={q||status!=='all'?'Loosen the filters or clear the search.':'Add assignment due dates and never lose track again.'} cta={q||status!=='all'?undefined:'Add deadline'} onCta={()=>setModal({})}/></div>
          :<div className="space-y-2">{filtered.map(d=><Row key={d.id} d={d}/>)}</div>}
      </div>}
    <DeadlineModal open={!!modal} onClose={()=>setModal(null)} existing={modal&&modal.id?modal:null} presetDate={modal&&modal.preset}/>
  </div>;
}

export { CalendarMonth, DeadlineModal, DeadlinesPage };
