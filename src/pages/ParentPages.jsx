import { ChildFeesCard } from '../classroom/fees.jsx';
import { ChangePasswordForm } from '../ui/ChangePassword.jsx';
import React, { useEffect, useState } from 'react';
import { ListSkel, LoadError, STATUS, getTarget, pctColor, useAsync } from '../classroom/ui.jsx';
import { PALETTE, cls, fmtDateFull, fmtRel } from '../lib/utils.js';
import { Parent, RELATIONS, pctOf } from '../parent/api.js';
import { store } from '../store/store.js';
import { Icon } from '../ui/Icon.jsx';
import { Btn, Chip, Empty, Field, PageHead, Ring, Seg, Toggle, useApp } from '../ui/primitives.jsx';
import { SettingsSection } from './Settings.jsx';

/* ================= PARENT SIDE: follow a child's attendance and progress (read only) ================= */
const queryId=(route)=>{const m=/[?&]id=([0-9a-f-]{36})/i.exec(route.full||'');return m?m[1]:null;};
const SUBJ_COLOR={violet:PALETTE.violet,cyan:PALETTE.cyan,mint:PALETTE.mint,amber:PALETTE.amber,coral:PALETTE.coral,magenta:PALETTE.magenta};
const colorOf=(c)=>SUBJ_COLOR[c]||PALETTE.violet;
const topicPct=(done,total)=>total?Math.round(done/total*100):0;

// One summary line per child from the overview: whole-day attendance % and share of topics finished.
function summarize(ov){
  const days={present:0,absent:0,leave:0,total:0};let done=0,total=0;
  (ov.classes||[]).forEach(c=>{if(c.day){days.present+=c.day.present;days.absent+=c.day.absent;days.leave+=c.day.leave;days.total+=c.day.total;}
    (c.subjects||[]).forEach(s=>{done+=s.topics_done;total+=s.topics_total;});});
  return{att:pctOf(days),days,done,total,pct:topicPct(done,total)};
}

/* ---------- add a child ---------- */
function AddChildCard({onAdded,first}){
  const{toast}=useApp();
  const[code,setCode]=useState('');const[rel,setRel]=useState(RELATIONS[0]);const[busy,setBusy]=useState(false);const[err,setErr]=useState('');
  const submit=async(e)=>{e.preventDefault();const v=code.trim();
    if(v.length<8){setErr('The family code has 8 letters and numbers.');return;}
    setBusy(true);setErr('');
    try{const r=await Parent.link(v,rel);setCode('');toast('You now follow '+r.name+'.','success');onAdded&&onAdded(r);}
    catch(ex){setErr(ex.detail||ex.message);}
    setBusy(false);};
  return <form onSubmit={submit} className="card p-5 space-y-3" data-testid="add-child">
    <div className="flex items-center gap-2"><span className="w-8 h-8 rounded-xl bg-violet/12 text-violet flex items-center justify-center"><Icon name="userPlus" size={16}/></span>
      <h3 className="font-display font-semibold">{first?'Follow your child':'Follow another child'}</h3></div>
    <p className="text-xs text-mut">Ask your child to open <b>Settings → Family code</b> in Taleem Nest and read you the 8-character code. It only lets you <b>see</b> their attendance and progress.</p>
    <div className="grid sm:grid-cols-[1fr_auto] gap-3">
      <Field label="Family code" error={err}><input className={cls('inp font-mono tracking-[0.25em] uppercase',err&&'inp-err')} value={code} maxLength={10} autoComplete="off" spellCheck={false}
        onChange={e=>{setCode(e.target.value);setErr('');}} placeholder="e.g. K7P2QXMA" aria-label="Family code"/></Field>
      <Field label="You are their"><select className="inp" value={rel} onChange={e=>setRel(e.target.value)} aria-label="Relation">{RELATIONS.map(r=><option key={r}>{r}</option>)}</select></Field></div>
    <Btn variant="p" icon="check" type="submit" loading={busy}>Follow this child</Btn>
  </form>;
}

