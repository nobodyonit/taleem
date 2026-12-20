import { AssignmentsTab, NextClassCard, TimetableTab } from '../classroom/schedule.jsx';
import React, { useEffect, useMemo, useState } from 'react';
import { Classroom, attendanceStats } from '../classroom/api.js';
import { ATT_TARGET_KEY, CodeBadge, ListSkel, LoadError, RichText, STATUS, colorOf, getTarget, pctColor, safeUrl, useAsync } from '../classroom/ui.jsx';
import { COLORS8, PALETTE, buildCSV, cls, dayKey, download, fmtDateFull, fmtRel, hexA } from '../lib/utils.js';
import { store } from '../store/store.js';
import { Icon } from '../ui/Icon.jsx';
import { Btn, Chip, Empty, Field, IBtn, Modal, PageHead, Seg, Toggle, useApp } from '../ui/primitives.jsx';
import { Sound } from '../lib/sound.js';
import { SettingsSection } from './Settings.jsx';
import { AddStudentsBar, MySchoolSection, SchoolNewsStrip, StaffPanel } from '../school/ui.jsx';
import { QuestionEditor } from '../classroom/quiz.jsx';
import { ChangePasswordForm } from '../ui/ChangePassword.jsx';
import { TestsTab } from '../classroom/tests.jsx';

/* ================= TEACHER SIDE (classes, subjects & topics, students, attendance) — no AI key needed ================= */
const queryId=(route)=>{const m=/[?&]id=([0-9a-f-]{36})/i.exec(route.full||'');return m?m[1]:null;};
// Who teaches a subject: its subject teacher, or the class teacher while none is set.
const teaches=(s,klass)=>s.teacher_id===store.uid||(!s.teacher_id&&klass.my_part==='class-teacher');
const isCT=(klass)=>klass.my_part==='class-teacher';
const PART={'class-teacher':['violet','Class teacher'],'co-teacher':['cyan','Subject teacher']};
function PartChip({part}){const p=PART[part];return p?<Chip color={p[0]}>{p[1]}</Chip>:null;}

/* ---------- dashboard ---------- */
function TeacherDashboard(){
  const{nav,profile,orgs}=useApp();
  const{data,loading,error,reload}=useAsync(async()=>{
    const classes=await Classroom.classes();
    const s=await store.sb.from('class_subjects').select('id',{count:'exact',head:true}).eq('teacher_id',store.uid);
    return{classes,subjects:s.count||0};},[]);
  const students=data?data.classes.reduce((a,c)=>a+(c.members||0),0):0;
  const schools=(orgs||[]).filter(o=>o.my_role==='teacher'&&o.status==='active').length;
  return <div>
    <PageHead title={'Welcome, '+((profile&&profile.name)||'teacher').split(' ')[0]} sub="Your classes, lessons and attendance. Students see what you publish automatically."
      actions={<Btn variant="p" icon="plus" onClick={()=>nav('/app/classes',{new:true})}>New class</Btn>}/>
    <SchoolNewsStrip role="teacher"/>
    <NextClassCard role="teacher"/>
    {loading&&!data?<ListSkel n={3}/>:error?<LoadError error={error} onRetry={reload}/>:<>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-6">
        {[{l:'Classes',v:data.classes.length,i:'library',c:'violet'},{l:'Students',v:students,i:'user',c:'cyan'},{l:'Subjects',v:data.subjects,i:'book',c:'mint'},{l:'Schools',v:schools,i:'shield',c:'amber'}].map(x=>
          <div key={x.l} className="card p-4"><div className="flex items-center gap-2 text-xs text-mut mb-2"><span className="w-7 h-7 rounded-lg flex items-center justify-center" style={{background:hexA(PALETTE[x.c],0.15),color:PALETTE[x.c]}}><Icon name={x.i} size={14}/></span>{x.l==='Subjects'?'Subjects you teach':x.l}</div>
            <div className="font-display font-bold text-2xl" data-testid={'stat-'+x.l.toLowerCase()}>{x.v}</div></div>)}</div>
      {data.classes.length===0
        ?<div className="card"><Empty icon="library" title="No classes yet" body="Create a class and share its code, or wait for your school to add you to one. Then add subjects and topics for your students." cta="Create a class" onCta={()=>nav('/app/classes',{new:true})}/></div>
        :<div className="space-y-3"><h3 className="font-display font-semibold">Your classes</h3>
          {data.classes.map(c=><div key={c.id} className="card card-h p-4 flex flex-wrap items-center gap-3">
            <div className="min-w-0 flex-1"><div className="font-semibold truncate">{c.name}{c.section?' · '+c.section:''}</div><div className="text-xs text-mut">{c.org_name||'Independent'} · {c.members} student{c.members===1?'':'s'}</div></div>
            <PartChip part={c.my_part}/>
            <Btn size="sm" variant="s" icon="arrowR" onClick={()=>nav('/app/class?id='+c.id)}>Open</Btn></div>)}</div>}
    </>}
  </div>;
}

/* ---------- classes list ---------- */
function ClassModal({open,onClose,existing,onSaved}){
  const{toast,orgs}=useApp();const[f,setF]=useState({name:'',section:'',academic_year:String(new Date().getFullYear()),description:''});const[where,setWhere]=useState('');
  const places=(orgs||[]).filter(o=>o.my_role==='teacher'&&o.status==='active'&&o.teachers_create_classes);const[err,setErr]=useState('');const[busy,setBusy]=useState(false);
  useEffect(()=>{if(open){setF(existing?{name:existing.name,section:existing.section||'',academic_year:existing.academic_year||'',description:existing.description||''}:{name:'',section:'',academic_year:String(new Date().getFullYear()),description:''});setErr('');setWhere(places.length===1?places[0].id:'');}},[open,existing]);
  const save=async()=>{if(!f.name.trim()){setErr('Give the class a name.');return;}setBusy(true);setErr('');
    try{const c=existing?await Classroom.updateClass(existing.id,{name:f.name.trim(),section:f.section.trim(),academic_year:f.academic_year.trim(),description:f.description.trim()}):await Classroom.createClass(f,where?{orgId:where}:{});
      toast(existing?'Class updated.':'Class created — share its code with your students.','success');onSaved&&onSaved(c);onClose();}
    catch(e){setErr(e.detail||e.message);}setBusy(false);};
  return <Modal open={open} onClose={onClose} title={existing?'Edit class':'New class'} footer={<><Btn variant="ghost" onClick={onClose}>Cancel</Btn><Btn variant="p" icon="check" loading={busy} onClick={save}>{existing?'Save changes':'Create class'}</Btn></>}>
    <div className="space-y-4">
      <Field label="Class name" error={err}><input className={cls('inp',err&&'inp-err')} value={f.name} maxLength={80} onChange={e=>setF(x=>({...x,name:e.target.value}))} placeholder="e.g. Physics 101" autoFocus aria-label="Class name"/></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Section"><input className="inp" value={f.section} maxLength={40} onChange={e=>setF(x=>({...x,section:e.target.value}))} placeholder="e.g. A" aria-label="Section"/></Field>
        <Field label="Academic year"><input className="inp" value={f.academic_year} maxLength={20} onChange={e=>setF(x=>({...x,academic_year:e.target.value}))} placeholder="2026" aria-label="Academic year"/></Field></div>
      <Field label="Description (optional)"><textarea className="inp min-h-[70px]" value={f.description} maxLength={500} onChange={e=>setF(x=>({...x,description:e.target.value}))} aria-label="Description"/></Field>
      {!existing&&places.length>0&&<Field label="Where is this class?" hint={where?'Only this school’s students can join (unless the school allows outsiders).':'Your own class (tuition, coaching): anyone with the code can join.'}>
        <select className="inp" value={where} onChange={e=>setWhere(e.target.value)} aria-label="Where is this class"><option value="">Independent (my own class)</option>{places.map(o=><option key={o.id} value={o.id}>{o.name}</option>)}</select></Field>}
    </div></Modal>;
}
function TeacherClasses(){
  const{nav,intent,clearIntent}=useApp();
  const{data,loading,error,reload}=useAsync(()=>Classroom.classes(),[]);const[modal,setModal]=useState(false);
  useEffect(()=>{if(intent&&intent.new){setModal(true);clearIntent();}},[intent]);
  return <div>
    <PageHead title="My classes" sub="Classes you teach — as class teacher or as a subject teacher." actions={<Btn variant="p" icon="plus" onClick={()=>setModal(true)}>New class</Btn>}/>
    {loading&&!data?<ListSkel/>:error?<LoadError error={error} onRetry={reload}/>:data.length===0
      ?<div className="card"><Empty icon="library" title="No classes yet" body="Create a class, then share its code so students can join." cta="Create a class" onCta={()=>setModal(true)}/></div>
      :<div className="grid sm:grid-cols-2 gap-4">{data.map(c=><div key={c.id} className="card card-h p-5 flex flex-col gap-3" data-testid="class-card">
        <div><div className="font-display font-semibold text-lg">{c.name}</div><div className="text-xs text-mut">{[c.org_name||'Independent',c.section&&'Section '+c.section,c.academic_year].filter(Boolean).join(' · ')}</div></div>
        {c.description&&<p className="text-sm text-mut line-clamp-2">{c.description}</p>}
        <div className="flex items-center gap-3 flex-wrap"><PartChip part={c.my_part}/><Chip color="cyan"><Icon name="user" size={11}/>{c.members} student{c.members===1?'':'s'}</Chip>{c.my_part==='class-teacher'&&<CodeBadge code={c.join_code}/>}</div>
        <Btn variant="s" icon="arrowR" className="self-start" onClick={()=>nav('/app/class?id='+c.id)}>Open class</Btn></div>)}</div>}
    <ClassModal open={modal} onClose={()=>setModal(false)} onSaved={c=>{reload(true);nav('/app/class?id='+c.id);}}/>
  </div>;
}

