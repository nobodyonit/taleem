import React, { useEffect, useMemo, useState } from 'react';
import { Classroom } from '../classroom/api.js';
import { CodeBadge } from '../classroom/ui.jsx';
import { cls, fmtRel } from '../lib/utils.js';
import { Icon } from '../ui/Icon.jsx';
import { Btn, Chip, Field, IBtn, Modal, useApp } from '../ui/primitives.jsx';
import { School, kindLabel } from './api.js';
import { store } from '../store/store.js';

/* ================= SHARED SCHOOL PIECES (used by school admins, class teachers and students) ================= */

const STATUS_CHIP={active:['mint','Active'],pending:['amber','Waiting for approval'],suspended:['coral','Paused']};
function StatusChip({status}){const[c,l]=STATUS_CHIP[status]||['violet',status];return <Chip color={c}>{l}</Chip>;}

/* Pick people from a list (school students or teachers). */
function PeoplePicker({open,onClose,title,people,onPick,busy,empty='Nobody to add.',action='Add selected'}){
  const[q,setQ]=useState('');const[grade,setGrade]=useState('');const[sel,setSel]=useState([]);
  useEffect(()=>{if(open){setQ('');setGrade('');setSel([]);}},[open]);
  const grades=useMemo(()=>[...new Set((people||[]).map(p=>p.grade).filter(Boolean))].sort(),[people]);
  const list=(people||[]).filter(p=>(!grade||p.grade===grade)&&(!q||(p.name+' '+(p.roll_number||'')+' '+(p.email||'')).toLowerCase().includes(q.toLowerCase())));
  const allOn=list.length>0&&list.every(p=>sel.includes(p.user_id));
  return <Modal open={open} onClose={onClose} title={title} width="max-w-xl" footer={<><Btn variant="ghost" onClick={onClose}>Cancel</Btn>
    <Btn variant="p" icon="check" loading={busy} disabled={!sel.length} onClick={()=>onPick(sel)}>{action}{sel.length?' ('+sel.length+')':''}</Btn></>}>
    {!(people||[]).length?<p className="text-sm text-mut py-6 text-center">{empty}</p>:<>
      <div className="flex gap-2 mb-3 flex-wrap">
        <input className="inp flex-1 min-w-[160px]" value={q} onChange={e=>setQ(e.target.value)} placeholder="Search name or roll number" aria-label="Search people"/>
        {grades.length>0&&<select className="inp w-auto" value={grade} onChange={e=>setGrade(e.target.value)} aria-label="Filter by grade"><option value="">All grades</option>{grades.map(g=><option key={g}>{g}</option>)}</select>}</div>
      <div className="flex items-center gap-3 px-2 pb-2 text-[11px]">
        <button type="button" className="font-semibold text-violet hover:underline" onClick={()=>setSel(s=>allOn?s.filter(x=>!list.some(p=>p.user_id===x)):[...new Set([...s,...list.map(p=>p.user_id)])])}>{allOn?'Clear these':'Select all shown'}</button>
        <span className="ml-auto text-mut">{sel.length} selected</span></div>
      <div className="max-h-[50vh] overflow-y-auto rounded-xl border border-line divide-y divide-line" data-testid="people-picker">
        {list.map(p=><label key={p.user_id} className="flex items-center gap-3 px-3 py-2.5 hover:bg-surface2 cursor-pointer text-sm">
          <input type="checkbox" checked={sel.includes(p.user_id)} onChange={e=>setSel(s=>e.target.checked?[...s,p.user_id]:s.filter(x=>x!==p.user_id))} aria-label={'Pick '+p.name}/>
          <span className="flex-1 min-w-0 truncate font-medium">{p.name}</span>
          {p.grade&&<span className="text-[11px] text-mut">{p.grade}</span>}{p.roll_number&&<span className="text-[11px] text-mut font-mono">{p.roll_number}</span>}</label>)}
        {!list.length&&<p className="text-xs text-mut p-4 text-center">Nobody matches.</p>}</div></>}
  </Modal>;
}