/* ---------- dashboard ---------- */
function ChildCard({child}){
  const{nav}=useApp();
  const q=useAsync(()=>Parent.overview(child.id),[child.id]);
  const s=q.data?summarize(q.data):null;const target=getTarget();
  return <div className="card p-5" data-testid="child-card">
    <div className="flex items-start gap-3 mb-4">
      <span className="w-11 h-11 rounded-full flex items-center justify-center font-display font-bold text-white shrink-0" style={{background:'linear-gradient(135deg,#0D8576,#C98A1E)'}}>{(child.name||'?').slice(0,1).toUpperCase()}</span>
      <div className="min-w-0 flex-1"><div className="font-display font-semibold truncate">{child.name}</div>
        <div className="text-xs text-mut truncate">{child.school||'No school'} · {child.classes} {child.classes===1?'class':'classes'}</div>
        {child.relation&&<div className="text-[11px] text-mut">You: {child.relation}</div>}</div></div>
    {q.loading?<div className="h-[72px]"/>:q.error?<p className="text-xs text-mut">{q.error}</p>:
      <div className="flex items-center gap-5 mb-4">
        <div className="text-center"><Ring value={s.att==null?0:s.att} size={64} color={s.att==null?'var(--line)':pctColor(s.att,target)} label="present"/><div className="text-[10px] text-mut mt-1">{s.att==null?'No attendance yet':'Attendance'}</div></div>
        <div className="text-center"><Ring value={s.pct} size={64} color={PALETTE.cyan} label="topics"/><div className="text-[10px] text-mut mt-1">{s.done} of {s.total} done</div></div>
        <div className="text-xs text-mut space-y-0.5">{s.days.total>0&&<><div>Present {s.days.present}</div><div>Absent {s.days.absent}</div>{s.days.leave>0&&<div>Leave {s.days.leave}</div>}</>}</div></div>}
    <Btn variant="p" icon="arrowR" onClick={()=>nav('/app/child?id='+child.id)} data-testid="open-child">See details</Btn>
  </div>;
}
function ParentDashboard(){
  const q=useAsync(()=>Parent.children(),[]);
  return <div>
    <PageHead title="My children" sub="Attendance and progress, updated as teachers record it. You can look but not change anything."/>
    {q.loading?<ListSkel n={2}/>:q.error?<LoadError error={q.error} onRetry={q.reload}/>:<>
      {q.data.length===0&&<div className="card p-6 mb-4 text-center" data-testid="no-children"><Empty small icon="user" title="You are not following a child yet" body="Enter the family code from your child's Settings page below."/></div>}
      <div className="grid md:grid-cols-2 gap-4 mb-4">{q.data.map(c=><ChildCard key={c.id} child={c}/>)}</div>
      <AddChildCard first={q.data.length===0} onAdded={()=>q.reload(true)}/></>}
    <p className="text-[11px] text-mut mt-4 flex items-start gap-1.5"><Icon name="shield" size={12} className="mt-0.5 shrink-0"/>You only see the children whose families gave you their code. Your child can remove you at any time. You never see lesson notes, AI chats or other students.</p>
  </div>;
}