/* ---------- subjects & topics editor ---------- */
function SubjectModal({open,onClose,klass,existing,count,onSaved,members,assigned}){
  const classId=klass.id;const ct=isCT(klass);const[tid,setTid]=useState('');
  const{toast}=useApp();const[f,setF]=useState({name:'',description:'',color:'violet'});const[aud,setAud]=useState('all');const[pick,setPick]=useState([]);const[err,setErr]=useState('');const[busy,setBusy]=useState(false);
  useEffect(()=>{if(open){setF(existing?{name:existing.name,description:existing.description||'',color:existing.color||'violet'}:{name:'',description:'',color:COLORS8[count%COLORS8.length]});setAud(existing?existing.audience||'all':'all');setPick(existing?assigned:[]);setErr('');setTid(existing?existing.teacher_id||'':store.uid);}},[open,existing]);
  const mine=existing?teaches(existing,klass):(!ct||tid===store.uid);
  const save=async()=>{if(!f.name.trim()){setErr('Give the subject a name.');return;}
    if(aud==='selected'&&!pick.length&&!window.confirm('No student is selected, so nobody will see this subject yet. Save anyway?'))return;setBusy(true);
    try{const row=existing?await Classroom.updateSubject(existing.id,f):await Classroom.addSubject(classId,ct?{...f,teacher_id:tid||null}:f,count);
      if(existing&&ct&&(tid||null)!==(existing.teacher_id||null))await Classroom.setSubjectTeacher(existing.id,tid||null);
      if(mine&&(aud==='selected'||(existing&&(existing.audience||'all')==='selected')))await Classroom.setAudience(row.id,classId,aud,pick);toast(existing?'Subject updated.':'Subject added — students can see it now.','success');onSaved();onClose();}
    catch(e){setErr(e.detail||e.message);}setBusy(false);};
  return <Modal open={open} onClose={onClose} title={existing?'Edit subject':'New subject'} footer={<><Btn variant="ghost" onClick={onClose}>Cancel</Btn><Btn variant="p" icon="check" loading={busy} onClick={save}>{existing?'Save changes':'Add subject'}</Btn></>}>
    <div className="space-y-4">
      <Field label="Subject name" error={err}><input className={cls('inp',err&&'inp-err')} value={f.name} maxLength={80} onChange={e=>setF(x=>({...x,name:e.target.value}))} placeholder="e.g. Mechanics" autoFocus aria-label="Subject name"/></Field>
      <Field label="Short description (optional)"><input className="inp" value={f.description} maxLength={500} onChange={e=>setF(x=>({...x,description:e.target.value}))} aria-label="Subject description"/></Field>
      {ct&&<Field label="Who teaches it" hint="Only this teacher sees the subject’s student progress and takes its attendance."><select className="inp" value={tid} onChange={e=>setTid(e.target.value)} aria-label="Subject teacher">
        <option value="">No subject teacher yet (I look after it)</option>{(klass.staff||[]).map(t=><option key={t.teacher_id} value={t.teacher_id}>{t.name}{t.teacher_id===store.uid?' (me)':''}</option>)}</select></Field>}
      {mine&&<div role="group" aria-label="Who can learn this subject?"><span className="block text-xs font-semibold text-mut mb-1.5">Who can learn this subject?</span>
        <Seg options={[{value:'all',label:'Whole class',icon:'library'},{value:'selected',label:'Selected students',icon:'user'}]} value={aud} onChange={setAud}/>
        {aud==='selected'&&<div className="mt-3 rounded-xl border border-line bg-surface2 p-2 max-h-48 overflow-y-auto" data-testid="audience-picker">
          {(members||[]).length===0?<p className="text-xs text-mut p-2">No students have joined yet. Share the class code first, then come back to pick students.</p>
          :<><div className="flex gap-3 px-2 pb-1.5 text-[11px]"><button type="button" className="font-semibold text-violet hover:underline" onClick={()=>setPick(members.map(m=>m.student_id))}>Select all</button><button type="button" className="text-mut hover:text-ink" onClick={()=>setPick([])}>Clear</button><span className="ml-auto text-mut">{pick.length} selected</span></div>
            {members.map(m=><label key={m.student_id} className="flex items-center gap-2.5 px-2 py-1.5 rounded-lg hover:bg-surface cursor-pointer text-sm">
              <input type="checkbox" checked={pick.includes(m.student_id)} onChange={e=>setPick(p=>e.target.checked?[...p,m.student_id]:p.filter(x=>x!==m.student_id))} aria-label={'Give '+m.name+' access'}/>
              <span className="flex-1 truncate">{m.name}</span><span className="text-[11px] text-mut">{m.roll_number}</span></label>)}</>}</div>}
        <p className="text-[11px] text-mut mt-1.5">{aud==='all'?'Every student in the class sees all of this subject’s topics.':'Only the students you tick see this subject and all of its topics.'}</p></div>}
      <div role="group" aria-label="Color"><span className="block text-xs font-semibold text-mut mb-1.5">Color</span><div className="flex gap-2 flex-wrap">{COLORS8.map(c=><button type="button" key={c} onClick={()=>setF(x=>({...x,color:c}))} aria-label={c} className={cls('w-8 h-8 rounded-xl transition-transform focus-ring',f.color===c?'ring-2 ring-offset-2 ring-offset-surface scale-110':'hover:scale-110')} style={{background:PALETTE[c],'--tw-ring-color':PALETTE[c]}}/>)}</div></div>
    </div></Modal>;
}
function TopicModal({open,onClose,classId,subject,existing,count,onSaved}){
  const{toast}=useApp();const[f,setF]=useState({title:'',content:'',resources:[]});const[err,setErr]=useState({});const[busy,setBusy]=useState(false);
  useEffect(()=>{if(open){const res=existing?[...(existing.resources||[])]:[];
    if(existing&&existing.resource_url&&!res.some(r=>r.url===existing.resource_url))res.unshift({title:'Extra material',url:existing.resource_url});
    setF(existing?{title:existing.title,content:existing.content||'',resources:res}:{title:'',content:'',resources:[]});setErr({});}},[open,existing]);
  const setRes=(i,k,v)=>setF(x=>({...x,resources:x.resources.map((r,j)=>j===i?{...r,[k]:v}:r)}));
  const save=async()=>{const e={};if(!f.title.trim())e.title='Give the topic a title.';
    const links=f.resources.filter(r=>r.url.trim()||r.title.trim());
    if(links.some(r=>!safeUrl(r.url.trim())))e.url='Every document needs a full link starting with https://';
    if(Object.keys(e).length){setErr(e);return;}setBusy(true);
    try{const body={...f,resource_url:'',resources:links.map(r=>({title:(r.title.trim()||'Document').slice(0,80),url:safeUrl(r.url.trim())}))};
    if(existing)await Classroom.updateTopic(existing.id,body);else await Classroom.addTopic(classId,subject.id,body,count);toast(existing?'Topic updated.':'Topic published — your students can learn it now.','success');onSaved();onClose();}
    catch(ex){setErr({title:ex.detail||ex.message});}setBusy(false);};
  return <Modal open={open} onClose={onClose} width="max-w-2xl" title={(existing?'Edit topic':'New topic')+(subject?' · '+subject.name:'')} footer={<><Btn variant="ghost" onClick={onClose}>Cancel</Btn><Btn variant="p" icon="check" loading={busy} onClick={save}>{existing?'Save changes':'Publish topic'}</Btn></>}>
    <div className="space-y-4">
      <Field label="Topic title" error={err.title}><input className={cls('inp',err.title&&'inp-err')} value={f.title} maxLength={120} onChange={e=>setF(x=>({...x,title:e.target.value}))} placeholder="e.g. Newton’s laws of motion" autoFocus aria-label="Topic title"/></Field>
      <Field label="Lesson" hint="Write the lesson here. You can use # headings, - bullet lists, 1. numbered lists, **bold** and ``` code blocks. Students can also ask the AI about it.">
        <textarea className="inp min-h-[220px] font-mono text-[13px]" value={f.content} maxLength={60000} onChange={e=>setF(x=>({...x,content:e.target.value}))} placeholder={'# Newton’s first law\nAn object keeps its motion unless a force acts on it.\n- Inertia\n- Net force'} aria-label="Lesson text"/></Field>
      <div role="group" aria-label="Documents and links"><span className="block text-xs font-semibold text-mut mb-1.5">Documents and links (optional)</span>
        <div className="space-y-2">{f.resources.map((r,i)=><div key={i} className="flex gap-2 items-center" data-testid="res-row">
          <input className="inp w-40 shrink-0" maxLength={80} value={r.title} onChange={e=>setRes(i,'title',e.target.value)} placeholder="Name, e.g. Notes" aria-label={'Document name '+(i+1)}/>
          <input className={cls('inp flex-1 min-w-0',err.url&&'inp-err')} maxLength={450} value={r.url} onChange={e=>setRes(i,'url',e.target.value)} placeholder="https://…" aria-label={'Document link '+(i+1)}/>
          <IBtn icon="trash" label={'Remove document '+(i+1)} size={13} onClick={()=>setF(x=>({...x,resources:x.resources.filter((_,j)=>j!==i)}))}/></div>)}
          {f.resources.length<8&&<Btn size="sm" variant="s" icon="plus" onClick={()=>setF(x=>({...x,resources:[...x.resources,{title:'',url:''}]}))}>Add a document link</Btn>}</div>{err.url&&<span className="flex items-center gap-1 text-xs mt-1.5" style={{color:'var(--coral-t)'}}><Icon name="warn" size={12}/>{err.url}</span>}
        <span className="block text-[11px] text-mut mt-1.5">Documents are not stored in Taleem Nest. Keep them in Google Drive, OneDrive or Dropbox, set sharing to “anyone with the link can view”, and paste the link here.</span></div>
    </div></Modal>;
}
function ContentTab({cls:klass}){
  const{toast}=useApp();const ct=isCT(klass);
  const{data,loading,error,reload}=useAsync(async()=>{const[subjects,topics,progress,members,assign,qcount]=await Promise.all([Classroom.subjects(klass.id),Classroom.topics(klass.id),Classroom.progress(klass.id),Classroom.members(klass.id),Classroom.subjectStudents(klass.id),Classroom.questionCounts(klass.id)]);return{subjects,topics,progress,members,assign,qcount};},[klass.id]);
  const[subjModal,setSubjModal]=useState(null);const[quizFor,setQuizFor]=useState(null);const[topicModal,setTopicModal]=useState(null);const[confirm,setConfirm]=useState(null);const[preview,setPreview]=useState(null);
  if(loading&&!data)return <ListSkel/>;if(error)return <LoadError error={error} onRetry={reload}/>;
  const{subjects,topics,progress,members,assign,qcount}=data;
  const nameOf=(tid)=>((klass.staff||[]).find(x=>x.teacher_id===tid)||{}).name;
  const audienceOf=(sid)=>{const sub=subjects.find(x=>x.id===sid);return sub&&sub.audience==='selected'?assign.filter(a=>a.subject_id===sid).map(a=>a.student_id):members.map(m=>m.student_id);};
  const del=async()=>{const c=confirm;setConfirm(null);try{if(c.kind==='subject')await Classroom.deleteSubject(c.row.id);else await Classroom.deleteTopic(c.row.id);toast((c.kind==='subject'?'Subject':'Topic')+' deleted.','info');reload(true);}catch(e){toast(e.detail||e.message,'error');}};
  const order=[...subjects].sort((a,b)=>(teaches(b,klass)?1:0)-(teaches(a,klass)?1:0));
  return <div className="space-y-4">
    <div className="flex items-center justify-between gap-3 flex-wrap"><p className="text-sm text-mut">{ct?'You can add subjects and choose who teaches each one. ':''}Topics you publish appear for your students automatically.</p>
      <Btn variant="p" icon="plus" onClick={()=>setSubjModal({})}>Add subject</Btn></div>
    {subjects.length===0?<div className="card"><Empty icon="book" title="No subjects yet" body="Add a subject (like “Mathematics”), then add topics with your lessons." cta="Add a subject" onCta={()=>setSubjModal({})}/></div>
    :order.map(s=>{const ts=topics.filter(t=>t.subject_id===s.id);const mine=teaches(s,klass);const who=s.teacher_id?nameOf(s.teacher_id)||'Another teacher':null;
      return <div key={s.id} className={cls('card p-4 sm:p-5',!mine&&'opacity-90')} data-testid="subject-card">
      <div className="flex items-start gap-3 flex-wrap">
        <span className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0" style={{background:hexA(colorOf(s.color),0.16),color:colorOf(s.color)}}><Icon name="book" size={18}/></span>
        <div className="min-w-0 flex-1"><h3 className="font-display font-semibold">{s.name}</h3>{s.description&&<p className="text-xs text-mut">{s.description}</p>}
          <p className="text-[11px] text-mut mt-0.5 flex items-center gap-2 flex-wrap">{ts.length} topic{ts.length===1?'':'s'}
            <span data-testid="teacher-badge">{s.teacher_id===store.uid?<Chip color="violet" className="!text-[10px]">You teach this</Chip>:who?<Chip color="sky" className="!text-[10px]">Taught by {who}</Chip>:<Chip color="amber" className="!text-[10px]">{ct?'No subject teacher — you look after it':'No subject teacher yet'}</Chip>}</span>
            {mine&&<span data-testid="aud-badge">{s.audience==='selected'?<Chip color="amber" className="!text-[10px]">{audienceOf(s.id).length} selected student{audienceOf(s.id).length===1?'':'s'}</Chip>:<Chip color="cyan" className="!text-[10px]">Whole class</Chip>}</span>}</p></div>
        {mine&&<Btn size="sm" variant="s" icon="plus" onClick={()=>setTopicModal({subject:s,count:ts.length})}>Add topic</Btn>}
        {(mine||ct)&&<IBtn icon="pencil" label={'Edit '+s.name} size={14} onClick={()=>setSubjModal({existing:s})}/>}
        {(mine||ct)&&<IBtn icon="trash" label={'Delete '+s.name} size={14} onClick={()=>setConfirm({kind:'subject',row:s})}/>}</div>
      {ts.length>0&&<div className="mt-3 space-y-1.5">{ts.map(t=>{const aud=audienceOf(s.id);const done=progress.filter(p=>p.topic_id===t.id&&aud.includes(p.student_id)).length;
        return <div key={t.id} className="flex items-center gap-2 px-3 py-2 rounded-xl bg-surface2 border border-line text-sm" data-testid="topic-row">
          <button type="button" className="min-w-0 flex-1 text-left font-medium truncate hover:text-violet" onClick={()=>setPreview(t)}>{t.title}</button>
          {mine?<><span className="text-[11px] text-mut shrink-0" title="Students who marked it learned" data-testid="learned">{done}/{aud.length} learned</span>
            <button type="button" className="text-[11px] font-semibold text-violet hover:underline shrink-0" onClick={()=>setQuizFor(t)} aria-label={'Quiz for '+t.title} data-testid="quiz-btn">Quiz ({qcount[t.id]||0})</button>
            <IBtn icon="pencil" label={'Edit '+t.title} size={13} onClick={()=>setTopicModal({subject:s,existing:t,count:ts.length})}/><IBtn icon="trash" label={'Delete '+t.title} size={13} onClick={()=>setConfirm({kind:'topic',row:t})}/></>
          :<span className="text-[11px] text-mut shrink-0 flex items-center gap-1"><Icon name="lock" size={11}/>progress visible to its teacher</span>}</div>;})}</div>}
    </div>;})}
    <SubjectModal open={!!subjModal} onClose={()=>setSubjModal(null)} klass={klass} existing={subjModal&&subjModal.existing} count={subjects.length} members={members} assigned={subjModal&&subjModal.existing?assign.filter(a=>a.subject_id===subjModal.existing.id).map(a=>a.student_id):[]} onSaved={()=>reload(true)}/>
    <TopicModal open={!!topicModal} onClose={()=>setTopicModal(null)} classId={klass.id} subject={topicModal&&topicModal.subject} existing={topicModal&&topicModal.existing} count={topicModal?topicModal.count:0} onSaved={()=>reload(true)}/>
    {quizFor&&<QuestionEditor open onClose={()=>setQuizFor(null)} title={'Quiz · '+quizFor.title} explain onChanged={()=>reload(true)}
      note="Students who score 70% or more count the topic as learned. If you add no questions, a student’s own AI can make a quiz from your lesson."
      load={()=>Classroom.questions(quizFor.id)} save={(q,pos)=>Classroom.saveQuestion(klass.id,quizFor.id,q,pos)} remove={Classroom.deleteQuestion}/>}
    <Modal open={!!confirm} onClose={()=>setConfirm(null)} title={confirm&&confirm.kind==='subject'?'Delete this subject?':'Delete this topic?'} footer={<><Btn variant="ghost" onClick={()=>setConfirm(null)}>Cancel</Btn><Btn variant="danger" icon="trash" onClick={del}>Delete</Btn></>}>
      <p className="text-sm text-mut">“{confirm&&(confirm.row.name||confirm.row.title)}” will disappear for all students{confirm&&confirm.kind==='subject'?', together with all of its topics':''}. This cannot be undone.</p></Modal>
    <Modal open={!!preview} onClose={()=>setPreview(null)} width="max-w-2xl" title={preview?preview.title:''} footer={<Btn variant="s" onClick={()=>setPreview(null)}>Close</Btn>}>
      <p className="text-[11px] text-mut mb-2">This is what students see.</p>{preview&&<RichText text={preview.content}/>}</Modal>
  </div>;
}

