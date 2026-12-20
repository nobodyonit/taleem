import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Classroom, attendanceStats } from './api.js';
import { ListSkel, LoadError, getTarget, pctColor, safeUrl, useAsync } from './ui.jsx';
import { fmtWhen, toLocalInput } from './quiz.jsx';
import { PALETTE, cls, hexA } from '../lib/utils.js';
import { store } from '../store/store.js';
import { Icon } from '../ui/Icon.jsx';
import { Btn, Chip, Empty, Field, IBtn, Modal, useApp } from '../ui/primitives.jsx';

/* ================= TIMETABLE, ASSIGNMENTS AND THE "WHAT'S NEXT" CARDS ================= */
const DAYS=['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'];
const SHORT=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
const dayNow=(d=new Date())=>((d.getDay()+6)%7)+1;           // 1 = Monday ... 7 = Sunday
const minNow=(d=new Date())=>d.getHours()*60+d.getMinutes();
const fmtMin=(m)=>{const h=Math.floor(m/60),mm=m%60;const ap=h>=12?'PM':'AM';const h12=h%12===0?12:h%12;return h12+':'+String(mm).padStart(2,'0')+' '+ap;};
const toTime=(m)=>String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0');
const fromTime=(t)=>{const m=/^(\d{1,2}):(\d{2})/.exec(t||'');return m?parseInt(m[1],10)*60+parseInt(m[2],10):NaN;};
const useNow=(ms=30000)=>{const[n,setN]=useState(Date.now());useEffect(()=>{const i=setInterval(()=>setN(Date.now()),ms);return()=>clearInterval(i);},[ms]);return n;};
const slotLabel=(s,subjects)=>{const sub=(subjects||[]).find(x=>x.id===s.subject_id);return s.title||(sub?sub.name:'Class');};