/* ---------- one child ---------- */
function AttBar({a,target}){
  if(!a||!a.total)return <span className="text-[11px] text-mut">No attendance yet</span>;
  const p=pctOf(a);
  return <span className="text-[11px] inline-flex items-center gap-2"><b style={{color:pctColor(p,target)}}>{p==null?'—':p+'%'}</b><span className="text-mut">P {a.present} · A {a.absent}{a.leave?' · L '+a.leave:''}</span></span>;
}
function SubjectRow({s,target}){
  const[open,setOpen]=useState(false);const pct=topicPct(s.topics_done,s.topics_total);const col=colorOf(s.color);
  return <div className="rounded-xl border border-line" data-testid="child-subject">
    <button type="button" className="w-full text-left p-3 flex items-center gap-3 focus-ring rounded-xl" onClick={()=>setOpen(o=>!o)} aria-expanded={open}>
      <span className="w-2.5 h-10 rounded-full shrink-0" style={{background:col}}/>
      <div className="min-w-0 flex-1"><div className="flex items-center gap-2 flex-wrap"><span className="font-semibold text-sm">{s.name}</span>{s.teacher_name&&<span className="text-[11px] text-mut">· {s.teacher_name}</span>}</div>
        <div className="h-1.5 rounded-full bg-surface2 mt-1.5 overflow-hidden"><div className="h-full rounded-full" style={{width:pct+'%',background:col}}/></div>
        <div className="flex items-center gap-3 mt-1 flex-wrap"><span className="text-[11px] text-mut">{s.topics_done} of {s.topics_total} topics</span><AttBar a={s.att} target={target}/></div></div>
      <Icon name="chevD" size={15} className={cls('text-mut transition-transform',open&&'rotate-180')}/></button>
    {open&&<div className="px-4 pb-3 pt-0 space-y-1.5">{s.topics.length===0?<p className="text-xs text-mut">No topics yet.</p>:s.topics.map((t,i)=>
      <div key={i} className="flex items-center gap-2 text-sm"><Icon name={t.done?'checkCircle':'dot'} size={14} style={{color:t.done?'var(--mint-t)':'var(--muted)'}}/><span className={t.done?'':'text-mut'}>{t.title}</span></div>)}</div>}
  </div>;
}
function ChildClass({c,target}){
  const dayPct=pctOf(c.day);
  return <div className="card p-5 mb-4" data-testid="child-class">
    <div className="flex flex-wrap items-center gap-2 mb-3"><h3 className="font-display font-semibold">{c.name}{c.section?' · '+c.section:''}</h3>
      {c.academic_year&&<Chip color="cyan">{c.academic_year}</Chip>}{c.roll_number&&<Chip color="violet">Roll {c.roll_number}</Chip>}
      <span className="text-xs text-mut ml-auto">Class teacher: {c.teacher_name||'—'}</span></div>
    <div className="grid sm:grid-cols-3 gap-3 mb-4">
      <div className="rounded-xl bg-surface2 p-3"><div className="text-[11px] text-mut">Whole-day attendance</div>
        <div className="font-display font-bold text-xl" style={{color:pctColor(dayPct,target)}} data-testid="day-pct">{dayPct==null?'—':dayPct+'%'}</div></div>
      <div className="rounded-xl bg-surface2 p-3"><div className="text-[11px] text-mut">Days present / absent</div>
        <div className="font-display font-bold text-xl">{c.day.present} <span className="text-mut text-base">/</span> {c.day.absent}{c.day.leave>0&&<span className="text-xs text-mut font-normal"> · {c.day.leave} leave</span>}</div></div>
      <div className="rounded-xl bg-surface2 p-3"><div className="text-[11px] text-mut">Attendance target</div><div className="font-display font-bold text-xl">{target}%</div></div></div>
    <h4 className="text-xs font-bold uppercase tracking-wider text-mut mb-2">Subjects</h4>
    {c.subjects.length===0?<p className="text-xs text-mut mb-3">No subjects yet.</p>:<div className="space-y-2 mb-4">{c.subjects.map(s=><SubjectRow key={s.id} s={s} target={target}/>)}</div>}
    <h4 className="text-xs font-bold uppercase tracking-wider text-mut mb-2">Latest attendance</h4>
    {c.recent.length===0?<p className="text-xs text-mut">Nothing marked yet.</p>:
      <div className="flex flex-wrap gap-2">{c.recent.map((r,i)=>{const st=STATUS[r.status]||STATUS.present;
        return <span key={i} className="inline-flex items-center gap-1.5 text-[11px] rounded-lg border border-line px-2 py-1" title={st.label}>
          <Chip color={st.color}>{st.short}</Chip><span>{fmtDateFull(r.date)}</span><span className="text-mut">{r.subject||'Whole day'}</span></span>;})}</div>}
  </div>;
}
function ParentChild(){
  const{route,nav,toast}=useApp();const id=queryId(route);const target=getTarget();
  const q=useAsync(()=>id?Parent.overview(id):Promise.reject({detail:'No child selected.'}),[id]);
  const stop=async()=>{if(!window.confirm('Stop following '+q.data.name+'? You can follow again later with their family code.'))return;
    try{await Parent.unlink(id);toast('You no longer follow '+q.data.name+'.','success');nav('/app/dashboard');}catch(e){toast(e.detail||e.message,'error');}};
  if(q.loading)return <ListSkel n={3}/>;
  if(q.error)return <div><Btn variant="ghost" icon="arrowR" className="mb-3" onClick={()=>nav('/app/dashboard')}>Back</Btn><LoadError error={q.error} onRetry={q.reload}/></div>;
  const ov=q.data;const s=summarize(ov);
  return <div>
    <PageHead title={ov.name} sub={ov.school?ov.school:'Not in a school'} actions={<><Btn variant="s" icon="refresh" onClick={()=>q.reload(true)}>Refresh</Btn><Btn variant="ghost" icon="x" onClick={stop}>Stop following</Btn></>}/>
    <ChildFeesCard childId={id}/>
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-5">
      {[['Attendance',s.att==null?'—':s.att+'%',pctColor(s.att,target)],['Days present',String(s.days.present),'var(--mint-t)'],['Days absent',String(s.days.absent),s.days.absent?'var(--coral-t)':'var(--text)'],['Topics done',s.done+' / '+s.total,'var(--text)']].map(([l,v,c])=>
        <div key={l} className="card p-4"><div className="text-[11px] text-mut">{l}</div><div className="font-display font-bold text-xl" style={{color:c}}>{v}</div></div>)}</div>
    {(ov.news||[]).length>0&&<div className="space-y-2 mb-5" data-testid="child-news">{ov.news.slice(0,3).map(n=><div key={n.id} className="card p-4"><div className="flex items-center gap-2 mb-1"><Icon name="bell" size={14} className="text-cyan"/><span className="font-semibold text-sm flex-1">{n.title}</span><span className="text-[11px] text-mut">{fmtRel(n.created_at)}</span></div>
      {n.body&&<p className="text-sm text-mut whitespace-pre-line">{n.body}</p>}</div>)}</div>}
    {ov.classes.length===0?<div className="card p-6"><Empty small icon="library" title="Not in a class yet" body={ov.name+' has not joined a class. Attendance and topics will show here once they do.'}/></div>:ov.classes.map(c=><ChildClass key={c.id} c={c} target={target}/>)}
    <p className="text-[11px] text-mut mt-2">Attendance counts leave as excused. Teachers record attendance, so a day may show a little later.</p>
  </div>;
}

