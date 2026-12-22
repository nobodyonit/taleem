import { LinkEditor, LinkList, cleanLinks } from '../ui/Links.jsx';
import React, { useEffect, useMemo, useState } from 'react';
import { SUBJECT_DEFS, topicsOfSubject } from '../data/library.js';
import { COLORS8, PALETTE, SUBJ_ICONS, cls, dueInfo, fmtDateFull, hexA, uuid } from '../lib/utils.js';
import { store } from '../store/store.js';
import { Icon } from '../ui/Icon.jsx';
import { BandChip, Btn, Chip, Drawer, Empty, Field, Modal, PageHead, Ring, SearchBox, useApp, useRows } from '../ui/primitives.jsx';

/* ================= SUBJECTS PAGE ================= */
function SubjectModal({open,onClose,existing}){
  const{toast}=useApp();
  const[form,setForm]=useState({name:'',color:'violet',icon:'book'});const[topics,setTopics]=useState([]);const[topicInput,setTopicInput]=useState('');const[err,setErr]=useState({});const[linkTopic,setLinkTopic]=useState(null);
  useEffect(()=>{if(open){setForm(existing?{name:existing.name,color:existing.color,icon:existing.icon}:{name:'',color:'violet',icon:'book'});setTopics(existing?(existing.topics||[]):[]);setErr({});setTopicInput('');setLinkTopic(null);}},[open,existing]);
  const save=()=>{
    const e={};if(!form.name.trim())e.name='Give the subject a name.';
    let cleanTopics=topics;
    try{cleanTopics=topics.map(t=>({...t,links:cleanLinks(t.links)}));}catch(x){e.links=x.message;}
    if(Object.keys(e).length){setErr(e);return;}
    if(existing){store.update('subjects',existing.id,{...form,name:form.name.trim(),topics:cleanTopics});toast('Subject updated.','success');}
    else{const count=store.list('subjects').length;store.insert('subjects',{...form,name:form.name.trim(),position:count,lib:null,topics:cleanTopics});toast('Subject created.','success');}
    onClose();};
  const addTopic=()=>{const n=topicInput.trim();if(!n)return;if(topics.some(t=>t.name.toLowerCase()===n.toLowerCase())){setTopicInput('');return;}
    const id='custom-'+uuid();setTopics(ts=>[...ts,{id,name:n,custom:true,links:[]}]);setLinkTopic(id);setTopicInput('');};
  return <Modal open={open} onClose={onClose} title={existing?'Edit subject':'New subject'} footer={<><Btn variant="ghost" onClick={onClose}>Cancel</Btn><Btn variant="p" icon="check" onClick={save}>{existing?'Save changes':'Create subject'}</Btn></>}>
    <div className="space-y-4">
      <Field label="Subject name" error={err.name}><input className={cls('inp',err.name&&'inp-err')} value={form.name} onChange={e=>setForm(f=>({...f,name:e.target.value}))} placeholder="e.g. Operating Systems" autoFocus/></Field>
      <Field label="Color"><div className="flex gap-2 flex-wrap">{COLORS8.map(c=><button key={c} onClick={()=>setForm(f=>({...f,color:c}))} aria-label={c} className={cls('w-8 h-8 rounded-xl transition-transform focus-ring',form.color===c?'ring-2 ring-offset-2 ring-offset-surface scale-110':'hover:scale-110')} style={{background:PALETTE[c],'--tw-ring-color':PALETTE[c]}}/>)}</div></Field>
      <Field label="Icon"><div className="flex gap-1.5 flex-wrap">{SUBJ_ICONS.map(ic=><button key={ic} onClick={()=>setForm(f=>({...f,icon:ic}))} aria-label={ic} className={cls('w-9 h-9 rounded-xl border flex items-center justify-center transition-all focus-ring',form.icon===ic?'border-violet bg-violet/15 text-violet':'border-line text-mut hover:text-ink')}>
        <Icon name={ic} size={16}/></button>)}</div></Field>
      <Field label="Custom topics" hint="Built-in library topics are added automatically for library subjects. Custom topics get study scaffolds; ask the AI Study Assistant to go deeper.">
        <div className="flex gap-2"><input className="inp" value={topicInput} onChange={e=>setTopicInput(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();addTopic();}}} placeholder="Add a topic and press Enter"/>
          <Btn variant="s" icon="plus" onClick={addTopic}>Add</Btn></div>
        {topics.length>0&&<div className="flex gap-1.5 flex-wrap mt-2">{topics.map(t=><Chip key={t.id} color={linkTopic===t.id?'violet':'cyan'}><button type="button" onClick={()=>setLinkTopic(linkTopic===t.id?null:t.id)} aria-label={'Links for '+t.name} data-testid="topic-chip" className="hover:opacity-80">{t.name}{(t.links||[]).length>0&&<span className="ml-1 opacity-70">· {(t.links||[]).length} link{(t.links||[]).length===1?'':'s'}</span>}</button><button onClick={()=>{setTopics(ts=>ts.filter(x=>x.id!==t.id));if(linkTopic===t.id)setLinkTopic(null);}} aria-label={'Remove '+t.name} className="ml-0.5 hover:opacity-70"><Icon name="x" size={10}/></button></Chip>)}</div>}
        {topics.length>0&&!linkTopic&&<p className="text-[11px] text-mut mt-2">Tip: click a topic to add links to it (documents, websites, YouTube, AI chats).</p>}
        {topics.filter(t=>t.id===linkTopic).map(t=><div key={t.id} className="mt-3 p-3 rounded-xl border border-line bg-surface2"><LinkEditor testid="subject-links" label={'Links for “'+t.name+'”'} links={t.links||[]} error={err.links} onChange={ls=>setTopics(ts=>ts.map(x=>x.id===t.id?{...x,links:ls}:x))}/></div>)}
      </Field>
    </div>
  </Modal>;
}
function SubjectsPage(){
  const{nav,toast,intent,clearIntent}=useApp();
  const subjects=useRows('subjects'),progress=useRows('learning_progress'),deadlines=useRows('deadlines'),views=useRows('saved_views').filter(v=>v.page==='subjects');
  const[modal,setModal]=useState(null);const[drawer,setDrawer]=useState(null);const[q,setQ]=useState('');const[sort,setSort]=useState('manual');
  const[selected,setSelected]=useState(new Set());const[dragId,setDragId]=useState(null);const[dropId,setDropId]=useState(null);const[viewName,setViewName]=useState('');const[savingView,setSavingView]=useState(false);
  useEffect(()=>{if(intent?.new){setModal({});clearIntent();}if(intent?.openSubject){const s=subjects.find(x=>x.id===intent.openSubject);if(s)setDrawer(s);clearIntent();}},[intent]);
  useEffect(()=>{if(drawer){const fresh=subjects.find(s=>s.id===drawer.id);if(!fresh)setDrawer(null);else if(fresh!==drawer)setDrawer(fresh);}},[subjects]);
  const filtered=useMemo(()=>{
    let list=subjects.slice();
    if(q.trim())list=list.filter(s=>s.name.toLowerCase().includes(q.toLowerCase()));
    if(sort==='name')list.sort((a,b)=>a.name.localeCompare(b.name));
    else if(sort==='created')list.sort((a,b)=>b.created_at.localeCompare(a.created_at));
    else if(sort==='mastery')list.sort((a,b)=>subjAvg(b)-subjAvg(a));
    else list.sort((a,b)=>(a.position||0)-(b.position||0));
    return list;
  },[subjects,q,sort,progress]);
  function subjAvg(s){const topics=s.lib?topicsOfSubject(s.lib):[];const ps=progress.filter(p=>topics.some(t=>t.id===p.topic_id)||p.subject_id===s.id);return ps.length?ps.reduce((a,p)=>a+p.score,0)/ps.length:0;}
  const cascadeSnapshot=(ids)=>{
    const groups=[{t:'subjects',rows:subjects.filter(s=>ids.includes(s.id))}];
    groups.push({t:'deadlines',rows:deadlines.filter(d=>ids.includes(d.subject_id))});
    groups.push({t:'learning_progress',rows:progress.filter(p=>ids.includes(p.subject_id))});
    return groups.filter(g=>g.rows.length);};
  const deleteSubjects=(ids)=>{
    const groups=cascadeSnapshot(ids);
    groups.forEach(g=>store.removeRows(g.t,g.rows.map(r=>r.id)));
    setSelected(new Set());if(drawer&&ids.includes(drawer.id))setDrawer(null);
    toast(ids.length+' subject'+(ids.length>1?'s':'')+' deleted (with linked deadlines & progress).','info',{label:'Undo',fn:()=>store.restore(groups)});};
  const onDrop=(targetId)=>{
    if(!dragId||dragId===targetId){setDragId(null);setDropId(null);return;}
    const order=filtered.map(s=>s.id);const from=order.indexOf(dragId),to=order.indexOf(targetId);
    order.splice(to,0,...order.splice(from,1));
    store.updateMany('subjects',order.map((id,i)=>({id,patch:{position:i}})));
    setSort('manual');setDragId(null);setDropId(null);toast('Order saved.','success');};
  const move=(id,dir)=>{const order=filtered.map(s=>s.id);const i=order.indexOf(id);const j=i+dir;if(j<0||j>=order.length)return;
    [order[i],order[j]]=[order[j],order[i]];store.updateMany('subjects',order.map((x,k)=>({id:x,patch:{position:k}})));setSort('manual');};
  const toggleSel=(id)=>setSelected(s=>{const n=new Set(s);n.has(id)?n.delete(id):n.add(id);return n;});
  const applyView=(v)=>{setQ(v.config.q||'');setSort(v.config.sort||'manual');toast('View "'+v.name+'" applied.','info');};
  const saveView=()=>{if(!viewName.trim())return;store.insert('saved_views',{page:'subjects',name:viewName.trim(),config:{q,sort}});setViewName('');setSavingView(false);toast('View saved.','success');};
  const addLibrary=()=>{const existing=new Set(subjects.map(s=>s.lib));let pos=subjects.length;const toAdd=[];
    Object.entries(SUBJECT_DEFS).forEach(([key,def])=>{if(!existing.has(key))toAdd.push({name:def.name,color:def.color,icon:def.icon,lib:key,position:pos++,topics:[]});});
    if(toAdd.length){store.insertMany('subjects',toAdd);toast(toAdd.length+' built-in courses added.','success');}else toast('All built-in courses are already here.','info');};
  const drawerTopics=drawer?(drawer.lib?topicsOfSubject(drawer.lib).map(t=>({id:t.id,name:t.name,lib:true})):([])).concat((drawer.topics||[]).map(t=>({...t,lib:false}))):[];
  return <div>
    <PageHead title="My Subjects" sub="Drag to reorder · click a card for details" actions={<>
      <Btn variant="s" icon="library" onClick={addLibrary}>Add built-in courses</Btn>
      <Btn variant="p" icon="plus" onClick={()=>setModal({})}>New subject</Btn></>}/>
    <div className="flex flex-wrap items-center gap-2 mb-4">
      <SearchBox value={q} onChange={setQ} placeholder="Search subjects…" className="w-full sm:w-64"/>
      <select className="inp !w-auto" value={sort} onChange={e=>setSort(e.target.value)} aria-label="Sort subjects">
        <option value="manual">Manual order</option><option value="name">Name A–Z</option><option value="mastery">Mastery</option><option value="created">Newest</option></select>
      <div className="flex-1"/>
      {savingView?<div className="flex gap-1.5 items-center"><input className="inp !w-40 !py-1.5 !text-xs" placeholder="View name" value={viewName} onChange={e=>setViewName(e.target.value)} onKeyDown={e=>e.key==='Enter'&&saveView()} autoFocus/>
        <Btn size="sm" variant="p" onClick={saveView}>Save</Btn><Btn size="sm" variant="ghost" onClick={()=>setSavingView(false)}>Cancel</Btn></div>
      :<Btn size="sm" variant="s" icon="bookmark" onClick={()=>setSavingView(true)}>Save view</Btn>}
    </div>
    {views.length>0&&<div className="flex gap-1.5 flex-wrap mb-4">{views.map(v=><span key={v.id} className="inline-flex items-center gap-1 pl-3 pr-1.5 py-1 rounded-full bg-surface2 border border-line text-xs font-medium">
      <button className="hover:text-violet" onClick={()=>applyView(v)}>{v.name}</button>
      <button className="text-mut hover:text-coral p-0.5" aria-label={'Delete view '+v.name} onClick={()=>{const removed=store.removeRows('saved_views',[v.id]);toast('View deleted.','info',{label:'Undo',fn:()=>store.restore([{t:'saved_views',rows:removed}])});}}><Icon name="x" size={11}/></button></span>)}</div>}
    {selected.size>0&&<div className="card px-4 py-2.5 mb-4 flex items-center gap-3 pop-in" style={{borderColor:hexA(PALETTE.violet,0.4)}}>
      <span className="text-sm font-semibold">{selected.size} selected</span><div className="flex-1"/>
      <Btn size="sm" variant="danger" icon="trash" onClick={()=>deleteSubjects([...selected])}>Delete</Btn>
      <Btn size="sm" variant="ghost" onClick={()=>setSelected(new Set())}>Clear</Btn></div>}
    {filtered.length===0
      ?<div className="card"><Empty icon="book" title={q?'No subjects match':'Build your course list'} body={q?'Try a different search.':'Add your university subjects, or load the four built-in courses with the full 17-topic offline library.'} cta={q?undefined:'Add subject'} onCta={()=>setModal({})}/></div>
      :<div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-3">
        {filtered.map(s=>{const avg=Math.round(subjAvg(s));const topics=s.lib?topicsOfSubject(s.lib):[];const dlCount=deadlines.filter(d=>d.subject_id===s.id&&d.status!=='done').length;
          const studied=progress.filter(p=>topics.some(t=>t.id===p.topic_id)||p.subject_id===s.id).length;
          return <div key={s.id} draggable onDragStart={e=>{setDragId(s.id);e.dataTransfer.effectAllowed='move';}} onDragEnd={()=>{setDragId(null);setDropId(null);}}
            onDragOver={e=>{e.preventDefault();setDropId(s.id);}} onDrop={e=>{e.preventDefault();onDrop(s.id);}}
            className={cls('card card-h overflow-hidden cursor-pointer',dragId===s.id&&'dragging',dropId===s.id&&dragId!==s.id&&'drop-target')} onClick={()=>setDrawer(s)}>
            <div className="h-1.5" style={{background:`linear-gradient(90deg,${PALETTE[s.color]},${hexA(PALETTE[s.color],0.4)})`}}/>
            <div className="p-4">
              <div className="flex items-start gap-3">
                <span className="cursor-grab text-mut hover:text-ink mt-1 hidden sm:block" title="Drag to reorder"><Icon name="grip" size={14}/></span>
                <button onClick={e=>{e.stopPropagation();toggleSel(s.id);}} aria-label="Select subject" className={cls('w-5 h-5 rounded-md border flex items-center justify-center mt-1 transition-colors shrink-0',selected.has(s.id)?'bg-violet border-violet text-white':'border-line2 text-transparent hover:border-violet')}><Icon name="check" size={11}/></button>
                <span className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0" style={{background:hexA(PALETTE[s.color],0.16),color:PALETTE[s.color]}}><Icon name={s.icon} size={19}/></span>
                <div className="min-w-0 flex-1"><div className="font-display font-semibold truncate">{s.name}</div>
                  <div className="text-[11px] text-mut">{topics.length+(s.topics||[]).length} topics · {dlCount} open deadline{dlCount===1?'':'s'}{s.lib&&' · library'}</div></div>
                <div className="flex flex-col gap-0.5">
                  <button className="text-mut hover:text-ink p-1" aria-label="Move up" onClick={e=>{e.stopPropagation();move(s.id,-1);}}><Icon name="arrowUp" size={12}/></button>
                  <button className="text-mut hover:text-ink p-1" aria-label="Move down" onClick={e=>{e.stopPropagation();move(s.id,1);}}><Icon name="arrowDown" size={12}/></button></div>
              </div>
              <div className="flex items-center gap-2 mt-3">
                <div className="flex-1 h-1.5 rounded-full bg-surface2 overflow-hidden"><div className="h-full rounded-full transition-all duration-500" style={{width:avg+'%',background:PALETTE[s.color]}}/></div>
                <span className="text-xs font-bold font-mono" style={{color:PALETTE[s.color]}}>{avg}%</span>
                <span className="text-[10px] text-mut">{studied} studied</span></div>
            </div></div>;})}
        <button onClick={()=>setModal({})} className="rounded-[1.1rem] border-2 border-dashed border-line2 min-h-[120px] flex flex-col items-center justify-center gap-2 text-mut hover:text-violet hover:border-violet transition-colors focus-ring">
          <Icon name="plus" size={22}/><span className="text-sm font-semibold">New subject</span></button>
      </div>}
    <SubjectModal open={!!modal} onClose={()=>setModal(null)} existing={modal&&modal.id?modal:null}/>
    <Drawer open={!!drawer} onClose={()=>setDrawer(null)} title={drawer?drawer.name:''}>
      {drawer&&<div className="space-y-5">
        <div className="flex items-center gap-3">
          <span className="w-12 h-12 rounded-2xl flex items-center justify-center" style={{background:hexA(PALETTE[drawer.color],0.18),color:PALETTE[drawer.color]}}><Icon name={drawer.icon} size={22}/></span>
          <div className="flex-1"><div className="font-display font-bold text-lg">{drawer.name}</div><div className="text-xs text-mut">Created {fmtDateFull(drawer.created_at)}</div></div>
          <Ring value={subjAvg(drawer)} size={56} stroke={5} color={PALETTE[drawer.color]}/></div>
        <div className="flex gap-2"><Btn variant="s" icon="pencil" className="flex-1" onClick={()=>{setModal(drawer);}}>Edit</Btn>
          <Btn variant="danger" icon="trash" className="flex-1" onClick={()=>deleteSubjects([drawer.id])}>Delete</Btn></div>
        <div><h4 className="text-xs font-bold uppercase tracking-wider text-mut mb-2">Topics & mastery</h4>
          {drawerTopics.length===0?<p className="text-sm text-mut">No topics yet — edit the subject to add custom topics.</p>
          :<div className="space-y-1.5">{drawerTopics.map(t=>{const p=progress.find(x=>x.topic_id===t.id);
            return <div key={t.id} className="flex items-center gap-2 px-3 py-2.5 rounded-xl bg-surface2 border border-line">
              <Icon name={t.lib?'cap':'bookmark'} size={13} className="text-mut shrink-0"/><span className="text-sm flex-1 truncate">{t.name}</span>
              {t.lib?(p?<BandChip band={p.band}/>:<Chip color="sky">Not studied</Chip>):<Chip color="cyan">Custom</Chip>}
              {t.lib&&<Btn size="sm" variant="s" onClick={()=>{setDrawer(null);nav('/app/learn',{topicId:t.id});}}>Study</Btn>}
              {!t.lib&&<Btn size="sm" variant="s" onClick={()=>{setDrawer(null);nav('/app/learn',{customTopicId:t.id});}}>Open</Btn>}
            </div>;})}</div>}</div>
        <div><h4 className="text-xs font-bold uppercase tracking-wider text-mut mb-2">Linked deadlines</h4>
          {deadlines.filter(d=>d.subject_id===drawer.id).length===0?<p className="text-sm text-mut">No deadlines linked to this subject.</p>
          :<div className="space-y-1.5">{deadlines.filter(d=>d.subject_id===drawer.id).slice(0,6).map(d=>{const info=dueInfo(d);
            return <button key={d.id} className="w-full flex items-center gap-2 px-3 py-2 rounded-xl bg-surface2 border border-line text-left hover:border-line2" onClick={()=>{setDrawer(null);nav('/app/deadlines',{highlight:d.id});}}>
              <Icon name="calendar" size={13} className="text-mut"/><span className="text-xs flex-1 truncate">{d.title}</span><span className="text-[10px] font-semibold" style={{color:`var(--${info.tone}-t)`}}>{info.label}</span></button>;})}</div>}</div>
      </div>}
    </Drawer>
  </div>;
}

export { SubjectModal, SubjectsPage };
