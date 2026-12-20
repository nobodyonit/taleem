import { StudentAssignments, TimetableTab } from '../classroom/schedule.jsx';
import React, { useEffect, useMemo, useState } from 'react';
import { Classroom, attendanceStats } from '../classroom/api.js';
import { ListSkel, LoadError, RichText, STATUS, colorOf, pctColor, safeUrl, useAsync } from '../classroom/ui.jsx';
import { chunkPages } from '../engines/learning.js';
import { PALETTE, cls, fmtDateFull, hexA, nowISO } from '../lib/utils.js';
import { store } from '../store/store.js';
import { Icon } from '../ui/Icon.jsx';
import { Btn, Chip, Empty, Field, Modal, PageHead, Seg, useApp } from '../ui/primitives.jsx';
import { SchoolNewsStrip } from '../school/ui.jsx';
import { TopicQuiz } from '../classroom/quiz.jsx';
import { StudentTests } from '../classroom/tests.jsx';

/* ================= STUDENT SIDE OF THE CLASSROOM (join a class, learn the teacher's topics, see my attendance) ================= */
const queryId=(route)=>{const m=/[?&]id=([0-9a-f-]{36})/i.exec(route.full||'');return m?m[1]:null;};
const STUDENT_TARGET=75;
const isNew=(t)=>Date.now()-new Date(t.created_at).getTime()<3*86400000;

/* ---------- my classes ---------- */
function StudentClasses(){
  const{nav,toast,intent,clearIntent,orgs}=useApp();
  const inSchool=(orgs||[]).find(o=>o.my_role==='student'&&o.status==='active');
  const{data,loading,error,reload}=useAsync(async()=>{
    const classes=await Classroom.classes();
    const sb=store.sb;let topics=[],prog=[],recs=[];
    if(classes.length){
      const[t,p,r]=await Promise.all([sb.from('class_topics').select('id,class_id'),sb.from('topic_progress').select('topic_id,class_id').eq('student_id',store.uid),sb.from('attendance_records').select('class_id,status').eq('student_id',store.uid)]);
      topics=t.data||[];prog=p.data||[];recs=r.data||[];}
    return classes.map(c=>({...c,topicCount:topics.filter(t=>t.class_id===c.id).length,done:prog.filter(p=>p.class_id===c.id).length,att:attendanceStats(recs.filter(r=>r.class_id===c.id).map(r=>r.status))}));},[]);
  const[code,setCode]=useState('');const[roll,setRoll]=useState('');const[busy,setBusy]=useState(false);const[err,setErr]=useState('');
  useEffect(()=>{if(intent&&intent.focusJoin){clearIntent();}},[intent]);
  const join=async(e)=>{e&&e.preventDefault();const c=code.trim();if(c.length<4){setErr('Enter the class code your teacher gave you.');return;}
    setBusy(true);setErr('');
    try{const id=await Classroom.join(c,roll);toast('You joined the class. Your teacher’s subjects are ready.','success');setCode('');setRoll('');await reload(true);nav('/app/class?id='+id);}
    catch(ex){setErr(ex.detail||ex.message);}setBusy(false);};
  return <div>
    <PageHead title="My classes" sub="Join a class with the code from your teacher, or wait for your teacher to add you. Subjects and topics then appear here by themselves."/>
    <SchoolNewsStrip role="student"/>
    <form onSubmit={join} className="card p-4 sm:p-5 mb-5 flex flex-wrap items-end gap-3">
      <Field label="Class code" error={err}><input className={cls('inp font-mono tracking-[0.25em] uppercase w-44',err&&'inp-err')} value={code} maxLength={12} onChange={e=>{setCode(e.target.value);setErr('');}} placeholder="e.g. K7P2QX" aria-label="Class code" autoComplete="off" spellCheck={false}/></Field>
      <Field label="Roll number (optional)"><input className="inp w-40" value={roll} maxLength={30} onChange={e=>setRoll(e.target.value)} placeholder="e.g. 21-CS-014" aria-label="Roll number"/></Field>
      <Btn variant="p" icon="plus" type="submit" loading={busy}>Join class</Btn></form>
    {loading&&!data?<ListSkel/>:error?<LoadError error={error} onRetry={reload}/>:data.length===0
      ?<div className="card"><Empty icon="library" title="You haven’t joined a class yet" body={inSchool?inSchool.name+' has accepted you, but you are not in a class yet. Ask your class teacher to add you to the class, or enter the class code above. Your subjects appear once you are in a class.':'Ask your teacher for the class code and enter it above.'}/></div>
      :<div className="grid sm:grid-cols-2 gap-4">{data.map(c=><button type="button" key={c.id} onClick={()=>nav('/app/class?id='+c.id)} className="card card-h p-5 text-left flex flex-col gap-3 focus-ring" data-testid="class-card">
        <div><div className="font-display font-semibold text-lg">{c.name}</div><div className="text-xs text-mut">{[c.org_name,c.teacher_name&&'Class teacher: '+c.teacher_name,c.section&&'Section '+c.section].filter(Boolean).join(' · ')}</div></div>
        <div className="flex flex-wrap gap-2"><Chip color="cyan"><Icon name="cap" size={11}/>{c.done}/{c.topicCount} topics learned</Chip>
          {c.att.pct!=null&&<Chip color={c.att.pct>=STUDENT_TARGET?'mint':'amber'}><Icon name="checkCircle" size={11}/>{c.att.pct}% attendance</Chip>}</div>
        <div className="h-1.5 rounded-full bg-surface2 overflow-hidden"><div className="h-full rounded-full" style={{width:(c.topicCount?Math.round(c.done/c.topicCount*100):0)+'%',background:'linear-gradient(90deg,#0D8576,#F4A62A)'}}/></div></button>)}</div>}
  </div>;
}