/* "Add students" for a class: from the school's list, or by email (one per line, optional roll number after a comma). */
function AddStudentsBar({klass,memberIds,onDone}){
  const{toast}=useApp();const[pick,setPick]=useState(false);const[people,setPeople]=useState(null);const[busy,setBusy]=useState(false);
  const[mail,setMail]=useState(false);const[text,setText]=useState('');const[report,setReport]=useState(null);
  const openPick=async()=>{setPick(true);setPeople(null);try{const all=await School.people(klass.org_id);
    setPeople(all.filter(p=>p.role==='student'&&p.status==='active'&&!memberIds.includes(p.user_id)));}catch(e){toast(e.detail||e.message,'error');setPick(false);}};
  const addPicked=async(ids)=>{setBusy(true);try{const n=await Classroom.addStudents(klass.id,ids);toast(n+' student'+(n===1?'':'s')+' added to '+klass.name+'.','success');setPick(false);onDone&&onDone();}catch(e){toast(e.detail||e.message,'error');}setBusy(false);};
  const addMail=async()=>{const lines=text.split(/\r?\n/).map(x=>x.trim()).filter(Boolean);if(!lines.length)return;setBusy(true);const res=[];
    for(const ln of lines){const[email,roll]=ln.split(/[,\t;]/).map(x=>x.trim());
      try{const r=await Classroom.addByEmail(klass.id,email,'student',roll||'');res.push({ln,ok:true,name:r.name});}catch(e){res.push({ln,ok:false,msg:e.detail||e.message});}}
    setReport(res);setBusy(false);const n=res.filter(r=>r.ok).length;if(n){toast(n+' student'+(n===1?'':'s')+' added.','success');onDone&&onDone();}
    if(res.every(r=>r.ok)){setMail(false);setText('');setReport(null);}};
  return <div className="flex flex-wrap gap-2 items-center">
    {klass.org_id&&<Btn size="sm" variant="p" icon="userPlus" onClick={openPick}>Add from school list</Btn>}
    <Btn size="sm" variant="s" icon="mail" onClick={()=>{setMail(true);setReport(null);}}>Add by email</Btn>
    {klass.join_code&&<span className="text-[11px] text-mut flex items-center gap-2">or share the class code <CodeBadge code={klass.join_code}/></span>}
    <PeoplePicker open={pick} onClose={()=>setPick(false)} title={'Add students to '+klass.name} people={people||[]} busy={busy} onPick={addPicked}
      empty={people===null?'Loading the school’s students…':'Every active student of the school is already in this class.'}/>
    <Modal open={mail} onClose={()=>setMail(false)} title="Add students by email" footer={<><Btn variant="ghost" onClick={()=>setMail(false)}>Close</Btn><Btn variant="p" icon="userPlus" loading={busy} onClick={addMail} disabled={!text.trim()}>Add</Btn></>}>
      <Field label="One email per line (add a roll number after a comma if you like)"><textarea className="inp min-h-[140px] font-mono text-[13px]" value={text} onChange={e=>setText(e.target.value)} placeholder={'ayesha@gmail.com, 21\nbilal@yahoo.com'} aria-label="Student emails"/></Field>
      <p className="text-[11px] text-mut mt-2">They must already have a student account.{klass.org_id?' For a school class they must also be in the school (unless the school allows outside students).':''}</p>
      {report&&<div className="mt-3 space-y-1 text-xs" data-testid="email-report">{report.map((r,i)=><div key={i} className="flex gap-2"><Icon name={r.ok?'checkCircle':'warn'} size={12} style={{color:r.ok?'var(--mint-t)':'var(--coral-t)'}}/><span className="font-mono">{r.ln}</span><span className="text-mut">{r.ok?'added ('+r.name+')':r.msg}</span></div>)}</div>}
    </Modal>
  </div>;
}