/* ---------- who studies what (enrollment) ---------- */
// Rows are students, columns are the subjects I teach. A ticked box means the student can see that subject.
function EnrollmentTab({cls:klass}){
  const{toast}=useApp();
  const{data,loading,error,reload}=useAsync(async()=>{const[members,subjects,assign]=await Promise.all([Classroom.members(klass.id),Classroom.subjects(klass.id),Classroom.subjectStudents(klass.id)]);return{members,subjects,assign};},[klass.id]);
  const[busy,setBusy]=useState('');
  if(loading&&!data)return <ListSkel/>;if(error)return <LoadError error={error} onRetry={reload}/>;
  const{members,subjects,assign}=data;const cols=subjects.filter(x=>teaches(x,klass));
  const enrolled=(s,sid)=>s.audience!=='selected'||assign.some(a=>a.subject_id===s.id&&a.student_id===sid);
  const ids=(s)=>members.filter(m=>enrolled(s,m.student_id)).map(m=>m.student_id);
  const save=async(s,audience,list,key)=>{setBusy(key);try{await Classroom.setAudience(s.id,klass.id,audience,list);await reload(true);}catch(e){toast(e.detail||e.message,'error');}setBusy('');};
  const toggle=(s,m)=>{const cur=ids(s);const next=cur.includes(m.student_id)?cur.filter(x=>x!==m.student_id):[...cur,m.student_id];save(s,'selected',next,s.id+m.student_id);};
  if(!members.length)return <div className="card p-6 text-center text-sm text-mut">No students in this class yet. Add them in the Students tab first, then choose here who studies which subject.</div>;
  if(!cols.length)return <div className="card p-6 text-center text-sm text-mut">You don’t teach a subject in this class yet. Subjects are added in <b>Subjects &amp; topics</b>; each subject’s own teacher chooses who studies it.</div>;
  return <div className="space-y-3" data-testid="enrollment">
    <p className="text-sm text-mut">Tick who studies each subject. A subject set to <b>Whole class</b> is open to everyone; change one box and it becomes <b>Selected students</b>. Only students who are ticked see that subject, and only they count in its progress and attendance.</p>
    <div className="card overflow-x-auto"><table className="w-full text-sm" style={{minWidth:Math.max(420,220+cols.length*130)}}>
      <thead><tr className="text-left border-b border-line align-bottom">
        <th className="px-4 py-3 text-[11px] uppercase tracking-wider text-mut">Student</th>
        {cols.map(s=><th key={s.id} className="px-3 py-3 text-center"><div className="font-semibold text-sm truncate max-w-[140px] mx-auto">{s.name}</div>
          <div className="text-[10px] text-mut font-normal mb-1.5" data-testid="enroll-count">{s.audience==='selected'?ids(s).length+' of '+members.length:'Whole class'}</div>
          <div className="flex gap-1 justify-center">
            <button type="button" className="text-[10px] font-semibold text-violet hover:underline disabled:opacity-40" disabled={!!busy||s.audience!=='selected'} onClick={()=>save(s,'all',[],'all'+s.id)} aria-label={'Open '+s.name+' to the whole class'}>Everyone</button>
            <span className="text-mut text-[10px]">·</span>
            <button type="button" className="text-[10px] font-semibold text-violet hover:underline disabled:opacity-40" disabled={!!busy} onClick={()=>save(s,'selected',[],'none'+s.id)} aria-label={'Remove everyone from '+s.name}>Nobody</button></div></th>)}</tr></thead>
      <tbody>{members.map(m=><tr key={m.student_id} className="border-b border-line last:border-0" data-testid="enroll-row">
        <td className="px-4 py-2.5"><span className="font-medium">{m.name}</span>{m.roll_number&&<span className="text-[11px] text-mut ml-2">{m.roll_number}</span>}</td>
        {cols.map(s=><td key={s.id} className="px-3 py-2.5 text-center"><input type="checkbox" className="w-4 h-4 accent-[#0D8576] cursor-pointer" checked={enrolled(s,m.student_id)} disabled={busy===s.id+m.student_id}
          onChange={()=>toggle(s,m)} aria-label={m.name+' studies '+s.name}/></td>)}</tr>)}</tbody></table></div>
  </div>;
}