/* ---------- make a topic askable in the AI assistant ---------- */
// The topic's lesson becomes a private "document" in the student's own workspace, so the existing assistant can answer
// from it (with the student's own AI key, or the offline engine) and save the chat.
function documentForTopic(topic,subjectName){
  const name=(subjectName?subjectName+' — ':'')+topic.title;
  const docs=store.list('documents');
  let doc=docs.find(d=>d.class_topic_id===topic.id);
  const stamp=topic.updated_at||topic.created_at;
  if(doc&&doc.topic_stamp===stamp)return doc;
  const text=(topic.title+'\n\n'+(topic.content||'')).trim();
  const pages=[{page:1,text}];const cs=chunkPages(pages);
  if(doc){const old=store.list('document_chunks').filter(c=>c.document_id===doc.id).map(c=>c.id);if(old.length)store.removeRows('document_chunks',old);
    store.update('documents',doc.id,{name,topic_stamp:stamp,size_bytes:text.length,page_count:1});}
  else doc=store.insert('documents',{name,kind:'txt',size_bytes:text.length,page_count:1,storage_path:null,class_topic_id:topic.id,topic_stamp:stamp});
  store.insertMany('document_chunks',cs.map(c=>({document_id:doc.id,page:c.page,ord:c.ord,content:c.content})));
  return doc;
}

