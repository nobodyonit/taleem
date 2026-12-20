import { TimetableTab } from '../classroom/schedule.jsx';
import React, { useEffect, useMemo, useState } from 'react';
import { Classroom } from '../classroom/api.js';
import { CodeBadge, ListSkel, LoadError, colorOf, pctColor, useAsync } from '../classroom/ui.jsx';
import { PALETTE, cls, fmtDateFull, fmtRel, hexA } from '../lib/utils.js';
import { KINDS, School, kindLabel, parsePeopleList } from '../school/api.js';
import { AddStudentsBar, PeoplePicker, StaffPanel, StatusChip } from '../school/ui.jsx';
import { store } from '../store/store.js';
import { Icon } from '../ui/Icon.jsx';
import { Btn, Chip, Empty, Field, IBtn, Modal, PageHead, Seg, Toggle, useApp } from '../ui/primitives.jsx';
import { SettingsSection } from './Settings.jsx';

/* ================= SCHOOL ADMIN (the "School" account) =================
   The school sees people, classes and summaries (counts and attendance percentages).
   It never sees lesson content or a student's topic-by-topic progress. */
const queryId=(route)=>{const m=/[?&]id=([0-9a-f-]{36})/i.exec(route.full||'');return m?m[1]:null;};
function useSchool(){const{orgs}=useApp();return (orgs||[]).find(o=>o.my_role==='admin')||null;}