/* ---------- one student in detail (only the subjects I teach) ---------- */
function StudentDetail({m,klass,subjects,topics,progress,sessions,records,assign,quizzes,tests,tattempts,onClose}){
  const ct=isCT(klass);const target=getTarget();
  const mine=subjects.filter(x=>teaches(x,klass)&&(x.audience!=='selected'||assign.some(a=>a.subject_id===x.id&&a.student_id===m.student_id)));
  const doneAt=Object.fromEntries(progress.filter(p=>p.student_id===m.student_id).map(p=>[p.topic_id,p.done_at]));
  const bestQ=(tid)=>{const a=quizzes.filter(x=>x.topic_id===tid&&x.student_id===m.student_id);return a.length?{best:Math.max(...a.map(x=>x.score)),n:a.length}:null;};
  const recFor=(pred)=>sessions.filter(pred).map(s=>({s,r:records.find(r=>r.session_id===s.id&&r.student_id===m.student_id)})).filter(x=>x.r);
  const AttLine=({rows})=>{const st=attendanceStats(rows.map(x=>x.r.status));if(!st.total)return <span className="text-[11px] text-mut">No attendance marked yet</span>;
    const absent=rows.filter(x=>x.r.status==='absent').slice(0,4);
    return <span className="text-[11px] flex items-center gap-2 flex-wrap"><b style={{color:pctColor(st.pct,target)}}>{st.pct==null?'—':st.pct+'%'}</b><span className="text-mut">P {st.present} · A {st.absent} · L {st.leave}</span>
      {absent.length>0&&<span className="text-mut">Absent: {absent.map(x=>fmtDateFull(x.s.session_date)).join(', ')}</span>}</span>;};
  return <Modal open onClose={onClose} width="max-w-2xl" title={m.name+(m.roll_number?' · '+m.roll_number:'')} footer={<Btn variant="s" onClick={onClose}>Close</Btn>}>
    <div className="space-y-5" data-testid="student-detail">
      <p className="text-[11px] text-mut flex items-center gap-1.5"><Icon name="lock" size={11}/>You see only the subjects you teach.</p>
      {ct&&<div className="rounded-xl border border-line p-3"><div className="text-xs font-bold uppercase tracking-wider text-mut mb-1">Whole-day attendance</div><AttLine rows={recFor(s=>!s.subject_id)}/></div>}
      {mine.length===0?<p className="text-sm text-mut">This student is not enrolled in any subject you teach. Use the “Who studies what” tab to enroll them.</p>:mine.map(s=>{const ts=topics.filter(t=>t.subject_id===s.id);const done=ts.filter(t=>doneAt[t.id]).length;const col=colorOf(s.color);
        return <div key={s.id} className="rounded-xl border border-line p-3" data-testid="detail-subject">
          <div className="flex items-center gap-2 mb-2"><span className="w-2.5 h-6 rounded-full" style={{background:col}}/><span className="font-display font-semibold">{s.name}</span><span className="text-xs text-mut ml-auto">{done} of {ts.length} topics learned</span></div>
          <div className="h-1.5 rounded-full bg-surface2 overflow-hidden mb-2"><div className="h-full rounded-full" style={{width:(ts.length?Math.round(done/ts.length*100):0)+'%',background:col}}/></div>
          <div className="space-y-1 mb-2">{ts.length===0?<p className="text-xs text-mut">No topics yet.</p>:ts.map(t=><div key={t.id} className="flex items-center gap-2 text-sm" data-testid="detail-topic">
            <Icon name={doneAt[t.id]?'checkCircle':'dot'} size={14} style={{color:doneAt[t.id]?'var(--mint-t)':'var(--muted)'}}/><span className={cls('flex-1 truncate',!doneAt[t.id]&&'text-mut')}>{t.title}</span>
            {(()=>{const q=bestQ(t.id);return q?<span className={cls('text-[11px] font-semibold shrink-0',q.best>=70?'text-mint':'text-amber')} data-testid="detail-quiz" title={q.n+' quiz attempt'+(q.n===1?'':'s')}>Quiz best {q.best}%</span>:null;})()}
            <span className="text-[11px] text-mut shrink-0">{doneAt[t.id]?'Learned '+fmtRel(doneAt[t.id]):'Not learned yet'}</span></div>)}</div>
          {(()=>{const ts2=tests.filter(x=>x.subject_id===s.id);return ts2.length?<div className="mb-2 space-y-0.5" data-testid="detail-tests">{ts2.map(x=>{const a=tattempts.find(y=>y.test_id===x.id&&y.student_id===m.student_id);
            return <div key={x.id} className="flex items-center gap-2 text-xs"><Icon name="timer" size={12} className="text-mut"/><span className="flex-1 truncate">{x.title}</span>
              <span className="text-mut">{a&&a.submitted_at?a.correct+'/'+a.total+' ('+Math.round(a.correct*100/a.total)+'%)':a?'Did not finish':Date.now()>new Date(x.closes_at).getTime()?'Missed':'Not taken yet'}</span></div>;})}</div>:null;})()}
          <AttLine rows={recFor(x=>x.subject_id===s.id)}/></div>;})}
    </div></Modal>;
}