/* ---------- topic reader ---------- */
function TopicReader({topic,subject,topics,done,best,onPassed,onBack,onToggleDone,onPick}){
  const{nav,toast,aiAllowed}=useApp();const idx=topics.findIndex(t=>t.id===topic.id);const prev=topics[idx-1],next=topics[idx+1];
  const links=[...(topic.resources||[]),...(topic.resource_url&&!(topic.resources||[]).some(r=>r.url===topic.resource_url)?[{title:'Extra material from your teacher',url:topic.resource_url}]:[])].map(r=>({title:r.title||'Document',url:safeUrl(r.url)})).filter(r=>r.url);
  const ask=(q)=>{try{const doc=documentForTopic(topic,subject&&subject.name);nav('/app/assistant',q?{docId:doc.id,ask:q}:{docId:doc.id});}catch(e){toast('Could not open the assistant: '+(e.message||'error'),'error');}};
  return <div className="space-y-4">
    <button type="button" className="text-xs text-mut hover:text-ink flex items-center gap-1" onClick={onBack}><Icon name="arrowR" size={11} style={{transform:'rotate(180deg)'}}/>Back to subjects</button>
    <div className="card p-5 sm:p-7" data-testid="topic-reader">
      {subject&&<Chip color="violet" className="mb-3">{subject.name}</Chip>}
      <h2 className="font-display font-bold text-xl sm:text-2xl mb-2">{topic.title}</h2>
      {topic.content?<RichText text={topic.content}/>:<p className="text-sm text-mut">Your teacher hasn’t written the lesson text for this topic yet.</p>}
      {links.length>0&&<div className="mt-4 space-y-1.5" data-testid="topic-links"><div className="text-xs font-bold uppercase tracking-wider text-mut">Documents from your teacher</div>
        {links.map((r,i)=><a key={i} className="flex items-center gap-1.5 text-sm font-semibold text-violet hover:underline" href={r.url} target="_blank" rel="noopener noreferrer"><Icon name="external" size={13}/>{r.title}</a>)}</div>}
      <div className="flex flex-wrap gap-2 mt-6 pt-5 border-t border-line">
        <Btn variant={done?'s':'p'} icon={done?'checkCircle':'check'} onClick={onToggleDone}>{done?'Learned — undo':'Mark as learned'}</Btn>
        {aiAllowed?<><Btn variant="s" icon="wand" onClick={()=>ask('Explain this topic simply, step by step.')}>Explain it simply</Btn>
        <Btn variant="s" icon="chat" onClick={()=>ask('')}>Ask the AI a question</Btn></>
        :<span className="text-xs text-mut flex items-center gap-1.5" data-testid="ai-off"><Icon name="info" size={12}/>Your school has turned off the AI helper.</span>}</div>
    </div>
    <TopicQuiz topic={topic} classId={topic.class_id} best={best} onPassed={onPassed}/>
    <div className="flex justify-between gap-3">{prev?<Btn variant="ghost" icon="arrowR" className="[&_svg]:rotate-180" onClick={()=>onPick(prev)}>{prev.title}</Btn>:<span/>}{next?<Btn variant="ghost" icon="arrowR" onClick={()=>onPick(next)}>{next.title}</Btn>:<span/>}</div>
  </div>;
}