function SetupSchool(){
  const{reloadOrgs,toast,profile}=useApp();const[f,setF]=useState({name:(profile&&profile.university)||'',kind:'school',city:''});const[err,setErr]=useState('');const[busy,setBusy]=useState(false);
  const save=async(e)=>{e.preventDefault();if(f.name.trim().length<2){setErr('Your school’s name, please.');return;}setBusy(true);setErr('');
    try{await School.create(f);await reloadOrgs();toast('Your school is ready. Share its codes with teachers and students.','success');}catch(ex){setErr(ex.detail||ex.message);}setBusy(false);};
  return <div className="max-w-xl mx-auto"><PageHead title="Set up your school" sub="One step left: name your school. You’ll get a teacher code and a student code."/>
    <form onSubmit={save} className="card p-6 space-y-4">
      <Field label="School name" error={err}><input className={cls('inp',err&&'inp-err')} value={f.name} onChange={e=>setF(x=>({...x,name:e.target.value}))} aria-label="School name" autoFocus/></Field>
      <div className="grid grid-cols-2 gap-3"><Field label="Type"><select className="inp" value={f.kind} onChange={e=>setF(x=>({...x,kind:e.target.value}))} aria-label="School type">{KINDS.map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></Field>
        <Field label="City"><input className="inp" value={f.city} onChange={e=>setF(x=>({...x,city:e.target.value}))} aria-label="City"/></Field></div>
      <Btn variant="p" icon="check" type="submit" loading={busy}>Create my school</Btn></form></div>;
}
function NeedSchool({children}){const org=useSchool();return org?children(org):<SetupSchool/>;}

function CodesCard({org,compact}){
  return <div className={cls('card p-5',compact?'':'mb-6')} data-testid="school-codes">
    <div className="flex items-center gap-2 mb-3"><Icon name="key" size={16} className="text-cyan"/><h3 className="font-display font-semibold">Join codes</h3></div>
    <div className="grid sm:grid-cols-2 gap-4">
      {[['teacher','Teacher code','teachers',org.teacher_code,org.teacher_code_on,org.approve_teachers],['student','Student code','students',org.student_code,org.student_code_on,org.approve_students]].map(([k,label,who,code,on,appr])=>
        <div key={k} className="rounded-xl bg-surface2 border border-line p-4">
          <div className="text-xs text-mut mb-2">{label} — share with your {who}</div>
          {on?<CodeBadge code={code} what={label} share={'your '+who} testid={'code-'+k}/>:<Chip color="coral">Switched off</Chip>}
          <p className="text-[11px] text-mut mt-2">{appr?'New '+who+' wait for your approval.':'New '+who+' get in straight away.'}</p></div>)}
    </div></div>;
}

/* ---------- dashboard ---------- */
function SchoolDashboard(){return <NeedSchool>{org=><SchoolDashboardInner org={org}/>}</NeedSchool>;}
function SchoolDashboardInner({org}){
  const{nav,toast}=useApp();
  const{data,loading,error,reload}=useAsync(async()=>{const[ov,people]=await Promise.all([School.overview(org.id),School.people(org.id)]);return{ov,pending:people.filter(p=>p.status==='pending')};},[org.id]);
  const decide=async(p,ok)=>{try{if(ok)await School.setMember(org.id,p.user_id,{status:'active'});else await School.removeMember(org.id,p.user_id);toast(ok?p.name+' approved.':p.name+'’s request was declined.',ok?'success':'info');reload(true);}catch(e){toast(e.detail||e.message,'error');}};
  return <div>
    <PageHead title={org.name} sub={kindLabel(org.kind)+(org.city?' · '+org.city:'')} actions={<Btn variant="p" icon="plus" onClick={()=>nav('/app/classes',{new:true})}>New class</Btn>}/>
    {loading&&!data?<ListSkel n={4}/>:error?<LoadError error={error} onRetry={reload}/>:<>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-6">
        {[{l:'Teachers',v:data.ov.teachers,i:'library',c:'violet'},{l:'Students',v:data.ov.students,i:'cap',c:'cyan'},{l:'Classes',v:data.ov.classes.length,i:'book',c:'mint'},{l:'Waiting',v:data.ov.pending,i:'clock',c:'amber'}].map(x=>
          <div key={x.l} className="card p-4"><div className="flex items-center gap-2 text-xs text-mut mb-2"><span className="w-7 h-7 rounded-lg flex items-center justify-center" style={{background:hexA(PALETTE[x.c],0.15),color:PALETTE[x.c]}}><Icon name={x.i} size={14}/></span>{x.l}</div>
            <div className="font-display font-bold text-2xl" data-testid={'stat-'+x.l.toLowerCase()}>{x.v}</div></div>)}</div>
      <div className="grid lg:grid-cols-2 gap-5 mb-6">
        <CodesCard org={org} compact/>
        <div className="card p-5">
          <div className="flex items-center gap-2 mb-3"><Icon name="checkCircle" size={16} className="text-mint"/><h3 className="font-display font-semibold">Today’s attendance</h3></div>
          {(data.ov.today.present+data.ov.today.absent+data.ov.today.leave)===0?<p className="text-sm text-mut">No class has taken today’s attendance yet.</p>
            :<div className="flex gap-2 flex-wrap" data-testid="today"><Chip color="mint">{data.ov.today.present} present</Chip><Chip color="coral">{data.ov.today.absent} absent</Chip><Chip color="amber">{data.ov.today.leave} on leave</Chip></div>}
          <p className="text-[11px] text-mut mt-3">Whole-day attendance taken by class teachers.</p></div></div>
      {data.pending.length>0&&<div className="card p-5 mb-6" data-testid="pending-list">
        <div className="flex items-center gap-2 mb-3"><Icon name="clock" size={16} style={{color:'var(--amber-t)'}}/><h3 className="font-display font-semibold flex-1">Waiting for your approval</h3><Btn size="sm" variant="ghost" onClick={()=>nav('/app/people',{tab:'pending'})}>See all</Btn></div>
        <div className="divide-y divide-line">{data.pending.slice(0,6).map(p=><div key={p.user_id} className="flex items-center gap-3 py-2.5 flex-wrap">
          <Chip color={p.role==='teacher'?'violet':'cyan'}>{p.role}</Chip><span className="font-medium">{p.name}</span><span className="text-xs text-mut">{p.email}</span><span className="flex-1"/>
          <Btn size="sm" variant="p" icon="check" onClick={()=>decide(p,true)}>Approve</Btn><Btn size="sm" variant="ghost" onClick={()=>decide(p,false)}>Decline</Btn></div>)}</div></div>}
      <ClassSummaryTable classes={data.ov.classes}/>
    </>}
  </div>;
}
function ClassSummaryTable({classes}){
  const{nav}=useApp();
  if(!classes.length)return <div className="card"><Empty icon="library" title="No classes yet" body="Create classes and choose their class teachers, or let your teachers create them." cta="Create a class" onCta={()=>nav('/app/classes',{new:true})}/></div>;
  return <div className="card overflow-x-auto"><table className="w-full text-sm min-w-[720px]">
    <thead><tr className="text-left text-[11px] uppercase tracking-wider text-mut border-b border-line"><th className="px-4 py-3">Class</th><th className="px-4 py-3">Class teacher</th><th className="px-4 py-3">Students</th><th className="px-4 py-3">Teachers</th><th className="px-4 py-3">Subjects</th><th className="px-4 py-3">Attendance</th><th className="px-4 py-3">Below 75%</th><th className="px-4 py-3">Last taken</th></tr></thead>
    <tbody>{classes.map(c=><tr key={c.id} className="border-b border-line last:border-0 hover:bg-surface2 cursor-pointer" onClick={()=>nav('/app/class?id='+c.id)} data-testid="summary-row">
      <td className="px-4 py-2.5 font-medium">{c.name}{c.section?' · '+c.section:''}</td><td className="px-4 py-2.5">{c.teacher_name||<span style={{color:'var(--amber-t)'}}>Not set</span>}</td>
      <td className="px-4 py-2.5">{c.students}</td><td className="px-4 py-2.5">{c.teachers}</td><td className="px-4 py-2.5">{c.subjects}</td>
      <td className="px-4 py-2.5 font-semibold" style={{color:pctColor(c.attendance==null?null:Number(c.attendance),75)}}>{c.attendance==null?'—':Number(c.attendance)+'%'}</td>
      <td className="px-4 py-2.5">{c.below75?<Chip color="amber">{c.below75}</Chip>:'0'}</td><td className="px-4 py-2.5 text-xs text-mut">{c.last_day?fmtDateFull(c.last_day):'—'}</td></tr>)}</tbody></table>
    <p className="text-[11px] text-mut px-4 py-2 border-t border-line">Summaries only. Each subject’s topic progress is visible to that subject’s teacher, not to the school.</p></div>;
}

/* ---------- people ---------- */
function SchoolPeople(){return <NeedSchool>{org=><SchoolPeopleInner org={org}/>}</NeedSchool>;}
function SchoolPeopleInner({org}){
  const{toast,intent,clearIntent}=useApp();
  const[tab,setTab]=useState('teachers');
  useEffect(()=>{if(intent&&intent.tab){setTab(intent.tab);clearIntent();}},[intent]);
  const{data,loading,error,reload}=useAsync(async()=>{const[people,invites]=await Promise.all([School.people(org.id),School.invites(org.id)]);return{people,invites};},[org.id]);
  const[q,setQ]=useState('');const[confirm,setConfirm]=useState(null);
  if(loading&&!data)return <ListSkel/>;if(error)return <LoadError error={error} onRetry={reload}/>;
  const{people,invites}=data;const pending=people.filter(p=>p.status==='pending');
  const list=people.filter(p=>tab==='pending'?p.status==='pending':(p.role===(tab==='teachers'?'teacher':'student')&&p.status!=='pending'))
    .filter(p=>!q||(p.name+' '+(p.email||'')+' '+(p.roll_number||'')+' '+(p.grade||'')).toLowerCase().includes(q.toLowerCase()));
  const act=async(p,patch,msg)=>{try{await School.setMember(org.id,p.user_id,patch);toast(msg,'success');reload(true);}catch(e){toast(e.detail||e.message,'error');}};
  const remove=async()=>{const p=confirm;setConfirm(null);try{await School.removeMember(org.id,p.user_id);toast(p.name+' was removed from the school.','info');reload(true);}catch(e){toast(e.detail||e.message,'error');}};
  return <div>
    <PageHead title="People" sub="Everyone who joined with your codes. Approve, pause or remove them here."/>
    <div className="flex flex-wrap gap-3 items-center mb-4">
      <Seg options={[{value:'teachers',label:'Teachers',icon:'library'},{value:'students',label:'Students',icon:'cap'},{value:'pending',label:'Waiting ('+pending.length+')',icon:'clock'},{value:'list',label:'Pre-approved list',icon:'check'}]} value={tab} onChange={setTab}/>
      {tab!=='list'&&<input className="inp w-56" value={q} onChange={e=>setQ(e.target.value)} placeholder="Search" aria-label="Search people"/>}</div>
    {tab==='list'?<InviteList org={org} invites={invites} reload={reload}/>
    :!list.length?<div className="card"><Empty icon="user" title={tab==='pending'?'Nobody is waiting':'Nobody here yet'} body={tab==='pending'?'New requests appear here when approval is switched on.':'Share your '+(tab==='teachers'?'teacher':'student')+' code to invite people.'}/></div>
    :<div className="card overflow-x-auto"><table className="w-full text-sm min-w-[720px]">
      <thead><tr className="text-left text-[11px] uppercase tracking-wider text-mut border-b border-line"><th className="px-4 py-3">Name</th><th className="px-4 py-3">Email</th>{tab!=='teachers'&&<><th className="px-4 py-3">Roll no.</th><th className="px-4 py-3">Grade</th></>}<th className="px-4 py-3">Status</th><th className="px-4 py-3">Joined</th><th className="px-2 py-3"/></tr></thead>
      <tbody>{list.map(p=><tr key={p.user_id} className="border-b border-line last:border-0" data-testid="person-row">
        <td className="px-4 py-2.5 font-medium">{p.name}{tab==='pending'&&<Chip color={p.role==='teacher'?'violet':'cyan'} className="ml-2">{p.role}</Chip>}</td><td className="px-4 py-2.5 text-xs text-mut">{p.email}</td>
        {tab!=='teachers'&&<><td className="px-4 py-2.5"><input className="inp !py-1 !text-xs w-24" defaultValue={p.roll_number} aria-label={'Roll number for '+p.name} onBlur={e=>e.target.value.trim()!==p.roll_number&&act(p,{roll_number:e.target.value.trim()},'Roll number saved.')}/></td>
          <td className="px-4 py-2.5"><input className="inp !py-1 !text-xs w-24" defaultValue={p.grade} aria-label={'Grade for '+p.name} onBlur={e=>e.target.value.trim()!==p.grade&&act(p,{grade:e.target.value.trim()},'Grade saved.')}/></td></>}
        <td className="px-4 py-2.5"><StatusChip status={p.status}/></td><td className="px-4 py-2.5 text-xs text-mut">{fmtRel(p.joined_at)}</td>
        <td className="px-2 py-2.5 whitespace-nowrap">
          {p.status==='pending'&&<Btn size="sm" variant="p" icon="check" onClick={()=>act(p,{status:'active'},p.name+' approved.')}>Approve</Btn>}
          {p.status==='active'&&<Btn size="sm" variant="ghost" icon="clock" onClick={()=>act(p,{status:'suspended'},p.name+' is paused and cannot open the school’s classes.')}>Pause</Btn>}
          {p.status==='suspended'&&<Btn size="sm" variant="ghost" icon="refresh" onClick={()=>act(p,{status:'active'},p.name+' is active again.')}>Resume</Btn>}
          <IBtn icon="trash" label={'Remove '+p.name} size={14} onClick={()=>setConfirm(p)}/></td></tr>)}</tbody></table></div>}
    <Modal open={!!confirm} onClose={()=>setConfirm(null)} title={confirm&&confirm.status==='pending'?'Decline this request?':'Remove from the school?'} footer={<><Btn variant="ghost" onClick={()=>setConfirm(null)}>Cancel</Btn><Btn variant="danger" icon="trash" onClick={remove}>{confirm&&confirm.status==='pending'?'Decline':'Remove'}</Btn></>}>
      <p className="text-sm text-mut">{confirm&&confirm.name} will leave the school and all of its classes{confirm&&confirm.role==='teacher'?'; their subjects will wait for a new teacher':''}. Their own account stays. To pause access instead, use “Pause”.</p></Modal>
  </div>;
}
function InviteList({org,invites,reload}){
  const{toast}=useApp();const[role,setRole]=useState('student');const[text,setText]=useState('');const[busy,setBusy]=useState(false);const[bad,setBad]=useState([]);
  const add=async()=>{const{rows,bad}=parsePeopleList(text,role);setBad(bad);if(!rows.length)return;setBusy(true);
    try{await School.addInvites(org.id,rows);toast(rows.length+' '+role+(rows.length===1?'':'s')+' added to the pre-approved list.','success');setText('');reload(true);}catch(e){toast(e.detail||e.message,'error');}setBusy(false);};
  const del=async(email)=>{try{await School.removeInvite(org.id,email);reload(true);}catch(e){toast(e.detail||e.message,'error');}};
  return <div className="grid lg:grid-cols-2 gap-5">
    <div className="card p-5 space-y-3">
      <h3 className="font-display font-semibold">Add to the pre-approved list</h3>
      <p className="text-xs text-mut">When someone on this list joins with your {role} code using this email, they get in without waiting for approval, with their roll number and grade filled in.</p>
      <Seg size="sm" options={[{value:'student',label:'Students'},{value:'teacher',label:'Teachers'}]} value={role} onChange={setRole}/>
      <div className="flex flex-wrap items-center gap-2"><label className="btn btn-s focus-ring text-xs px-2.5 py-1.5 cursor-pointer inline-flex items-center gap-1.5"><Icon name="upload" size={14}/>Choose CSV file
        <input type="file" accept=".csv,.txt,text/csv,text/plain" className="sr-only" data-testid="invite-file" aria-label="Choose CSV file" onChange={async e=>{const f=e.target.files&&e.target.files[0];e.target.value='';if(!f)return;
          if(f.size>500000){toast('That file is too large. Keep it under 500 KB (about 5,000 people).','error');return;}
          try{const t=(await f.text()).replace(/^\uFEFF/,'').replace(/\r/g,'');setText(t);toast('File loaded. Check the list, then press Add list.','info');}catch(_){toast('Could not read that file.','error');}}}/></label>
        <span className="text-[11px] text-mut">Columns: name, email, roll number, grade. A header row is fine.</span></div>
      <Field label="One person per line: name, email, roll number, grade"><textarea className="inp min-h-[150px] font-mono text-[13px]" value={text} onChange={e=>setText(e.target.value)} placeholder={'Ayesha Ali, ayesha@gmail.com, 21, Grade 9\nBilal Khan, bilal@yahoo.com, 22, Grade 9'} aria-label="People list"/></Field>
      {bad.length>0&&<p className="text-[11px]" style={{color:'var(--amber-t)'}}>Skipped line{bad.length>1?'s':''} {bad.join(', ')}: no email found.</p>}
      <p className="text-[11px] text-mut">You can paste straight from Excel or Google Sheets.</p>
      <Btn variant="p" icon="plus" loading={busy} onClick={add} disabled={!text.trim()}>Add list</Btn></div>
    <div className="card p-5"><h3 className="font-display font-semibold mb-3">On the list ({invites.length})</h3>
      {!invites.length?<p className="text-sm text-mut">Nobody yet.</p>:<div className="divide-y divide-line max-h-[420px] overflow-y-auto">{invites.map(i=><div key={i.email} className="flex items-center gap-3 py-2 text-sm" data-testid="invite-row">
        <Chip color={i.role==='teacher'?'violet':'cyan'}>{i.role}</Chip><div className="flex-1 min-w-0"><div className="truncate font-medium">{i.name||i.email}</div><div className="text-[11px] text-mut truncate">{i.email}{i.roll_number?' · '+i.roll_number:''}{i.grade?' · '+i.grade:''}</div></div>
        <IBtn icon="trash" label={'Remove '+i.email} size={13} onClick={()=>del(i.email)}/></div>)}</div>}</div>
  </div>;
}

/* ---------- classes ---------- */
function NewClassModal({open,onClose,org,onSaved}){
  const{toast}=useApp();const[f,setF]=useState({name:'',section:'',academic_year:String(new Date().getFullYear()),teacher:''});const[teachers,setTeachers]=useState([]);const[err,setErr]=useState('');const[busy,setBusy]=useState(false);
  useEffect(()=>{if(!open)return;setErr('');setF({name:'',section:'',academic_year:String(new Date().getFullYear()),teacher:''});
    School.people(org.id).then(p=>setTeachers(p.filter(x=>x.role==='teacher'&&x.status==='active'))).catch(()=>{});},[open]);
  const save=async()=>{if(!f.name.trim()){setErr('Give the class a name.');return;}setBusy(true);setErr('');
    try{const c=await Classroom.createClass(f,{orgId:org.id,teacherId:f.teacher||null});toast('Class created.','success');onSaved&&onSaved(c);onClose();}catch(e){setErr(e.detail||e.message);}setBusy(false);};
  return <Modal open={open} onClose={onClose} title="New class" footer={<><Btn variant="ghost" onClick={onClose}>Cancel</Btn><Btn variant="p" icon="check" loading={busy} onClick={save}>Create class</Btn></>}>
    <div className="space-y-4">
      <Field label="Class name" error={err}><input className={cls('inp',err&&'inp-err')} value={f.name} maxLength={80} onChange={e=>setF(x=>({...x,name:e.target.value}))} placeholder="e.g. Grade 9" aria-label="Class name" autoFocus/></Field>
      <div className="grid grid-cols-2 gap-3"><Field label="Section"><input className="inp" value={f.section} maxLength={40} onChange={e=>setF(x=>({...x,section:e.target.value}))} placeholder="A" aria-label="Section"/></Field>
        <Field label="Session / year"><input className="inp" value={f.academic_year} maxLength={20} onChange={e=>setF(x=>({...x,academic_year:e.target.value}))} aria-label="Academic year"/></Field></div>
      <Field label="Class teacher"><select className="inp" value={f.teacher} onChange={e=>setF(x=>({...x,teacher:e.target.value}))} aria-label="Class teacher"><option value="">Choose later</option>{teachers.map(t=><option key={t.user_id} value={t.user_id}>{t.name}</option>)}</select></Field>
      {!teachers.length&&<p className="text-[11px] text-mut">No approved teachers yet. Share your teacher code, approve them in People, then pick a class teacher.</p>}
    </div></Modal>;
}
function SchoolClasses(){return <NeedSchool>{org=><SchoolClassesInner org={org}/>}</NeedSchool>;}
function SchoolClassesInner({org}){
  const{nav,intent,clearIntent}=useApp();const[modal,setModal]=useState(false);
  useEffect(()=>{if(intent&&intent.new){setModal(true);clearIntent();}},[intent]);
  const{data,loading,error,reload}=useAsync(()=>School.overview(org.id),[org.id]);
  return <div>
    <PageHead title="Classes" sub="Every class in your school. Click a class to manage its teachers and students." actions={<Btn variant="p" icon="plus" onClick={()=>setModal(true)}>New class</Btn>}/>
    {loading&&!data?<ListSkel/>:error?<LoadError error={error} onRetry={reload}/>:<ClassSummaryTable classes={data.classes}/>}
    <NewClassModal open={modal} onClose={()=>setModal(false)} org={org} onSaved={c=>nav('/app/class?id='+c.id)}/>
  </div>;
}
function SchoolClass(){
  const{route,nav,toast}=useApp();const id=queryId(route);const org=useSchool();
  const{data:klass,loading,error,reload}=useAsync(()=>id?Classroom.getClass(id):Promise.reject({detail:'No class selected.'}),[id]);
  const[tab,setTab]=useState('overview');const[del,setDel]=useState(false);const[busy,setBusy]=useState(false);
  if(loading&&!klass)return <ListSkel/>;
  if(error||!klass)return <div><Btn variant="ghost" className="mb-3" onClick={()=>nav('/app/classes')}>Back to classes</Btn><LoadError error={error||'Class not found.'}/></div>;
  const regen=async()=>{setBusy(true);try{await Classroom.regenerateCode(klass.id);toast('New class code made. The old one no longer works.','success');await reload(true);}catch(e){toast(e.detail||e.message,'error');}setBusy(false);};
  const remove=async()=>{setBusy(true);try{await Classroom.deleteClass(klass.id);toast('Class deleted.','info');nav('/app/classes');}catch(e){toast(e.detail||e.message,'error');setBusy(false);}};
  return <div>
    <button className="text-xs text-mut hover:text-ink mb-2 flex items-center gap-1" onClick={()=>nav('/app/classes')}><Icon name="arrowR" size={11} style={{transform:'rotate(180deg)'}}/>All classes</button>
    <PageHead title={klass.name+(klass.section?' · '+klass.section:'')} sub={klass.teacher_name?'Class teacher: '+klass.teacher_name:'No class teacher yet'}
      actions={<><CodeBadge code={klass.join_code}/><Btn size="sm" variant="ghost" icon="refresh" loading={busy} onClick={regen}>New code</Btn><IBtn icon="trash" label="Delete class" onClick={()=>setDel(true)}/></>}/>
    <div className="mb-5 overflow-x-auto"><Seg options={[{value:'overview',label:'Overview',icon:'dashboard'},{value:'students',label:'Students',icon:'cap'},{value:'teachers',label:'Teachers',icon:'library'},{value:'subjects',label:'Subjects',icon:'book'},{value:'timetable',label:'Timetable',icon:'calendar'}]} value={tab} onChange={setTab}/></div>
    {tab==='overview'&&<AdminClassOverview klass={klass} org={org} reload={reload}/>}
    {tab==='timetable'&&<TimetableTab cls={klass} canEdit/>}
    {tab==='students'&&<AdminRoster klass={klass}/>}
    {tab==='teachers'&&<StaffPanel klass={klass} canManage onChange={()=>reload(true)}/>}
    {tab==='subjects'&&<AdminSubjects klass={klass}/>}
    <Modal open={del} onClose={()=>setDel(false)} title="Delete this class?" footer={<><Btn variant="ghost" onClick={()=>setDel(false)}>Cancel</Btn><Btn variant="danger" icon="trash" loading={busy} onClick={remove}>Delete class</Btn></>}>
      <p className="text-sm text-mut">“{klass.name}” and everything in it (subjects, topics, attendance) will be deleted for good.</p></Modal>
  </div>;
}
function AdminClassOverview({klass,org,reload}){
  const{toast}=useApp();const[teachers,setTeachers]=useState([]);const[sel,setSel]=useState(klass.teacher_id||'');const[busy,setBusy]=useState(false);
  const ov=useAsync(()=>School.overview(org.id).then(o=>o.classes.find(c=>c.id===klass.id)),[org.id,klass.id]);
  useEffect(()=>{School.people(org.id).then(p=>setTeachers(p.filter(x=>x.role==='teacher'&&x.status==='active'))).catch(()=>{});},[org.id]);
  const save=async()=>{setBusy(true);try{await Classroom.setClassTeacher(klass.id,sel||null);toast(sel?'Class teacher changed.':'Class teacher removed.','success');await reload(true);}catch(e){toast(e.detail||e.message,'error');}setBusy(false);};
  const c=ov.data;
  return <div className="grid lg:grid-cols-2 gap-5">
    <div className="card p-5 space-y-3"><h3 className="font-display font-semibold">Class teacher</h3>
      <p className="text-xs text-mut">The class teacher manages the class list and takes the daily attendance. Subject teachers are set in the Subjects tab.</p>
      <div className="flex gap-2"><select className="inp" value={sel} onChange={e=>setSel(e.target.value)} aria-label="Class teacher"><option value="">No class teacher</option>{teachers.map(t=><option key={t.user_id} value={t.user_id}>{t.name}</option>)}</select>
        <Btn variant="p" icon="check" loading={busy} disabled={sel===(klass.teacher_id||'')} onClick={save}>Save</Btn></div></div>
    <div className="card p-5"><h3 className="font-display font-semibold mb-3">Summary</h3>
      {!c?<ListSkel n={1}/>:<div className="grid grid-cols-2 gap-3 text-sm">
        {[['Students',c.students],['Teachers',c.teachers],['Subjects',c.subjects],['Days of attendance',c.days],['Attendance',c.attendance==null?'—':Number(c.attendance)+'%'],['Below 75%',c.below75]].map(([l,v])=>
          <div key={l} className="rounded-xl bg-surface2 border border-line p-3"><div className="text-[11px] text-mut">{l}</div><div className="font-display font-bold text-lg">{v}</div></div>)}</div>}</div>
  </div>;
}
function AdminRoster({klass}){
  const{toast}=useApp();const{data,loading,error,reload}=useAsync(()=>Classroom.members(klass.id),[klass.id]);const[rem,setRem]=useState(null);
  if(loading&&!data)return <ListSkel/>;if(error)return <LoadError error={error} onRetry={reload}/>;
  const removeIt=async()=>{const m=rem;setRem(null);try{await Classroom.removeMember(klass.id,m.student_id);toast(m.name+' removed from the class.','info');reload(true);}catch(e){toast(e.detail||e.message,'error');}};
  return <div className="space-y-4">
    <AddStudentsBar klass={klass} memberIds={data.map(m=>m.student_id)} onDone={()=>reload(true)}/>
    {!data.length?<div className="card p-6 text-center text-sm text-mut">No students in this class yet.</div>
    :<div className="card divide-y divide-line">{data.map(m=><div key={m.student_id} className="flex items-center gap-3 px-4 py-2.5 text-sm" data-testid="student-row">
      <span className="text-xs text-mut w-16 font-mono">{m.roll_number||'—'}</span><span className="flex-1 font-medium">{m.name}</span><span className="text-xs text-mut">{fmtRel(m.joined_at)}</span>
      <IBtn icon="trash" label={'Remove '+m.name} size={14} onClick={()=>setRem(m)}/></div>)}</div>}
    <Modal open={!!rem} onClose={()=>setRem(null)} title="Remove this student from the class?" footer={<><Btn variant="ghost" onClick={()=>setRem(null)}>Cancel</Btn><Btn variant="danger" icon="trash" onClick={removeIt}>Remove</Btn></>}>
      <p className="text-sm text-mut">{rem&&rem.name} stays in the school but leaves this class.</p></Modal>
  </div>;
}
function AdminSubjects({klass}){
  const{toast}=useApp();const{data,loading,error,reload}=useAsync(()=>Classroom.subjects(klass.id),[klass.id]);
  const[name,setName]=useState('');const[tid,setTid]=useState('');const[busy,setBusy]=useState(false);
  if(loading&&!data)return <ListSkel/>;if(error)return <LoadError error={error} onRetry={reload}/>;
  const staff=klass.staff||[];
  const add=async()=>{if(!name.trim())return;setBusy(true);try{await Classroom.addSubject(klass.id,{name,teacher_id:tid||null},data.length);toast('Subject added.','success');setName('');setTid('');reload(true);}catch(e){toast(e.detail||e.message,'error');}setBusy(false);};
  const assign=async(s,t)=>{try{await Classroom.setSubjectTeacher(s.id,t);toast('Subject teacher saved.','success');reload(true);}catch(e){toast(e.detail||e.message,'error');}};
  return <div className="space-y-4">
    <div className="card p-4 flex flex-wrap gap-3 items-end">
      <Field label="New subject"><input className="inp w-56" value={name} onChange={e=>setName(e.target.value)} placeholder="e.g. Mathematics" aria-label="New subject name"/></Field>
      <Field label="Taught by"><select className="inp w-56" value={tid} onChange={e=>setTid(e.target.value)} aria-label="New subject teacher"><option value="">Choose later</option>{staff.map(s=><option key={s.teacher_id} value={s.teacher_id}>{s.name}</option>)}</select></Field>
      <Btn variant="p" icon="plus" loading={busy} onClick={add} disabled={!name.trim()}>Add subject</Btn></div>
    {!staff.length&&<p className="text-xs text-mut">Add teachers to this class first (Teachers tab) to give them subjects.</p>}
    {!data.length?<div className="card p-6 text-center text-sm text-mut">No subjects yet.</div>
    :<div className="card divide-y divide-line">{data.map(s=><div key={s.id} className="flex items-center gap-3 px-4 py-3 flex-wrap" data-testid="admin-subject">
      <span className="w-3 h-3 rounded-full" style={{background:colorOf(s.color)}}/><span className="font-medium flex-1">{s.name}</span>
      <select className="inp w-56 !py-1.5" value={s.teacher_id||''} onChange={e=>assign(s,e.target.value||null)} aria-label={'Teacher for '+s.name}><option value="">No subject teacher</option>{staff.map(t=><option key={t.teacher_id} value={t.teacher_id}>{t.name}</option>)}</select></div>)}</div>}
    <p className="text-[11px] text-mut">Subject teachers write the topics and see their students’ progress for that subject only. The school does not see lesson content or progress.</p>
  </div>;
}

/* ---------- announcements ---------- */
function SchoolNews(){return <NeedSchool>{org=><SchoolNewsInner org={org}/>}</NeedSchool>;}
function SchoolNewsInner({org}){
  const{toast}=useApp();const{data,loading,error,reload}=useAsync(()=>School.news(org.id),[org.id]);
  const[f,setF]=useState({audience:'all',title:'',body:''});const[busy,setBusy]=useState(false);
  const post=async()=>{if(!f.title.trim())return;setBusy(true);try{await School.post(org.id,f);toast('Announcement posted.','success');setF({audience:f.audience,title:'',body:''});reload(true);}catch(e){toast(e.detail||e.message,'error');}setBusy(false);};
  const del=async(id)=>{try{await School.deleteNews(id);reload(true);}catch(e){toast(e.detail||e.message,'error');}};
  const AUD={all:'Everyone',teachers:'Teachers',students:'Students'};
  return <div className="grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] gap-5">
    <div><PageHead title="Announcements" sub="Shown on teachers’ and students’ dashboards."/>
      <div className="card p-5 space-y-4">
        <Field label="Who should see it"><Seg options={Object.entries(AUD).map(([v,l])=>({value:v,label:l}))} value={f.audience} onChange={v=>setF(x=>({...x,audience:v}))}/></Field>
        <Field label="Title"><input className="inp" value={f.title} maxLength={120} onChange={e=>setF(x=>({...x,title:e.target.value}))} placeholder="School closed on Friday" aria-label="Announcement title"/></Field>
        <Field label="Message (optional)"><textarea className="inp min-h-[110px]" value={f.body} maxLength={4000} onChange={e=>setF(x=>({...x,body:e.target.value}))} aria-label="Announcement message"/></Field>
        <Btn variant="p" icon="bell" loading={busy} onClick={post} disabled={!f.title.trim()}>Post</Btn></div></div>
    <div className="lg:pt-[72px] space-y-3">{loading&&!data?<ListSkel/>:error?<LoadError error={error} onRetry={reload}/>:!data.length?<div className="card"><Empty icon="bell" title="No announcements yet" body="Post one for everyone, only teachers, or only students."/></div>
      :data.map(n=><div key={n.id} className="card p-4" data-testid="admin-news"><div className="flex items-center gap-2 mb-1"><Chip color={n.audience==='teachers'?'violet':n.audience==='students'?'cyan':'mint'}>{AUD[n.audience]}</Chip><span className="font-semibold flex-1">{n.title}</span><span className="text-[11px] text-mut">{fmtRel(n.created_at)}</span><IBtn icon="trash" label="Delete announcement" size={13} onClick={()=>del(n.id)}/></div>
        {n.body&&<p className="text-sm text-mut whitespace-pre-line">{n.body}</p>}</div>)}</div>
  </div>;
}

/* ---------- school settings ---------- */
function SchoolSettingsPage(){return <NeedSchool>{org=><SchoolSettingsInner org={org}/>}</NeedSchool>;}
function SchoolSettingsInner({org}){
  const{toast,reloadOrgs,signOut}=useApp();const[f,setF]=useState({name:org.name,kind:org.kind,city:org.city||''});const[busy,setBusy]=useState('');const[del,setDel]=useState(false);const[typed,setTyped]=useState('');
  const patch=async(p,msg)=>{setBusy(Object.keys(p)[0]);try{await School.update(org.id,p);await reloadOrgs();toast(msg||'Saved.','success');}catch(e){toast(e.detail||e.message,'error');}setBusy('');};
  const regen=async(which)=>{setBusy('regen-'+which);try{await School.regenerate(org.id,which);await reloadOrgs();toast('New '+which+' code made. The old one no longer works.','success');}catch(e){toast(e.detail||e.message,'error');}setBusy('');};
  const remove=async()=>{try{await School.remove(org.id);toast('The school was deleted.','info');setDel(false);await reloadOrgs();}catch(e){toast(e.detail||e.message,'error');}};
  const T=({k,label,sub})=><div className="flex items-center justify-between gap-4 py-2"><div><div className="text-sm font-semibold">{label}</div><div className="text-[11px] text-mut">{sub}</div></div>
    <Toggle checked={!!org[k]} onChange={v=>patch({[k]:v})} label={label}/></div>;
  return <div className="max-w-3xl"><PageHead title="School settings" sub={org.name}/>
    <SettingsSection icon="shield" title="School details">
      <div className="grid sm:grid-cols-3 gap-3"><Field label="Name"><input className="inp" value={f.name} maxLength={120} onChange={e=>setF(x=>({...x,name:e.target.value}))} aria-label="School name"/></Field>
        <Field label="Type"><select className="inp" value={f.kind} onChange={e=>setF(x=>({...x,kind:e.target.value}))} aria-label="School type">{KINDS.map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></Field>
        <Field label="City"><input className="inp" value={f.city} maxLength={80} onChange={e=>setF(x=>({...x,city:e.target.value}))} aria-label="City"/></Field></div>
      <Btn variant="p" icon="check" className="mt-3" loading={busy==='name'} onClick={()=>patch({name:f.name.trim(),kind:f.kind,city:f.city.trim()},'School details saved.')}>Save details</Btn></SettingsSection>
    <SettingsSection icon="key" title="Join codes" sub="Teachers join with the teacher code, students with the student code.">
      {[['teacher','Teacher code',org.teacher_code,'teacher_code_on'],['student','Student code',org.student_code,'student_code_on']].map(([k,l,code,onKey])=>
        <div key={k} className="flex flex-wrap items-center gap-3 py-2"><span className="text-sm font-semibold w-28">{l}</span><CodeBadge code={code} what={l} share={'your '+k+'s'} testid={'settings-code-'+k}/>
          <Btn size="sm" variant="ghost" icon="refresh" loading={busy==='regen-'+k} onClick={()=>regen(k)}>Make a new code</Btn>
          <span className="flex-1"/><span className="text-xs text-mut">{org[onKey]?'On':'Off'}</span><Toggle checked={!!org[onKey]} onChange={v=>patch({[onKey]:v},v?l+' switched on.':l+' switched off — nobody can join with it.')} label={l+' on'}/></div>)}
      <p className="text-[11px] text-mut mt-2">Making a new code stops the old one immediately. People already in the school are not affected.</p></SettingsSection>
    <SettingsSection icon="userPlus" title="Who gets in">
      <T k="approve_teachers" label="Teachers need my approval" sub="Recommended: someone with the teacher code could otherwise see your students’ names."/>
      <T k="approve_students" label="Students need my approval" sub="Turn on if the student code might be shared outside the school."/>
      <T k="outside_students" label="Allow students from outside the school in classes" sub="Off: only your school’s students can join your classes with a class code."/></SettingsSection>
    <SettingsSection icon="cap" title="Teaching">
      <T k="teachers_create_classes" label="Teachers can create classes" sub="Off: only the school creates classes and picks class teachers."/>
      <T k="allow_ai" label="Students can use the AI helper" sub="Off: your students cannot send questions to AI services (their own keys stay unused)."/>
      <T k="messaging_on" label="Private messages" sub="Students and parents can message the teachers of their classes. Off: messaging stops for the whole school. You can read conversations in Messages."/></SettingsSection>
    <SettingsSection icon="trash" title="Delete school" sub="Deletes the school, all its classes, subjects, topics and attendance. People keep their own accounts.">
      <Btn variant="danger" icon="trash" onClick={()=>{setDel(true);setTyped('');}}>Delete this school</Btn></SettingsSection>
    <Modal open={del} onClose={()=>setDel(false)} title="Delete the whole school?" footer={<><Btn variant="ghost" onClick={()=>setDel(false)}>Cancel</Btn><Btn variant="danger" icon="trash" disabled={typed.trim()!==org.name} onClick={remove}>Delete for good</Btn></>}>
      <p className="text-sm text-mut mb-3">This cannot be undone. Type the school’s name to confirm: <b>{org.name}</b></p>
      <input className="inp" value={typed} onChange={e=>setTyped(e.target.value)} aria-label="Type the school name"/></Modal>
  </div>;
}

export { SchoolClass, SchoolClasses, SchoolDashboard, SchoolNews, SchoolPeople, SchoolSettingsPage };