/* Teachers of a class: the class teacher and co-teachers. */
function StaffPanel({klass,canManage,onChange}){
  const{toast,nav}=useApp();const[pick,setPick]=useState(false);const[people,setPeople]=useState(null);const[busy,setBusy]=useState(false);
  const[mail,setMail]=useState(false);const[email,setEmail]=useState('');const[err,setErr]=useState('');const[confirm,setConfirm]=useState(null);
  const staff=klass.staff||[];const me=staff.find(s=>s.teacher_id===store.uid);
  const openPick=async()=>{setPick(true);setPeople(null);try{const all=await School.people(klass.org_id);
    setPeople(all.filter(p=>p.role==='teacher'&&p.status==='active'&&!staff.some(s=>s.teacher_id===p.user_id)));}catch(e){toast(e.detail||e.message,'error');setPick(false);}};
  const addPicked=async(ids)=>{setBusy(true);try{for(const id of ids)await Classroom.addCoteacher(klass.id,id);toast('Teacher'+(ids.length>1?'s':'')+' added. Give them a subject in “Subjects & topics”.','success');setPick(false);onChange&&onChange();}catch(e){toast(e.detail||e.message,'error');}setBusy(false);};
  const addMail=async()=>{setBusy(true);setErr('');try{const r=await Classroom.addByEmail(klass.id,email,'teacher');toast(r.name+' now teaches in this class.','success');setMail(false);setEmail('');onChange&&onChange();}catch(e){setErr(e.detail||e.message);}setBusy(false);};
  const remove=async()=>{const t=confirm;setConfirm(null);try{await Classroom.removeCoteacher(klass.id,t.teacher_id);
    if(t.self){toast('You left '+klass.name+'.','info');nav('/app/classes');}else{toast(t.name+' was removed. Their subjects now wait for a teacher.','info');onChange&&onChange();}}catch(e){toast(e.detail||e.message,'error');}};
  return <div className="space-y-4">
    <div className="card divide-y divide-line">{staff.length?staff.map(s=><div key={s.teacher_id} className="flex items-center gap-3 px-4 py-3" data-testid="staff-row">
      <span className="w-9 h-9 rounded-full bg-surface2 flex items-center justify-center"><Icon name="user" size={15}/></span>
      <div className="flex-1 min-w-0"><div className="font-medium truncate">{s.name}</div><div className="text-[11px] text-mut">{s.part==='class-teacher'?'Class teacher — daily attendance and the class list':'Subject teacher'}</div></div>
      {s.part==='co-teacher'&&(canManage||s.teacher_id===store.uid)&&<Btn size="sm" variant="ghost" icon={s.teacher_id===store.uid?'logout':'trash'} onClick={()=>setConfirm({...s,self:s.teacher_id===store.uid})}>{s.teacher_id===store.uid?'Leave class':'Remove'}</Btn>}
    </div>):<p className="p-4 text-sm text-mut">No class teacher yet.{canManage?' Choose one in the Overview.':''}</p>}</div>
    {canManage&&<div className="flex gap-2 flex-wrap">
      {klass.org_id?<Btn size="sm" variant="p" icon="userPlus" onClick={openPick}>Add a teacher from the school</Btn>
        :<Btn size="sm" variant="p" icon="mail" onClick={()=>{setMail(true);setErr('');}}>Add a teacher by email</Btn>}
      <p className="text-[11px] text-mut self-center">Each teacher sees only the subjects they teach: their topics, students’ progress and attendance.</p></div>}
    <PeoplePicker open={pick} onClose={()=>setPick(false)} title="Add teachers" people={people||[]} busy={busy} onPick={addPicked}
      empty={people===null?'Loading the school’s teachers…':'Every approved teacher is already in this class.'}/>
    <Modal open={mail} onClose={()=>setMail(false)} title="Add a teacher by email" footer={<><Btn variant="ghost" onClick={()=>setMail(false)}>Cancel</Btn><Btn variant="p" icon="userPlus" loading={busy} onClick={addMail} disabled={!email.trim()}>Add</Btn></>}>
      <Field label="Teacher’s email" error={err}><input className={cls('inp',err&&'inp-err')} value={email} onChange={e=>setEmail(e.target.value)} placeholder="teacher@gmail.com" aria-label="Teacher email" autoFocus/></Field>
      <p className="text-[11px] text-mut mt-2">They need a teacher account first.</p></Modal>
    <Modal open={!!confirm} onClose={()=>setConfirm(null)} title={confirm&&confirm.self?'Leave this class?':'Remove this teacher?'} footer={<><Btn variant="ghost" onClick={()=>setConfirm(null)}>Cancel</Btn><Btn variant="danger" icon="trash" onClick={remove}>{confirm&&confirm.self?'Leave':'Remove'}</Btn></>}>
      <p className="text-sm text-mut">{confirm&&confirm.self?'You will stop teaching in “'+klass.name+'”.':confirm&&confirm.name+' will stop teaching in this class.'} Their subjects stay, waiting for a teacher; the class teacher looks after them meanwhile.</p></Modal>
  </div>;
}