/* ---------- profile & settings ---------- */
function ParentProfile(){
  const{profile,toast,session}=useApp();const[name,setName]=useState(null);const[busy,setBusy]=useState(false);
  useEffect(()=>{if(profile&&name===null)setName(profile.name||'');},[profile]);
  if(name===null)return <ListSkel n={1}/>;
  const save=async()=>{if(!name.trim()){toast('Name cannot be empty.','error');return;}setBusy(true);
    try{store.update('profiles',profile.id,{name:name.trim()});
      const{error}=await store.sb.from('accounts').update({display_name:name.trim().slice(0,80)}).eq('id',store.uid);if(error)throw error;
      toast('Profile saved.','success');}catch(e){toast('Could not save: '+(e.message||'error'),'error');}setBusy(false);};
  return <div className="max-w-xl"><PageHead title="Profile" sub={session&&session.email}/>
    <div className="card p-5 space-y-4"><Chip color="violet"><Icon name="user" size={11}/>Parent account</Chip>
      <Field label="Your name"><input className="inp" value={name} maxLength={80} onChange={e=>setName(e.target.value)} aria-label="Your name"/></Field>
      <Btn variant="p" icon="check" loading={busy} onClick={save}>Save profile</Btn></div></div>;
}
function ParentSettings(){
  const{settings,updateSettings,signOut,session}=useApp();
  return <div className="max-w-3xl"><PageHead title="Settings" sub="Parent account"/>
    <SettingsSection icon="sun" title="Appearance">
      <Seg options={[{value:'dark',label:'Dark',icon:'moon'},{value:'light',label:'Light',icon:'sun'},{value:'system',label:'System',icon:'monitor'}]} value={settings.theme} onChange={v=>updateSettings({theme:v})}/>
      <div className="flex items-center justify-between mt-4"><div className="text-sm font-semibold">Sound</div><Toggle checked={settings.sound} onChange={v=>updateSettings({sound:v})} label="Sound"/></div></SettingsSection>
    <SettingsSection icon="key" title="Change password" sub="Choose a new password for your account."><ChangePasswordForm/></SettingsSection>
    <SettingsSection icon="shield" title="Account" sub={session&&session.email}><Btn variant="ghost" icon="logout" onClick={signOut}>Sign out</Btn></SettingsSection></div>;
}
export { ParentChild, ParentDashboard, ParentProfile, ParentSettings };