/* ---------- students ---------- */
function StudentsTab({cls:klass}){
  const{toast}=useApp();const ct=isCT(klass);
  const{data,loading,error,reload}=useAsync(async()=>{const[members,topics,progress,sessions,records,subjects,assign,quizzes,tests,tattempts]=await Promise.all([Classroom.members(klass.id),Classroom.topics(klass.id),Classroom.progress(klass.id),Classroom.sessions(klass.id),Classroom.records(klass.id),Classroom.subjects(klass.id),Classroom.subjectStudents(klass.id),Classroom.quizAttempts(klass.id),Classroom.tests(klass.id),Classroom.testAttempts(klass.id)]);return{members,topics,progress,sessions,records,subjects,assign,quizzes,tests,tattempts};},[klass.id]);
  const[rem,setRem]=useState(null);const[detail,setDetail]=useState(null);const target=getTarget();
  if(loading&&!data)return <ListSkel/>;if(error)return <LoadError error={error} onRetry={reload}/>;
  const{members,topics,progress,sessions,records,subjects,assign,quizzes,tests,tattempts}=data;
  const myS=subjects.filter(x=>teaches(x,klass));
  // Topics of the subjects I teach that this student can see.
  const myTopics=(sid)=>{const open=new Set(myS.filter(x=>x.audience!=='selected'||assign.some(a=>a.subject_id===x.id&&a.student_id===sid)).map(x=>x.id));return topics.filter(t=>open.has(t.subject_id));};
  const removeIt=async()=>{const m=rem;setRem(null);try{await Classroom.removeMember(klass.id,m.student_id);toast(m.name+' was removed from the class.','info');reload(true);}catch(e){toast(e.detail||e.message,'error');}};
  const saveRoll=async(m,v)=>{if(v===m.roll_number)return;try{await Classroom.setRoll(klass.id,m.student_id,v);reload(true);}catch(e){toast(e.detail||e.message,'error');}};
  return <div className="space-y-4">
    {ct&&<AddStudentsBar klass={klass} memberIds={members.map(m=>m.student_id)} onDone={()=>reload(true)}/>}
    {!members.length?<div className="card p-6 text-center"><Icon name="user" size={26} className="text-violet mx-auto mb-3"/><h3 className="font-display font-semibold mb-1">No students yet</h3>
      <p className="text-sm text-mut">{ct?'Add them above, or share the class code.':'The class teacher adds students to this class.'}</p></div>
    :<div className="card overflow-x-auto"><table className="w-full text-sm min-w-[600px]">
      <thead><tr className="text-left text-[11px] uppercase tracking-wider text-mut border-b border-line"><th className="px-4 py-3">Roll no.</th><th className="px-4 py-3">Student</th><th className="px-4 py-3">Joined</th>
        <th className="px-4 py-3" title="Only the subjects you teach">Learned in your subjects</th><th className="px-4 py-3" title={ct?'Whole-day attendance and your subjects':'Attendance in your subjects'}>Attendance{ct?'':' (your subjects)'}</th>{ct&&<th className="px-2 py-3"/>}</tr></thead>
      <tbody>{members.map(m=>{const vt=myTopics(m.student_id);const vtIds=new Set(vt.map(t=>t.id));const done=progress.filter(p=>p.student_id===m.student_id&&vtIds.has(p.topic_id)).length;const st=attendanceStats(records.filter(r=>r.student_id===m.student_id).map(r=>r.status));
        return <tr key={m.student_id} className="border-b border-line last:border-0" data-testid="student-row">
          <td className="px-4 py-2.5">{ct?<input className="inp !py-1 !text-xs w-24" defaultValue={m.roll_number} placeholder="—" aria-label={'Roll number for '+m.name} onBlur={e=>saveRoll(m,e.target.value.trim())}/>:<span className="text-xs text-mut">{m.roll_number||'—'}</span>}</td>
          <td className="px-4 py-2.5 font-medium"><button type="button" className="text-left hover:text-violet hover:underline focus-ring rounded" onClick={()=>setDetail(m)} aria-label={'See details for '+m.name} data-testid="student-name">{m.name}</button></td><td className="px-4 py-2.5 text-mut text-xs">{fmtRel(m.joined_at)}</td>
          <td className="px-4 py-2.5 text-xs">{myS.length?done+'/'+vt.length:'—'}</td>
          <td className="px-4 py-2.5 text-xs font-semibold" style={{color:pctColor(st.pct,target)}}>{st.pct==null?'—':st.pct+'%'}</td>
          {ct&&<td className="px-2 py-2.5"><IBtn icon="trash" label={'Remove '+m.name} size={14} onClick={()=>setRem(m)}/></td>}</tr>;})}</tbody></table>
      <p className="text-[11px] text-mut px-4 py-2 border-t border-line flex items-center gap-1.5"><Icon name="lock" size={11}/>You see progress and attendance only for what you teach. Other subjects belong to their own teachers.</p></div>}
    {detail&&<StudentDetail m={detail} klass={klass} subjects={subjects} topics={topics} progress={progress} sessions={sessions} records={records} assign={assign} quizzes={quizzes} tests={tests} tattempts={tattempts} onClose={()=>setDetail(null)}/>}
    <Modal open={!!rem} onClose={()=>setRem(null)} title="Remove this student?" footer={<><Btn variant="ghost" onClick={()=>setRem(null)}>Cancel</Btn><Btn variant="danger" icon="trash" onClick={removeIt}>Remove</Btn></>}>
      <p className="text-sm text-mut">{rem&&rem.name} will leave this class and lose access to its subjects. Their attendance marks for this class are deleted too.</p></Modal>
  </div>;
}