/* "My school" for teachers and students: join with a code, see status, leave. */
function MySchoolSection({role}){
  const{orgs,reloadOrgs,toast}=useApp();
  const mine=(orgs||[]).filter(o=>o.my_role===role);
  const[code,setCode]=useState('');const[roll,setRoll]=useState('');const[grade,setGrade]=useState('');const[busy,setBusy]=useState(false);const[err,setErr]=useState('');const[leave,setLeave]=useState(null);
  const canJoin=role==='teacher'||!mine.length;
  const join=async(e)=>{e&&e.preventDefault();if(code.trim().length<8){setErr('School codes have 8 characters.');return;}setBusy(true);setErr('');
    try{const j=await School.join(code,roll,grade);toast(j.status==='pending'?'Request sent. '+j.name+' will approve you soon.':'You joined '+j.name+'.','success');setCode('');setRoll('');setGrade('');await reloadOrgs();}
    catch(ex){setErr(ex.detail||ex.message);}setBusy(false);};
  const doLeave=async()=>{const o=leave;setLeave(null);try{await School.leave(o.id);toast('You left '+o.name+'. Its classes were removed from your account.','info');await reloadOrgs();}catch(e){toast(e.detail||e.message,'error');}};
  return <div className="space-y-4" data-testid="my-school">
    {mine.map(o=><div key={o.id} className="rounded-xl border border-line bg-surface2 p-4 flex flex-wrap items-center gap-3">
      <span className="w-10 h-10 rounded-xl flex items-center justify-center bg-violet/15 text-violet"><Icon name="shield" size={18}/></span>
      <div className="flex-1 min-w-[160px]"><div className="font-semibold">{o.name}</div><div className="text-[11px] text-mut">{kindLabel(o.kind)}{o.city?' · '+o.city:''}{o.roll_number?' · Roll '+o.roll_number:''}{o.grade?' · '+o.grade:''}</div></div>
      <StatusChip status={o.status}/>
      {role==='teacher'&&o.status==='active'&&o.student_code&&<CodeBadge code={o.student_code} what="Student code" share="students who should join the school" testid="school-student-code"/>}
      <Btn size="sm" variant="ghost" icon="logout" onClick={()=>setLeave(o)}>Leave</Btn></div>)}
    {!mine.length&&<p className="text-sm text-mut">You are not in a school. That’s fine — everything works on its own. If your school uses Taleem Nest, enter its {role} code below.</p>}
    {canJoin&&<form onSubmit={join} className="flex flex-wrap gap-3 items-end">
      <Field label={'School '+role+' code'} error={err}><input className={cls('inp font-mono tracking-[0.2em] uppercase w-48',err&&'inp-err')} value={code} maxLength={12} onChange={e=>{setCode(e.target.value);setErr('');}} placeholder="8 characters" aria-label="School code" autoComplete="off"/></Field>
      {role==='student'&&<><Field label="Roll number (optional)"><input className="inp w-36" value={roll} maxLength={30} onChange={e=>setRoll(e.target.value)} aria-label="School roll number"/></Field>
        <Field label="Class / grade (optional)"><input className="inp w-36" value={grade} maxLength={40} onChange={e=>setGrade(e.target.value)} aria-label="Class or grade"/></Field></>}
      <Btn variant="p" icon="plus" type="submit" loading={busy}>Join school</Btn></form>}
    <Modal open={!!leave} onClose={()=>setLeave(null)} title="Leave this school?" footer={<><Btn variant="ghost" onClick={()=>setLeave(null)}>Cancel</Btn><Btn variant="danger" icon="logout" onClick={doLeave}>Leave school</Btn></>}>
      <p className="text-sm text-mut">You will be removed from all of {leave&&leave.name}’s classes{role==='teacher'?' and your subjects there will wait for a new teacher':''}. You can join again later with the code{role==='teacher'?' (the school may need to approve you again)':''}.</p></Modal>
  </div>;
}

/* School announcements for teachers and students. */
function SchoolNewsStrip({role}){
  const{orgs}=useApp();const ids=(orgs||[]).filter(o=>o.my_role===role&&o.status==='active').map(o=>o.id);
  const[items,setItems]=useState([]);
  useEffect(()=>{let live=true;if(!ids.length){setItems([]);return;}School.news(ids).then(r=>{if(live)setItems(r.slice(0,3));}).catch(()=>{});return()=>{live=false;};},[ids.join(',')]);
  const pending=(orgs||[]).filter(o=>o.my_role===role&&o.status==='pending');
  if(!items.length&&!pending.length)return null;
  return <div className="space-y-2 mb-5" data-testid="school-news">
    {pending.map(o=><div key={o.id} className="card p-3 flex items-center gap-3 text-sm" style={{borderColor:'rgba(233,185,73,.4)'}}><Icon name="clock" size={16} style={{color:'var(--amber-t)'}}/><span><b>{o.name}</b> has not approved you yet. You’ll get access to its classes once they do.</span></div>)}
    {items.map(n=><div key={n.id} className="card p-4" data-testid="news-item"><div className="flex items-center gap-2 mb-1"><Icon name="bell" size={14} className="text-cyan"/><span className="font-semibold text-sm flex-1">{n.title}</span><span className="text-[11px] text-mut">{fmtRel(n.created_at)}</span></div>
      {n.body&&<p className="text-sm text-mut whitespace-pre-line">{n.body}</p>}</div>)}
  </div>;
}

export { AddStudentsBar, MySchoolSection, PeoplePicker, SchoolNewsStrip, StaffPanel, StatusChip };