/* ---------- one class: weekly timetable ---------- */
function SlotModal({open,onClose,klass,subjects,existing,day,onSaved}){
  const{toast}=useApp();const[f,setF]=useState(null);const[err,setErr]=useState('');const[busy,setBusy]=useState(false);
  useEffect(()=>{if(!open)return;setErr('');
    setF(existing?{id:existing.id,subject_id:existing.subject_id||'',title:existing.title||'',day:existing.day,start:toTime(existing.start_min),end:toTime(existing.end_min),room:existing.room||''}
      :{subject_id:subjects[0]?subjects[0].id:'',title:'',day:day||1,start:'09:00',end:'09:45',room:''});},[open,existing,day]);
  if(!f)return null;
  const save=async()=>{
    const a=fromTime(f.start),b=fromTime(f.end);
    if(!(a>=0)||!(b>0)){setErr('Set the start and end time.');return;}
    if(b<=a){setErr('The class must end after it starts.');return;}
    if(!f.subject_id&&!f.title.trim()){setErr('Pick a subject or give it a title (e.g. Assembly).');return;}
    setBusy(true);setErr('');
    try{await Classroom.saveSlot(klass.id,{id:f.id,subject_id:f.subject_id,title:f.subject_id?'':f.title,day:f.day,start_min:a,end_min:b,room:f.room});toast('Timetable saved.','success');onSaved();onClose();}
    catch(e){setErr(e.detail||e.message);}setBusy(false);};
  return <Modal open={open} onClose={onClose} width="max-w-md" title={existing?'Edit lesson':'Add a lesson'} footer={<><Btn variant="ghost" onClick={onClose}>Cancel</Btn><Btn variant="p" icon="check" loading={busy} onClick={save}>Save</Btn></>}>
    <div className="space-y-4" data-testid="slot-form">
      <Field label="Subject"><select className="inp" value={f.subject_id} onChange={e=>setF(x=>({...x,subject_id:e.target.value}))} aria-label="Lesson subject"><option value="">Something else (assembly, break…)</option>{subjects.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></Field>
      {!f.subject_id&&<Field label="Title"><input className="inp" maxLength={80} value={f.title} onChange={e=>setF(x=>({...x,title:e.target.value}))} aria-label="Lesson title" placeholder="e.g. Assembly"/></Field>}
      <Field label="Day"><select className="inp" value={f.day} onChange={e=>setF(x=>({...x,day:parseInt(e.target.value,10)}))} aria-label="Lesson day">{DAYS.map((d,i)=><option key={d} value={i+1}>{d}</option>)}</select></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Starts"><input type="time" className="inp" value={f.start} onChange={e=>setF(x=>({...x,start:e.target.value}))} aria-label="Starts at"/></Field>
        <Field label="Ends"><input type="time" className="inp" value={f.end} onChange={e=>setF(x=>({...x,end:e.target.value}))} aria-label="Ends at"/></Field>
      </div>
      <Field label="Room (optional)"><input className="inp" maxLength={30} value={f.room} onChange={e=>setF(x=>({...x,room:e.target.value}))} aria-label="Room" placeholder="e.g. Room 4"/></Field>
      {err&&<p className="text-xs text-coral" role="alert">{err}</p>}
    </div></Modal>;
}

function TimetableTab({cls:klass,canEdit}){
  const{toast}=useApp();
  const{data,loading,error,reload}=useAsync(async()=>{const[slots,subjects]=await Promise.all([Classroom.timetable(klass.id),Classroom.subjects(klass.id)]);return{slots,subjects};},[klass.id]);
  const[edit,setEdit]=useState(null);const[day,setDay]=useState(1);
  if(loading&&!data)return <ListSkel/>;if(error)return <LoadError error={error} onRetry={reload}/>;
  const{slots,subjects}=data;const today=dayNow();
  const remove=async(s)=>{try{await Classroom.deleteSlot(s.id);toast('Lesson removed.','info');reload(true);}catch(e){toast(e.detail||e.message,'error');}};
  return <div data-testid="timetable">
    {canEdit&&<div className="flex justify-end mb-3"><Btn variant="p" icon="plus" onClick={()=>{setDay(today);setEdit({});}}>Add lesson</Btn></div>}
    {!slots.length&&<div className="card"><Empty icon="calendar" title="No timetable yet" body={canEdit?'Add the lessons of the week. Students and teachers see them on their dashboard and get a reminder before each one.':'Your teacher has not set the timetable yet. When they do, you will see it here and on your dashboard.'}/></div>}
    {slots.length>0&&<div className="grid md:grid-cols-2 xl:grid-cols-3 gap-3">
      {DAYS.map((d,i)=>{const list=slots.filter(s=>s.day===i+1);if(!list.length&&!canEdit)return null;
        return <div key={d} className={cls('card p-4',today===i+1&&'ring-1 ring-violet')} data-testid={'tt-day-'+(i+1)}>
          <div className="flex items-center justify-between mb-2"><h4 className="font-display font-semibold text-sm">{d}{today===i+1&&<span className="ml-2 text-[10px] text-violet font-bold uppercase">Today</span>}</h4>
            {canEdit&&<IBtn icon="plus" label={'Add lesson on '+d} onClick={()=>{setDay(i+1);setEdit({});}}/>}</div>
          {!list.length?<p className="text-xs text-mut">Nothing planned.</p>:<div className="space-y-2">{list.map(s=><div key={s.id} className="flex items-center gap-2 rounded-xl bg-surface2 border border-line px-3 py-2" data-testid="tt-slot">
            <div className="min-w-0 flex-1"><div className="text-sm font-semibold truncate">{slotLabel(s,subjects)}</div><div className="text-[11px] text-mut">{fmtMin(s.start_min)} – {fmtMin(s.end_min)}{s.room?' · '+s.room:''}</div></div>
            {canEdit&&<><IBtn icon="pencil" label={'Edit '+slotLabel(s,subjects)} onClick={()=>setEdit(s)}/><IBtn icon="trash" label={'Remove '+slotLabel(s,subjects)} onClick={()=>remove(s)}/></>}</div>)}</div>}
        </div>;})}
    </div>}
    <SlotModal open={!!edit} onClose={()=>setEdit(null)} klass={klass} subjects={subjects} existing={edit&&edit.id?edit:null} day={day} onSaved={()=>reload(true)}/>
  </div>;
}

/* ---------- one class: assignments ---------- */
const teachesSub=(s,klass)=>s.teacher_id===store.uid||(!s.teacher_id&&klass.my_part==='class-teacher');
function AssignmentModal({open,onClose,klass,subjects,topics,existing,onSaved}){
  const{toast}=useApp();const[f,setF]=useState(null);const[err,setErr]=useState('');const[busy,setBusy]=useState(false);
  useEffect(()=>{if(!open)return;setErr('');
    if(existing)setF({id:existing.id,kind:existing.kind,subject_id:existing.subject_id,topic_id:existing.topic_id||'',title:existing.title,details:existing.details||'',link:existing.link||'',due_at:toLocalInput(existing.due_at)});
    else{const d=new Date(Date.now()+3*86400000);d.setHours(17,0,0,0);setF({kind:'task',subject_id:subjects[0]?subjects[0].id:'',topic_id:'',title:'',details:'',link:'',due_at:toLocalInput(d)});}},[open,existing]);
  if(!f)return null;
  const subTopics=topics.filter(t=>t.subject_id===f.subject_id);
  const save=async()=>{
    if(!f.title.trim()){setErr('Give it a title.');return;}
    if(!f.subject_id){setErr('Pick the subject.');return;}
    if(f.kind==='quiz'&&!f.topic_id){setErr('Pick the topic whose quiz students should pass.');return;}
    if(!(new Date(f.due_at).getTime()>0)){setErr('Set a due date and time.');return;}
    if(f.link.trim()&&!safeUrl(f.link.trim())){setErr('The link must start with https://');return;}
    setBusy(true);setErr('');
    try{await Classroom.saveAssignment(klass.id,f);toast(existing?'Assignment updated.':'Assignment set. Students see it in their Deadline Manager.','success');onSaved();onClose();}
    catch(e){setErr(e.detail||e.message);}setBusy(false);};
  return <Modal open={open} onClose={onClose} width="max-w-lg" title={existing?'Edit assignment':'New assignment'} footer={<><Btn variant="ghost" onClick={onClose}>Cancel</Btn><Btn variant="p" icon="check" loading={busy} onClick={save}>{existing?'Save':'Set assignment'}</Btn></>}>
    <div className="space-y-4" data-testid="assignment-form">
      {!existing&&<div className="grid grid-cols-2 gap-2" role="group" aria-label="Assignment type">
        {[['task','Task','Students tick it off (and can paste a link to their work).'],['quiz','Quiz','Done when the student passes a topic quiz (70% or more).']].map(([v,l,h])=><button key={v} type="button" onClick={()=>setF(x=>({...x,kind:v}))} className={cls('text-left rounded-xl border p-3 focus-ring',f.kind===v?'border-violet bg-violet/10':'border-line hover:border-line2')}>
          <div className="text-sm font-semibold">{l}</div><div className="text-[11px] text-mut mt-0.5">{h}</div></button>)}</div>}
      <Field label="Title"><input className="inp" maxLength={150} value={f.title} onChange={e=>setF(x=>({...x,title:e.target.value}))} aria-label="Assignment title" placeholder="e.g. Worksheet 3" autoFocus/></Field>
      {!existing&&<Field label="Subject"><select className="inp" value={f.subject_id} onChange={e=>setF(x=>({...x,subject_id:e.target.value,topic_id:''}))} aria-label="Assignment subject">{subjects.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></Field>}
      {f.kind==='quiz'&&!existing&&<Field label="Topic quiz"><select className="inp" value={f.topic_id} onChange={e=>setF(x=>({...x,topic_id:e.target.value}))} aria-label="Quiz topic"><option value="">Choose a topic…</option>{subTopics.map(t=><option key={t.id} value={t.id}>{t.title||t.name}</option>)}</select></Field>}
      <Field label="Due"><input type="datetime-local" className="inp" value={f.due_at} onChange={e=>setF(x=>({...x,due_at:e.target.value}))} aria-label="Due at"/></Field>
      <Field label="Details (optional)"><textarea className="inp min-h-[70px]" maxLength={2000} value={f.details} onChange={e=>setF(x=>({...x,details:e.target.value}))} aria-label="Assignment details"/></Field>
      <Field label="Link (optional)" hint="A worksheet or form stored in your own Drive, for example."><input className="inp" maxLength={500} value={f.link} onChange={e=>setF(x=>({...x,link:e.target.value}))} aria-label="Assignment link" placeholder="https://"/></Field>
      {err&&<p className="text-xs text-coral" role="alert">{err}</p>}
    </div></Modal>;
}

function AssignmentsTab({cls:klass}){
  const{toast}=useApp();
  const{data,loading,error,reload}=useAsync(async()=>{const[list,subjects,topics,done,members,assign,attempts]=await Promise.all([Classroom.assignments(klass.id),Classroom.subjects(klass.id),Classroom.topics(klass.id),Classroom.doneRows(klass.id),Classroom.members(klass.id),Classroom.subjectStudents(klass.id),Classroom.progress(klass.id)]);return{list,subjects,topics,done,members,assign,progress:attempts};},[klass.id]);
  const[edit,setEdit]=useState(null);const[open,setOpen]=useState(null);const now=useNow();
  if(loading&&!data)return <ListSkel/>;if(error)return <LoadError error={error} onRetry={reload}/>;
  const{list,subjects,topics,done,members,assign,progress}=data;
  const mine=subjects.filter(s=>teachesSub(s,klass));
  const audience=(a)=>{const sub=subjects.find(s=>s.id===a.subject_id);return sub&&sub.audience==='selected'?members.filter(m=>assign.some(x=>x.subject_id===sub.id&&x.student_id===m.student_id)):members;};
  const isDone=(a,m)=>a.kind==='quiz'?progress.some(p=>p.topic_id===a.topic_id&&p.student_id===m.student_id):done.some(d=>d.assignment_id===a.id&&d.student_id===m.student_id);
  const remove=async(a)=>{try{await Classroom.deleteAssignment(a.id);toast('Assignment deleted.','info');reload(true);}catch(e){toast(e.detail||e.message,'error');}};
  const visible=list.filter(a=>mine.some(s=>s.id===a.subject_id)||true);
  return <div data-testid="assignments-tab">
    {mine.length>0&&<div className="flex justify-end mb-3"><Btn variant="p" icon="plus" onClick={()=>setEdit({})}>New assignment</Btn></div>}
    {mine.length===0&&<p className="text-xs text-mut mb-3">You can set assignments for the subjects you teach. You have none in this class.</p>}
    {!visible.length?<div className="card"><Empty icon="list" title="No assignments yet" body="Set a task or a topic quiz with a due date. It appears in each student’s Deadline Manager and dashboard."/></div>
    :<div className="space-y-3">{visible.map(a=>{const sub=subjects.find(s=>s.id===a.subject_id);const aud=audience(a);const dn=aud.filter(m=>isDone(a,m));const late=new Date(a.due_at).getTime()<now;const canEdit=sub&&teachesSub(sub,klass);
      return <div key={a.id} className="card p-4" data-testid="assignment-card">
        <div className="flex flex-wrap items-center gap-3">
          <div className="min-w-0 flex-1"><div className="font-semibold truncate">{a.title}</div>
            <div className="text-xs text-mut">{sub?sub.name:'Subject'} · due {fmtWhen(a.due_at)}{a.kind==='quiz'?' · topic quiz':''}</div></div>
          <Chip color={dn.length===aud.length&&aud.length?'mint':late?'coral':'sky'}>{dn.length}/{aud.length} done</Chip>
          <Btn size="sm" variant="ghost" icon="list" onClick={()=>setOpen(a)}>Who’s done</Btn>
          {canEdit&&<><IBtn icon="pencil" label={'Edit '+a.title} onClick={()=>setEdit(a)}/><IBtn icon="trash" label={'Delete '+a.title} onClick={()=>remove(a)}/></>}</div></div>;})}</div>}
    <AssignmentModal open={!!edit} onClose={()=>setEdit(null)} klass={klass} subjects={mine} topics={topics} existing={edit&&edit.id?edit:null} onSaved={()=>reload(true)}/>
    {open&&<Modal open onClose={()=>setOpen(null)} title={open.title} width="max-w-md" footer={<Btn variant="ghost" onClick={()=>setOpen(null)}>Close</Btn>}>
      <div className="space-y-1.5" data-testid="assignment-status">{audience(open).map(m=>{const d=open.kind==='task'?done.find(x=>x.assignment_id===open.id&&x.student_id===m.student_id):null;const ok=isDone(open,m);const late=!ok&&new Date(open.due_at).getTime()<now;
        return <div key={m.student_id} className="flex items-center gap-2 rounded-xl bg-surface2 border border-line px-3 py-2"><span className="text-sm flex-1 truncate">{m.name||m.display_name||'Student'}</span>
          {d&&d.note&&(safeUrl(d.note)?<a className="text-[11px] text-violet underline" href={safeUrl(d.note)} target="_blank" rel="noopener noreferrer">their work</a>:<span className="text-[11px] text-mut truncate max-w-[120px]">{d.note}</span>)}
          <Chip color={ok?'mint':late?'coral':'amber'}>{ok?'Done':late?'Late':'Not yet'}</Chip></div>;})}
        {!audience(open).length&&<p className="text-sm text-mut">No students are enrolled in this subject yet.</p>}</div></Modal>}
  </div>;
}

/* ---------- student: assignments of one class (and the shared list) ---------- */
function useMyWork(){
  return useAsync(async()=>{
    const[list,done,subs,slots,classes,best,learned]=await Promise.all([Classroom.allAssignments(),Classroom.doneRows(),(async()=>store.sb.from('class_subjects').select('id,name,class_id,color'))(),Classroom.allSlots(),Classroom.classes(),Classroom.myQuizBest(),Classroom.myLearned()]);
    return{list,done,subjects:subs.data||[],slots,classes,best,learned};},[]);
}
const isDoneFor=(a,work)=>a.kind==='quiz'?work.learned.has(a.topic_id)||(work.best[a.topic_id]||0)>=70:work.done.some(d=>d.assignment_id===a.id&&d.student_id===store.uid);

function AssignmentRow({a,work,onChange,showClass}){
  const{toast}=useApp();const[note,setNote]=useState('');const[ask,setAsk]=useState(false);const[busy,setBusy]=useState(false);
  const sub=work.subjects.find(s=>s.id===a.subject_id);const k=work.classes.find(c=>c.id===a.class_id);const ok=isDoneFor(a,work);const late=!ok&&new Date(a.due_at).getTime()<Date.now();
  const tick=async()=>{setBusy(true);try{await Classroom.tickAssignment(a.id,note);toast('Marked as done.','success');setAsk(false);setNote('');onChange();}catch(e){toast(e.detail||e.message,'error');}setBusy(false);};
  const untick=async()=>{setBusy(true);try{await Classroom.untickAssignment(a.id);onChange();}catch(e){toast(e.detail||e.message,'error');}setBusy(false);};
  const mine=work.done.find(d=>d.assignment_id===a.id&&d.student_id===store.uid);
  return <div className="rounded-xl border border-line bg-surface2 p-3" data-testid="my-assignment">
    <div className="flex flex-wrap items-center gap-2">
      <div className="min-w-0 flex-1"><div className={cls('text-sm font-semibold',ok&&'line-through opacity-60')}>{a.title}</div>
        <div className="text-[11px] text-mut">{showClass&&k?k.name+' · ':''}{sub?sub.name+' · ':''}<span style={{color:late?'var(--coral-t)':undefined}}>due {fmtWhen(a.due_at)}{late?' (late)':''}</span></div>
        {a.details&&<p className="text-xs text-mut mt-1 whitespace-pre-line">{a.details}</p>}
        {a.link&&safeUrl(a.link)&&<a className="text-xs text-violet underline" href={safeUrl(a.link)} target="_blank" rel="noopener noreferrer">Open the link</a>}</div>
      {a.kind==='quiz'?<Chip color={ok?'mint':'amber'}>{ok?'Quiz passed':'Pass the topic quiz (70%)'}</Chip>
        :ok?<><Chip color="mint">Done</Chip><Btn size="sm" variant="ghost" loading={busy} onClick={untick}>Undo</Btn></>
        :<Btn size="sm" variant="p" icon="check" onClick={()=>setAsk(x=>!x)}>Mark done</Btn>}</div>
    {mine&&mine.note&&<p className="text-[11px] text-mut mt-1 truncate">Your note: {mine.note}</p>}
    {ask&&!ok&&<div className="mt-2 flex flex-wrap gap-2"><input className="inp flex-1 min-w-[200px]" maxLength={300} value={note} onChange={e=>setNote(e.target.value)} placeholder="Optional: a link to your work (Drive…)" aria-label="Link to your work"/><Btn size="sm" variant="p" loading={busy} onClick={tick}>Confirm</Btn></div>}
  </div>;
}
function StudentAssignments({classId}){
  const work=useMyWork();
  if(work.loading&&!work.data)return <ListSkel/>;if(work.error)return <LoadError error={work.error} onRetry={work.reload}/>;
  const list=work.data.list.filter(a=>a.class_id===classId);
  if(!list.length)return <div className="card"><Empty icon="list" title="No assignments" body="When a teacher sets an assignment, it shows here and in your Deadline Manager."/></div>;
  return <div className="space-y-2" data-testid="student-assignments">{list.map(a=><AssignmentRow key={a.id} a={a} work={work.data} onChange={()=>work.reload(true)}/>)}</div>;
}
/* the list inside the student's Deadline Manager */
function ClassWorkStrip(){return store.engine==='cloud'?<ClassWorkInner/>:null;}
function ClassWorkInner(){
  const{nav}=useApp();const work=useMyWork();
  if(work.loading||work.error||!work.data||!work.data.list.length)return null;
  const open=work.data.list.filter(a=>!isDoneFor(a,work.data)).slice(0,8);
  const doneN=work.data.list.length-work.data.list.filter(a=>!isDoneFor(a,work.data)).length;
  return <div className="card p-4 mb-5" data-testid="class-work"><div className="flex items-center justify-between mb-2"><h3 className="font-display font-semibold flex items-center gap-2"><Icon name="library" size={16} className="text-violet"/>From your classes</h3><span className="text-xs text-mut">{doneN} done · {open.length} to do</span></div>
    {open.length===0?<p className="text-sm text-mut">Nothing is waiting from your teachers.</p>:<div className="space-y-2">{open.map(a=><AssignmentRow key={a.id} a={a} work={work.data} showClass onChange={()=>work.reload(true)}/>)}</div>}
    <button className="text-[11px] font-semibold text-violet mt-2 hover:underline" onClick={()=>nav('/app/classes')}>Open My Classes</button></div>;
}

/* ---------- reminders: a toast and (if allowed) a notification ~10 minutes before a lesson ---------- */
function useLessonReminders(slots,subjectsById,classNames){
  const{toast}=useApp();const fired=useRef(new Set());
  useEffect(()=>{
    if(!slots||!slots.length)return;
    const tick=()=>{const d=new Date();const day=dayNow(d),m=minNow(d);
      slots.forEach(s=>{if(s.day!==day)return;const left=s.start_min-m;
        if(left<=10&&left>=0){const key=s.id+':'+d.toDateString();if(fired.current.has(key))return;fired.current.add(key);
          const name=slotLabel(s,[subjectsById[s.subject_id]].filter(Boolean));const msg=name+(classNames[s.class_id]?' ('+classNames[s.class_id]+')':'')+(left===0?' is starting now':' starts in '+left+' min')+(s.room?' · '+s.room:'');
          toast('Class reminder: '+msg,'info');
          try{if('Notification' in window&&Notification.permission==='granted'&&document.hidden)new Notification('Class reminder',{body:msg});}catch(_){}}});};
    tick();const i=setInterval(tick,30000);return()=>clearInterval(i);},[slots,subjectsById,classNames]);
}

/* ---------- dashboard card: today's classes and what's next ---------- */
function NextClassCard({role}){
  const{nav}=useApp();const now=useNow(30000);
  const{data,loading,error}=useAsync(async()=>{
    const[slots,classes,subs]=await Promise.all([Classroom.allSlots(),Classroom.classes(),(async()=>store.sb.from('class_subjects').select('id,name,class_id,teacher_id'))()]);
    return{slots,classes,subjects:subs.data||[]};},[]);
  const subjectsById=useMemo(()=>{const m={};(data?data.subjects:[]).forEach(s=>{m[s.id]=s;});return m;},[data]);
  const classNames=useMemo(()=>{const m={};(data?data.classes:[]).forEach(c=>{m[c.id]=c.name+(c.section?' · '+c.section:'');});return m;},[data]);
  // a teacher only sees lessons they give: their subjects, or the class teacher's lessons with no subject teacher
  const mine=useMemo(()=>{if(!data)return[];if(role!=='teacher')return data.slots;
    return data.slots.filter(s=>{const c=data.classes.find(x=>x.id===s.class_id);if(!c)return false;const sub=subjectsById[s.subject_id];
      if(!sub)return c.my_part==='class-teacher';return sub.teacher_id===store.uid||(!sub.teacher_id&&c.my_part==='class-teacher');});},[data,role,subjectsById]);
  useLessonReminders(mine,subjectsById,classNames);
  if(loading||error||!data||!mine.length)return null;
  const d=new Date(now);const day=dayNow(d),m=minNow(d);
  const today=mine.filter(s=>s.day===day).sort((a,b)=>a.start_min-b.start_min);
  const cur=today.find(s=>s.start_min<=m&&m<s.end_min);const nextS=today.find(s=>s.start_min>m);
  const lbl=(s)=>slotLabel(s,[subjectsById[s.subject_id]].filter(Boolean));
  const headline=cur?'Now: '+lbl(cur)+' until '+fmtMin(cur.end_min):nextS?'Next: '+lbl(nextS)+' at '+fmtMin(nextS.start_min)+(nextS.start_min-m<=60?' (in '+(nextS.start_min-m)+' min)':''):today.length?'No more classes today':'No classes today';
  return <div className="card p-5 mb-5" data-testid="next-class" style={{borderColor:hexA(PALETTE.violet,0.35)}}>
    <div className="flex items-center justify-between gap-2 mb-2"><h3 className="font-display font-semibold flex items-center gap-2"><Icon name="clock" size={16} className="text-violet"/>Today’s classes</h3>
      <span className="text-xs font-semibold" data-testid="next-class-headline">{headline}</span></div>
    {today.length>0&&<div className="flex flex-wrap gap-2">{today.map(s=><button key={s.id} onClick={()=>nav('/app/class?id='+s.class_id)} className={cls('rounded-xl border px-3 py-2 text-left focus-ring',s===cur?'border-mint bg-mint/10':s.end_min<=m?'border-line opacity-50':'border-line bg-surface2 hover:border-line2')}>
      <div className="text-xs font-semibold">{lbl(s)}</div><div className="text-[10px] text-mut">{fmtMin(s.start_min)}–{fmtMin(s.end_min)}{s.room?' · '+s.room:''}</div><div className="text-[10px] text-mut">{classNames[s.class_id]}</div></button>)}</div>}
    {'Notification' in window&&Notification.permission==='default'&&<button className="text-[11px] text-violet underline mt-2" onClick={()=>{try{Notification.requestPermission();}catch(_){}}}>Also remind me when this tab is in the background</button>}
  </div>;
}

/* ---------- student dashboard: attendance per subject, assignments due, fees due ---------- */
function StudentSchoolCards(){
  const{nav}=useApp();
  const{data}=useAsync(async()=>{
    const classes=await Classroom.classes();if(!classes.length)return null;
    const[work,fees,att]=await Promise.all([Classroom.allAssignments(),Classroom.myFees().catch(()=>[]),Promise.all(classes.map(async c=>{const[sessions,records,subjects]=await Promise.all([Classroom.sessions(c.id),Classroom.records(c.id),Classroom.subjects(c.id)]);return{c,sessions,records,subjects};}))]);
    return{classes,work,fees,att};},[]);
  const mine=useAsync(async()=>{const[done,best,learned]=await Promise.all([Classroom.doneRows(),Classroom.myQuizBest(),Classroom.myLearned()]);return{done,best,learned};},[]);
  if(!data)return null;
  const target=getTarget();
  const rows=[];data.att.forEach(({c,sessions,records,subjects})=>{
    subjects.forEach(s=>{const ss=sessions.filter(x=>x.subject_id===s.id);if(!ss.length)return;const st=attendanceStats(ss.map(x=>{const r=records.find(r=>r.session_id===x.id&&r.student_id===store.uid);return r&&r.status;}).filter(Boolean));if(st.total)rows.push({key:s.id,name:s.name,cls:c.name,st,id:c.id});});
    const day=sessions.filter(x=>!x.subject_id);if(day.length){const st=attendanceStats(day.map(x=>{const r=records.find(r=>r.session_id===x.id&&r.student_id===store.uid);return r&&r.status;}).filter(Boolean));if(st.total)rows.push({key:c.id+'-day',name:'Whole day',cls:c.name,st,id:c.id});}});
  const wk={subjects:[],classes:data.classes,done:mine.data?mine.data.done:[],best:mine.data?mine.data.best:{},learned:mine.data?mine.data.learned:new Set(),list:data.work};
  const due=mine.data?data.work.filter(a=>!isDoneFor(a,wk)).sort((a,b)=>a.due_at.localeCompare(b.due_at)).slice(0,4):[];
  const owing=data.fees.map(f=>({...f,left:f.amount-f.paid})).filter(f=>f.left>0);
  if(!rows.length&&!due.length&&!owing.length)return null;
  return <div className="grid md:grid-cols-3 gap-4 mb-5" data-testid="school-cards">
    {rows.length>0&&<div className="card p-5" data-testid="subject-attendance"><h3 className="font-display font-semibold flex items-center gap-2 mb-3"><Icon name="checkCircle" size={16} className="text-mint"/>My attendance</h3>
      <div className="space-y-2.5">{rows.slice(0,6).map(r=><button key={r.key} onClick={()=>nav('/app/class?id='+r.id)} className="w-full text-left focus-ring rounded-lg"><div className="flex items-center justify-between text-xs"><span className="font-medium truncate">{r.name}<span className="text-mut"> · {r.cls}</span></span><span className="font-bold" style={{color:pctColor(r.st.pct,target)}}>{r.st.pct==null?'—':r.st.pct+'%'}</span></div>
        <div className="h-1.5 rounded-full bg-surface2 mt-1 overflow-hidden"><div className="h-full rounded-full" style={{width:(r.st.pct||0)+'%',background:pctColor(r.st.pct,target)}}/></div>
        {r.st.pct!=null&&r.st.pct<target&&<div className="text-[10px] mt-0.5" style={{color:'var(--coral-t)'}}>Below the {target}% target</div>}</button>)}</div></div>}
    {due.length>0&&<div className="card p-5" data-testid="due-from-classes"><h3 className="font-display font-semibold flex items-center gap-2 mb-3"><Icon name="list" size={16} className="text-violet"/>Due from your teachers</h3>
      <div className="space-y-2">{due.map(a=><button key={a.id} onClick={()=>nav('/app/deadlines')} className="w-full text-left rounded-xl bg-surface2 border border-line px-3 py-2 focus-ring"><div className="text-xs font-semibold truncate">{a.title}</div><div className="text-[10px] text-mut">due {fmtWhen(a.due_at)}</div></button>)}</div></div>}
    {owing.length>0&&<div className="card p-5" data-testid="fees-due"><h3 className="font-display font-semibold flex items-center gap-2 mb-3"><Icon name="percent" size={16} className="text-amber"/>Fees due</h3>
      <div className="space-y-2">{owing.slice(0,4).map(f=><div key={f.id} className="rounded-xl bg-surface2 border border-line px-3 py-2 flex items-center gap-2"><div className="min-w-0 flex-1"><div className="text-xs font-semibold truncate">{f.title}</div><div className="text-[10px] text-mut">due {f.due_date}</div></div><span className="text-xs font-bold">{f.left.toLocaleString()}</span></div>)}</div></div>}
  </div>;
}

export { AssignmentsTab, ClassWorkStrip, DAYS, NextClassCard, SHORT, StudentAssignments, StudentSchoolCards, TimetableTab, fmtMin };