/* ---------- attendance ---------- */
function AttendanceTab({cls:klass}){
  const{toast}=useApp();
  const{data,loading,error,reload}=useAsync(async()=>{const[members,subjects,sessions,records,assign]=await Promise.all([Classroom.members(klass.id),Classroom.subjects(klass.id),Classroom.sessions(klass.id),Classroom.records(klass.id),Classroom.subjectStudents(klass.id)]);return{members,subjects,sessions,records,assign};},[klass.id]);
  const ct=isCT(klass);
  const[date,setDate]=useState(dayKey(new Date()));const[subject,setSubject]=useState(null);const[marks,setMarks]=useState({});const[note,setNote]=useState('');const[busy,setBusy]=useState(false);const[dirty,setDirty]=useState(false);
  const options=useMemo(()=>data?[...(ct?[{id:'',name:'Whole day'}]:[]),...data.subjects.filter(x=>teaches(x,klass)).map(x=>({id:x.id,name:x.name}))]:[],[data]);
  useEffect(()=>{if(subject===null&&options.length)setSubject(options[0].id);},[options]);
  const existing=useMemo(()=>data&&subject!==null?data.sessions.find(s=>s.session_date===date&&(s.subject_id||'')===subject):null,[data,date,subject]);
  useEffect(()=>{if(!data)return;const m={};if(existing)data.records.filter(r=>r.session_id===existing.id).forEach(r=>{m[r.student_id]=r.status;});setMarks(m);setNote(existing?existing.note||'':'');setDirty(false);},[data,existing]);
  if(loading&&!data)return <ListSkel/>;if(error)return <LoadError error={error} onRetry={reload}/>;
  const{subjects,sessions,records,assign}=data;
  const subj=subjects.find(x=>x.id===subject);
  const members=subj&&subj.audience==='selected'?data.members.filter(m=>assign.some(a=>a.subject_id===subj.id&&a.student_id===m.student_id)):data.members;
  if(!data.members.length)return <div className="card p-6 text-center text-sm text-mut">Attendance needs students. They appear here once they are in the class.</div>;
  if(!options.length)return <div className="card p-6 text-center text-sm text-mut">You don’t take attendance in this class yet. The class teacher takes the daily attendance; a subject’s teacher takes attendance for that subject.</div>;
  const setMark=(id,st)=>{setMarks(m=>({...m,[id]:m[id]===st?undefined:st}));setDirty(true);};
  const allPresent=()=>{const m={};members.forEach(x=>{m[x.student_id]='present';});setMarks(m);setDirty(true);};
  const unmarked=members.filter(m=>!marks[m.student_id]).length;
  const save=async()=>{setBusy(true);try{await Classroom.saveAttendance(klass.id,date,subject||null,marks,note);toast('Attendance saved for '+fmtDateFull(date)+'.','success');Sound.play&&Sound.play('tick');await reload(true);}catch(e){toast(e.detail||e.message,'error');}setBusy(false);};
  const delSession=async(s)=>{try{await Classroom.deleteSession(s.id);toast('That day was deleted.','info');reload(true);}catch(e){toast(e.detail||e.message,'error');}};
  const subjName=(id)=>id?(subjects.find(s=>s.id===id)||{}).name||'Subject':'Whole day';
  return <div className="space-y-5">
    <div className="card p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap gap-3 items-end">
        <Field label="Date"><input type="date" className="inp" value={date} max={dayKey(new Date(Date.now()+86400000))} onChange={e=>e.target.value&&setDate(e.target.value)} aria-label="Attendance date"/></Field>
        <Field label="For"><select className="inp" value={subject||''} onChange={e=>setSubject(e.target.value)} aria-label="Attendance for">{options.map(o=><option key={o.id} value={o.id}>{o.name}</option>)}</select></Field>
        <div className="flex-1"/><Btn size="sm" variant="s" icon="checkCircle" onClick={allPresent}>Mark everyone present</Btn></div>
      {subj&&subj.audience==='selected'&&<p className="text-xs text-mut flex items-center gap-1.5"><Icon name="info" size={12}/>This subject is only for selected students, so only they are listed.</p>}
      {existing&&<p className="text-xs text-mut flex items-center gap-1.5"><Icon name="info" size={12}/>Attendance for this day was already saved. Changes will update it.</p>}
      <div className="divide-y divide-line border border-line rounded-xl overflow-hidden">{members.map(m=><div key={m.student_id} className="flex items-center gap-3 px-3 py-2.5 flex-wrap" data-testid="att-row">
        <span className="text-xs text-mut w-14 shrink-0 truncate">{m.roll_number||'—'}</span><span className="text-sm font-medium flex-1 min-w-[120px] truncate">{m.name}</span>
        <div className="flex gap-1" role="group" aria-label={'Attendance for '+m.name}>{Object.entries(STATUS).map(([k,v])=>{const on=marks[m.student_id]===k;
          return <button type="button" key={k} aria-pressed={on} aria-label={v.label+' — '+m.name} onClick={()=>setMark(m.student_id,k)} className="px-3 py-1.5 rounded-lg text-xs font-bold border transition-all focus-ring" style={on?{background:PALETTE[v.color],color:'#0C1413',borderColor:PALETTE[v.color]}:{borderColor:'var(--line)',color:'var(--muted)'}}>{v.short}</button>;})}</div></div>)}</div>
      <Field label="Note (optional)"><input className="inp" value={note} maxLength={200} onChange={e=>{setNote(e.target.value);setDirty(true);}} placeholder="e.g. Lab session" aria-label="Attendance note"/></Field>
      <div className="flex items-center gap-3 flex-wrap"><Btn variant="p" icon="save" loading={busy} onClick={save} disabled={!dirty&&!!existing}>Save attendance</Btn>
        {unmarked>0&&<span className="text-xs" style={{color:'var(--amber-t)'}}>{unmarked} student{unmarked===1?'':'s'} not marked (they will be left out)</span>}</div>
    </div>
    {sessions.length>0&&<div className="card p-4 sm:p-5"><h3 className="font-display font-semibold mb-3">Saved days</h3><div className="space-y-1.5">{sessions.slice(0,15).map(s=>{const st=attendanceStats(records.filter(r=>r.session_id===s.id).map(r=>r.status));
      return <div key={s.id} className="flex items-center gap-3 px-3 py-2 rounded-xl bg-surface2 border border-line text-sm flex-wrap">
        <button type="button" className="font-semibold hover:text-violet" onClick={()=>{setDate(s.session_date);setSubject(s.subject_id||'');}}>{fmtDateFull(s.session_date)}</button>
        <span className="text-xs text-mut">{subjName(s.subject_id)}</span><span className="flex-1"/>
        <Chip color="mint">{st.present} P</Chip><Chip color="coral">{st.absent} A</Chip><Chip color="amber">{st.leave} L</Chip>
        <IBtn icon="trash" label={'Delete '+s.session_date} size={13} onClick={()=>delSession(s)}/></div>;})}</div></div>}
  </div>;
}