/* ---------- one class ---------- */
function StudentClass(){
  const{route,nav,toast}=useApp();const id=queryId(route);
  const{data:klass,loading,error,reload}=useAsync(()=>id?Classroom.getClass(id):Promise.reject({detail:'No class selected.'}),[id]);
  const content=useAsync(async()=>{if(!id)return null;const[subjects,topics,progress,quizzes]=await Promise.all([Classroom.subjects(id),Classroom.topics(id),Classroom.progress(id),Classroom.quizAttempts(id)]);return{subjects,topics,progress,quizzes};},[id]);
  const att=useAsync(async()=>{if(!id)return null;const[sessions,records]=await Promise.all([Classroom.sessions(id),Classroom.records(id)]);return{sessions,records};},[id]);
  const[tab,setTab]=useState('learn');const[open,setOpen]=useState(null);const[leave,setLeave]=useState(false);const[busy,setBusy]=useState(false);
  // New subjects and topics from the teacher show up on their own.
  useEffect(()=>{if(!id)return;let timer=null;const stop=Classroom.watch(id,()=>{clearTimeout(timer);timer=setTimeout(()=>content.reload(true),400);});
    const onFocus=()=>{if(document.visibilityState==='visible'){content.reload(true);att.reload(true);}};document.addEventListener('visibilitychange',onFocus);
    const poll=setInterval(()=>content.reload(true),45000);
    return()=>{stop();clearTimeout(timer);clearInterval(poll);document.removeEventListener('visibilitychange',onFocus);};},[id]);
  if(loading&&!klass)return <ListSkel/>;
  if(error||!klass)return <div><Btn variant="ghost" className="mb-3" onClick={()=>nav('/app/classes')}>Back to my classes</Btn><LoadError error={error||'Class not found.'}/></div>;
  const cd=content.data;const doneIds=new Set(cd?cd.progress.map(p=>p.topic_id):[]);
  const toggleDone=async(t)=>{try{if(doneIds.has(t.id))await Classroom.unmarkDone(t.id);else{await Classroom.markDone(klass.id,t.id);toast('Marked as learned. Nice work!','success');}await content.reload(true);}catch(e){toast(e.detail||e.message,'error');}};
  const doLeave=async()=>{setBusy(true);try{await Classroom.leave(klass.id);toast('You left the class.','info');nav('/app/classes');}catch(e){toast(e.detail||e.message,'error');setBusy(false);setLeave(false);}};
  const openTopic=open&&cd?cd.topics.find(t=>t.id===open):null;
  const total=cd?cd.topics.length:0;const done=cd?cd.topics.filter(t=>doneIds.has(t.id)).length:0;
  return <div>
    <button className="text-xs text-mut hover:text-ink mb-2 flex items-center gap-1" onClick={()=>nav('/app/classes')}><Icon name="arrowR" size={11} style={{transform:'rotate(180deg)'}}/>My classes</button>
    <PageHead title={klass.name} sub={[klass.teacher_name&&'Class teacher: '+klass.teacher_name,klass.section&&'Section '+klass.section].filter(Boolean).join(' · ')||'Class'}
      actions={<><Chip color="cyan"><Icon name="cap" size={11}/>{done}/{total} learned</Chip><Btn size="sm" variant="ghost" icon="logout" onClick={()=>setLeave(true)}>Leave class</Btn></>}/>
    {klass.description&&<p className="text-sm text-mut -mt-2 mb-4">{klass.description}</p>}
    {!openTopic&&<div className="mb-5"><Seg options={[{value:'learn',label:'Learn',icon:'cap'},{value:'assign',label:'Assignments',icon:'list'},{value:'timetable',label:'Timetable',icon:'calendar'},{value:'tests',label:'Tests',icon:'timer'},{value:'attendance',label:'My attendance',icon:'checkCircle'}]} value={tab} onChange={setTab}/></div>}
    {tab==='learn'&&(content.loading&&!cd?<ListSkel/>:content.error?<LoadError error={content.error} onRetry={content.reload}/>:openTopic
      ?<TopicReader topic={openTopic} subject={cd.subjects.find(s=>s.id===openTopic.subject_id)} topics={cd.topics.filter(t=>t.subject_id===openTopic.subject_id)} done={doneIds.has(openTopic.id)} best={(()=>{const a=cd.quizzes.filter(x=>x.topic_id===openTopic.id);return a.length?Math.max(...a.map(x=>x.score)):null;})()} onPassed={()=>{toast('Quiz passed — topic marked as learned!','success');content.reload(true);}} onBack={()=>setOpen(null)} onToggleDone={()=>toggleDone(openTopic)} onPick={t=>setOpen(t.id)}/>
      :cd.subjects.length===0?<div className="card"><Empty icon="book" title="Nothing here yet" body="Your teacher hasn’t added subjects to this class yet. They will appear here by themselves."/></div>
      :<div className="space-y-4">{cd.subjects.map(s=>{const ts=cd.topics.filter(t=>t.subject_id===s.id);const sd=ts.filter(t=>doneIds.has(t.id)).length;
        return <div key={s.id} className="card p-4 sm:p-5" data-testid="subject-card">
          <div className="flex items-center gap-3 mb-3"><span className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0" style={{background:hexA(colorOf(s.color),0.16),color:colorOf(s.color)}}><Icon name="book" size={18}/></span>
            <div className="min-w-0 flex-1"><h3 className="font-display font-semibold">{s.name}</h3>{s.description&&<p className="text-xs text-mut">{s.description}</p>}
              {(()=>{const t=(klass.staff||[]).find(x=>x.teacher_id===(s.teacher_id||klass.teacher_id));return t?<p className="text-[11px] text-mut" data-testid="subject-teacher">Teacher: {t.name}</p>:null;})()}</div><span className="text-[11px] text-mut shrink-0">{sd}/{ts.length}</span></div>
          {ts.length===0?<p className="text-xs text-mut">No topics yet.</p>:<div className="space-y-1.5">{ts.map(t=><button type="button" key={t.id} onClick={()=>setOpen(t.id)} className="w-full flex items-center gap-2 px-3 py-2.5 rounded-xl bg-surface2 border border-line text-sm text-left hover:border-violet focus-ring" data-testid="topic-row">
            <Icon name={doneIds.has(t.id)?'checkCircle':'bookOpen'} size={15} className={doneIds.has(t.id)?'text-mint':'text-mut'}/><span className="flex-1 min-w-0 truncate font-medium">{t.title}</span>
            {isNew(t)&&!doneIds.has(t.id)&&<Chip color="magenta" className="!text-[10px]">New</Chip>}<Icon name="arrowR" size={12} className="text-mut"/></button>)}</div>}
        </div>;})}</div>)}
    {tab==='assign'&&!openTopic&&<StudentAssignments classId={klass.id}/>}
    {tab==='timetable'&&!openTopic&&<TimetableTab cls={klass} canEdit={false}/>}
    {tab==='tests'&&!openTopic&&<StudentTests classId={klass.id}/>}
    {tab==='attendance'&&!openTopic&&(att.loading&&!att.data?<ListSkel/>:att.error?<LoadError error={att.error} onRetry={att.reload}/>:<MyAttendance data={att.data}/>)}
    <Modal open={leave} onClose={()=>setLeave(false)} title="Leave this class?" footer={<><Btn variant="ghost" onClick={()=>setLeave(false)}>Cancel</Btn><Btn variant="danger" icon="logout" loading={busy} onClick={doLeave}>Leave class</Btn></>}>
      <p className="text-sm text-mut">You will lose access to “{klass.name}” and your attendance marks for it are deleted. You can join again later with the class code.</p></Modal>
  </div>;
}
function MyAttendance({data}){
  const mine=data.records;const st=attendanceStats(mine.map(r=>r.status));
  const rows=data.sessions.map(s=>({s,r:mine.find(x=>x.session_id===s.id)})).filter(x=>x.r);
  if(!rows.length)return <div className="card"><Empty icon="checkCircle" title="No attendance yet" body="When your teacher takes attendance, your days show up here."/></div>;
  return <div className="space-y-4">
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
      <div className="card p-4"><div className="text-xs text-mut mb-1">Attendance</div><div className="font-display font-bold text-2xl" style={{color:pctColor(st.pct,STUDENT_TARGET)}} data-testid="my-pct">{st.pct==null?'—':st.pct+'%'}</div></div>
      <div className="card p-4"><div className="text-xs text-mut mb-1">Present</div><div className="font-display font-bold text-2xl">{st.present}</div></div>
      <div className="card p-4"><div className="text-xs text-mut mb-1">Absent</div><div className="font-display font-bold text-2xl">{st.absent}</div></div>
      <div className="card p-4"><div className="text-xs text-mut mb-1">Leave</div><div className="font-display font-bold text-2xl">{st.leave}</div></div></div>
    <p className="text-[11px] text-mut">Leave is not counted against you. {st.pct!=null&&st.pct<STUDENT_TARGET?'You are below '+STUDENT_TARGET+'% — try not to miss more classes.':''}</p>
    <div className="card divide-y divide-line">{rows.map(({s,r})=><div key={s.id} className="flex items-center gap-3 px-4 py-2.5 text-sm" data-testid="my-att-row"><span className="font-medium">{fmtDateFull(s.session_date)}</span>{s.note&&<span className="text-xs text-mut truncate">{s.note}</span>}<span className="flex-1"/>
      <Chip color={STATUS[r.status].color}>{STATUS[r.status].label}</Chip></div>)}</div></div>;
}

export { StudentClass, StudentClasses };