/* ---------- report ---------- */
function ReportTab({cls:klass}){
  const{toast}=useApp();
  const{data,loading,error,reload}=useAsync(async()=>{const[members,subjects,sessions,records]=await Promise.all([Classroom.members(klass.id),Classroom.subjects(klass.id),Classroom.sessions(klass.id),Classroom.records(klass.id)]);return{members,subjects,sessions,records};},[klass.id]);
  const[from,setFrom]=useState('');const[to,setTo]=useState('');const[subject,setSubject]=useState('all');const[target,setTarget]=useState(getTarget());
  if(loading&&!data)return <ListSkel/>;if(error)return <LoadError error={error} onRetry={reload}/>;
  const{members,subjects,sessions,records}=data;
  const ids=new Set(sessions.filter(s=>(!from||s.session_date>=from)&&(!to||s.session_date<=to)&&(subject==='all'||(s.subject_id||'')===(subject==='none'?'':subject))).map(s=>s.id));
  const rows=members.map(m=>({m,st:attendanceStats(records.filter(r=>r.student_id===m.student_id&&ids.has(r.session_id)).map(r=>r.status))}));
  const withPct=rows.filter(r=>r.st.pct!=null);const avg=withPct.length?Math.round(withPct.reduce((a,r)=>a+r.st.pct,0)/withPct.length*10)/10:null;
  const setT=(v)=>{const n=Math.max(1,Math.min(100,parseInt(v,10)||75));setTarget(n);try{localStorage.setItem(ATT_TARGET_KEY,String(n));}catch(_){}};
  const exportCsv=()=>{const csv=buildCSV(['Roll number','Student','Present','Absent','Leave','Days','Attendance %'],rows.map(r=>[r.m.roll_number,r.m.name,r.st.present,r.st.absent,r.st.leave,r.st.total,r.st.pct==null?'':r.st.pct]));
    download((klass.name||'class').replace(/[^A-Za-z0-9 _-]/g,'')+' attendance.csv','﻿'+csv+'\n','text/csv');toast('Report downloaded — open it in Excel or Google Sheets.','success');};
  return <div className="space-y-4">
    <div className="card p-4 flex flex-wrap gap-3 items-end">
      <Field label="From"><input type="date" className="inp" value={from} onChange={e=>setFrom(e.target.value)} aria-label="From date"/></Field>
      <Field label="To"><input type="date" className="inp" value={to} onChange={e=>setTo(e.target.value)} aria-label="To date"/></Field>
      <Field label="Subject"><select className="inp" value={subject} onChange={e=>setSubject(e.target.value)} aria-label="Report subject"><option value="all">All I can see</option>{isCT(klass)&&<option value="none">Whole day only</option>}{subjects.filter(x=>teaches(x,klass)).map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></Field>
      <Field label="Target %"><input type="number" className="inp w-24" min={1} max={100} value={target} onChange={e=>setT(e.target.value)} aria-label="Attendance target percent"/></Field>
      <div className="flex-1"/><Btn variant="s" icon="download" onClick={exportCsv} disabled={!members.length}>Download spreadsheet</Btn></div>
    <div className="flex gap-2 flex-wrap text-xs"><Chip color="violet">{ids.size} day{ids.size===1?'':'s'} counted</Chip>{avg!=null&&<Chip color={avg>=target?'mint':'amber'}>Class average {avg}%</Chip>}<span className="text-mut self-center">Leave is not counted against a student.</span></div>
    {!members.length?<div className="card p-6 text-center text-sm text-mut">No students yet.</div>
    :<div className="card overflow-x-auto"><table className="w-full text-sm min-w-[520px]"><thead><tr className="text-left text-[11px] uppercase tracking-wider text-mut border-b border-line"><th className="px-4 py-3">Roll no.</th><th className="px-4 py-3">Student</th><th className="px-4 py-3">Present</th><th className="px-4 py-3">Absent</th><th className="px-4 py-3">Leave</th><th className="px-4 py-3">Attendance</th></tr></thead>
      <tbody>{rows.map(({m,st})=><tr key={m.student_id} className="border-b border-line last:border-0" data-testid="report-row"><td className="px-4 py-2.5 text-xs text-mut">{m.roll_number||'—'}</td><td className="px-4 py-2.5 font-medium">{m.name}</td>
        <td className="px-4 py-2.5">{st.present}</td><td className="px-4 py-2.5">{st.absent}</td><td className="px-4 py-2.5">{st.leave}</td>
        <td className="px-4 py-2.5 font-semibold" style={{color:pctColor(st.pct,target)}}>{st.pct==null?'—':st.pct+'%'}</td></tr>)}</tbody></table></div>}
  </div>;
}

/* ---------- one class (tabs) ---------- */
function TeacherClass(){
  const{route,nav,toast}=useApp();const id=queryId(route);
  const{data:klass,loading,error,reload}=useAsync(()=>id?Classroom.getClass(id):Promise.reject({detail:'No class selected.'}),[id]);
  const[tab,setTab]=useState('content');const[edit,setEdit]=useState(false);const[del,setDel]=useState(false);const[busy,setBusy]=useState(false);
  if(loading&&!klass)return <ListSkel/>;
  const ct=klass&&isCT(klass);if(error||!klass)return <div><Btn variant="ghost" icon="arrowR" className="mb-3" onClick={()=>nav('/app/classes')}>Back to classes</Btn><LoadError error={error||'Class not found.'}/></div>;
  const regen=async()=>{setBusy(true);try{await Classroom.regenerateCode(klass.id);toast('New code created. The old code no longer works.','success');await reload(true);}catch(e){toast(e.detail||e.message,'error');}setBusy(false);};
  const remove=async()=>{setBusy(true);try{await Classroom.deleteClass(klass.id);toast('Class deleted.','info');nav('/app/classes');}catch(e){toast(e.detail||e.message,'error');setBusy(false);setDel(false);}};
  return <div>
    <button className="text-xs text-mut hover:text-ink mb-2 flex items-center gap-1" onClick={()=>nav('/app/classes')}><Icon name="arrowR" size={11} style={{transform:'rotate(180deg)'}}/>All classes</button>
    <PageHead title={klass.name+(klass.section?' · '+klass.section:'')} sub={[klass.teacher_name?'Class teacher: '+(klass.teacher_id===store.uid?'you':klass.teacher_name):'No class teacher yet',klass.academic_year].filter(Boolean).join(' · ')}
      actions={ct?<><CodeBadge code={klass.join_code}/><Btn size="sm" variant="ghost" icon="refresh" loading={busy} onClick={regen}>New code</Btn><IBtn icon="pencil" label="Edit class" onClick={()=>setEdit(true)}/><IBtn icon="trash" label="Delete class" onClick={()=>setDel(true)}/></>:<PartChip part={klass.my_part}/>}/>
    <div className="mb-5 overflow-x-auto"><Seg options={[{value:'content',label:'Subjects & topics',icon:'book'},{value:'students',label:'Students',icon:'user'},{value:'enroll',label:'Who studies what',icon:'layers'},{value:'teachers',label:'Teachers',icon:'library'},{value:'timetable',label:'Timetable',icon:'calendar'},{value:'assign',label:'Assignments',icon:'list'},{value:'tests',label:'Tests',icon:'timer'},{value:'attendance',label:'Attendance',icon:'checkCircle'},{value:'report',label:'Report',icon:'bars'}]} value={tab} onChange={setTab}/></div>
    {tab==='content'&&<ContentTab cls={klass}/>}{tab==='students'&&<StudentsTab cls={klass}/>}{tab==='enroll'&&<EnrollmentTab cls={klass}/>}{tab==='teachers'&&<StaffPanel klass={klass} canManage={ct} onChange={()=>reload(true)}/>}{tab==='timetable'&&<TimetableTab cls={klass} canEdit={ct}/>}{tab==='assign'&&<AssignmentsTab cls={klass}/>}{tab==='tests'&&<TestsTab cls={klass}/>}{tab==='attendance'&&<AttendanceTab cls={klass}/>}{tab==='report'&&<ReportTab cls={klass}/>}
    <ClassModal open={edit} onClose={()=>setEdit(false)} existing={klass} onSaved={()=>reload(true)}/>
    <Modal open={del} onClose={()=>setDel(false)} title="Delete this class?" footer={<><Btn variant="ghost" onClick={()=>setDel(false)}>Cancel</Btn><Btn variant="danger" icon="trash" loading={busy} onClick={remove}>Delete class</Btn></>}>
      <p className="text-sm text-mut">“{klass.name}” and everything in it (subjects, topics, students’ membership and all attendance) will be deleted for good. Students will lose access immediately.</p></Modal>
  </div>;
}

/* ---------- teacher profile & settings ---------- */
function TeacherProfile(){
  const{profile,toast,session}=useApp();const[f,setF]=useState(null);const[busy,setBusy]=useState(false);
  useEffect(()=>{if(profile&&!f)setF({name:profile.name||'',university:profile.university||''});},[profile]);
  if(!f)return <ListSkel n={2}/>;
  const save=async()=>{if(!f.name.trim()){toast('Name cannot be empty.','error');return;}setBusy(true);
    try{store.update('profiles',profile.id,{name:f.name.trim(),university:f.university.trim()});
      const{error}=await store.sb.from('accounts').update({display_name:f.name.trim().slice(0,80),institution:f.university.trim().slice(0,120)}).eq('id',store.uid);if(error)throw error;
      toast('Profile saved. Your students see your new name.','success');}catch(e){toast('Could not save: '+(e.message||'error'),'error');}setBusy(false);};
  return <div className="max-w-xl"><PageHead title="Profile" sub={session&&session.email}/>
    <div className="card p-5 space-y-4"><Chip color="violet"><Icon name="cap" size={11}/>Teacher account</Chip>
      <Field label="Your name (students see this)"><input className="inp" value={f.name} maxLength={80} onChange={e=>setF(x=>({...x,name:e.target.value}))} aria-label="Your name"/></Field>
      <Field label="School / university"><input className="inp" value={f.university} maxLength={120} onChange={e=>setF(x=>({...x,university:e.target.value}))} aria-label="Institution"/></Field>
      <Btn variant="p" icon="check" loading={busy} onClick={save}>Save profile</Btn></div></div>;
}
function TeacherSettings(){
  const{settings,updateSettings,signOut,session,role}=useApp();
  return <div className="max-w-3xl"><PageHead title="Settings" sub={role==='school'?'School account':'Teacher account'}/>
    <SettingsSection icon="sun" title="Appearance">
      <Seg options={[{value:'dark',label:'Dark',icon:'moon'},{value:'light',label:'Light',icon:'sun'},{value:'system',label:'System',icon:'monitor'}]} value={settings.theme} onChange={v=>updateSettings({theme:v})}/>
      <div className="flex items-center justify-between mt-4"><div className="text-sm font-semibold">Sound</div><Toggle checked={settings.sound} onChange={v=>updateSettings({sound:v})} label="Sound"/></div></SettingsSection>
    {role==='teacher'&&<SettingsSection icon="shield" title="My schools" sub="Join your school with its teacher code. You can teach in more than one school."><MySchoolSection role="teacher"/></SettingsSection>}
    <SettingsSection icon="key" title="AI keys" sub={role==='school'?'Schools do not need an AI key. You can turn the AI helper on or off for your students in School settings.':'Teachers do not need an AI key. Students use their own keys when they ask the AI about your topics.'}><div className="text-xs text-mut">Nothing to set up here.</div></SettingsSection>
    <SettingsSection icon="key" title="Change password" sub="Choose a new password for your account."><ChangePasswordForm/></SettingsSection>
    <SettingsSection icon="shield" title="Account" sub={session&&session.email}><Btn variant="ghost" icon="logout" onClick={signOut}>Sign out</Btn></SettingsSection></div>;
}

export { TeacherClass, TeacherClasses, TeacherDashboard, TeacherProfile, TeacherSettings };
