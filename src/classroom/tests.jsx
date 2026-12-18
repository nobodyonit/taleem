import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Classroom } from './api.js';
import { ListSkel, LoadError, useAsync } from './ui.jsx';
import { QuestionEditor, fmtWhen, toLocalInput } from './quiz.jsx';
import { buildCSV, cls, download } from '../lib/utils.js';
import { store } from '../store/store.js';
import { Icon } from '../ui/Icon.jsx';
import { Btn, Chip, Empty, Field, IBtn, Modal, useApp } from '../ui/primitives.jsx';

/* ================= SPECIAL TESTS =================
   A test is not a regular topic quiz. The teacher sets when it opens and closes and how many minutes a student gets;
   each student has one attempt, graded on the server. */
const teaches=(s,klass)=>s.teacher_id===store.uid||(!s.teacher_id&&klass.my_part==='class-teacher');
const stateOf=(t,now)=>now<new Date(t.opens_at).getTime()?'upcoming':now<new Date(t.closes_at).getTime()?'open':'closed';
const STATE_CHIP={upcoming:['sky','Not open yet'],open:['mint','Open now'],closed:['amber','Closed']};
const pct=(c,t)=>t?Math.round(c*100/t):null;
const useNow=(ms=20000)=>{const[n,setN]=useState(Date.now());useEffect(()=>{const i=setInterval(()=>setN(Date.now()),ms);return()=>clearInterval(i);},[ms]);return n;};

/* ---------- teacher: create / edit a test ---------- */
function TestModal({open,onClose,klass,subjects,existing,onSaved}){
  const{toast}=useApp();
  const[f,setF]=useState(null);const[err,setErr]=useState('');const[busy,setBusy]=useState(false);
  useEffect(()=>{if(!open)return;setErr('');
    if(existing)setF({id:existing.id,subject_id:existing.subject_id,title:existing.title,instructions:existing.instructions||'',opens_at:toLocalInput(existing.opens_at),closes_at:toLocalInput(existing.closes_at),duration_min:existing.duration_min});
    else{const o=new Date(Date.now()+86400000);o.setMinutes(0,0,0);o.setHours(9);const c=new Date(o.getTime()+3*3600e3);
      setF({subject_id:subjects[0]?subjects[0].id:'',title:'',instructions:'',opens_at:toLocalInput(o),closes_at:toLocalInput(c),duration_min:30});}},[open,existing]);
  if(!f)return null;
  const save=async()=>{
    if(!f.title.trim()){setErr('Give the test a title.');return;}
    if(!f.subject_id){setErr('Pick the subject.');return;}
    const o=new Date(f.opens_at).getTime(),c=new Date(f.closes_at).getTime();
    if(!(o>0)||!(c>0)){setErr('Set when the test opens and closes.');return;}
    if(c<=o){setErr('The test must close after it opens.');return;}
    const d=parseInt(f.duration_min,10);if(!(d>=1&&d<=300)){setErr('Time limit must be between 1 and 300 minutes.');return;}
    setBusy(true);setErr('');
    try{await Classroom.saveTest(klass.id,{...f,duration_min:d});toast(existing?'Test updated.':'Test created — now add its questions.','success');onSaved(!existing);onClose();}
    catch(e){setErr(e.detail||e.message);}setBusy(false);};
  return <Modal open={open} onClose={onClose} width="max-w-lg" title={existing?'Edit test':'New test'} footer={<><Btn variant="ghost" onClick={onClose}>Cancel</Btn><Btn variant="p" icon="check" loading={busy} onClick={save}>{existing?'Save changes':'Create test'}</Btn></>}>
    <div className="space-y-4">
      <Field label="Test title"><input className="inp" maxLength={120} value={f.title} onChange={e=>setF(x=>({...x,title:e.target.value}))} placeholder="e.g. Unit 3 test" aria-label="Test title" autoFocus/></Field>
      {!existing&&<Field label="Subject"><select className="inp" value={f.subject_id} onChange={e=>setF(x=>({...x,subject_id:e.target.value}))} aria-label="Test subject">{subjects.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></Field>}
      <div className="grid sm:grid-cols-2 gap-3">
        <Field label="Opens at"><input type="datetime-local" className="inp" value={f.opens_at} onChange={e=>setF(x=>({...x,opens_at:e.target.value}))} aria-label="Opens at"/></Field>
        <Field label="Closes at" hint="Nobody can start after this."><input type="datetime-local" className="inp" value={f.closes_at} onChange={e=>setF(x=>({...x,closes_at:e.target.value}))} aria-label="Closes at"/></Field></div>
      <Field label="Time limit (minutes)" hint="The clock starts when a student presses Start. They stop at this limit or when the test closes, whichever is first."><input type="number" min={1} max={300} className="inp w-32" value={f.duration_min} onChange={e=>setF(x=>({...x,duration_min:e.target.value}))} aria-label="Time limit in minutes"/></Field>
      <Field label="Instructions (optional)"><textarea className="inp min-h-[70px]" maxLength={2000} value={f.instructions} onChange={e=>setF(x=>({...x,instructions:e.target.value}))} aria-label="Test instructions" placeholder="e.g. One attempt only. No notes."/></Field>
      <p className="text-[11px] text-mut">Students see the test in their class, but not its questions, until it opens. Questions can be edited only before it opens.</p>
      {err&&<p className="text-xs text-coral" role="alert">{err}</p>}
    </div></Modal>;
}

/* ---------- teacher: results ---------- */
function ResultsModal({test,klass,members,assign,subject,onClose}){
  // always read fresh results: students may have handed in since this page was opened
  const fresh=useAsync(()=>Classroom.testAttempts(klass.id),[test.id]);const attempts=fresh.data||[];
  const rows=useMemo(()=>{
    const open=subject&&subject.audience==='selected'?members.filter(m=>assign.some(a=>a.subject_id===subject.id&&a.student_id===m.student_id)):members;
    return open.map(m=>({m,a:attempts.find(x=>x.test_id===test.id&&x.student_id===m.student_id)}));},[test,members,assign,subject,attempts]);
  const done=rows.filter(r=>r.a&&r.a.submitted_at);
  const avg=done.length?Math.round(done.reduce((s,r)=>s+pct(r.a.correct,r.a.total),0)/done.length):null;
  const closed=Date.now()>new Date(test.closes_at).getTime();
  const status=(a)=>!a?(closed?'Missed':'Not started'):a.submitted_at?'Handed in':(Date.now()>new Date(a.started_at).getTime()+test.duration_min*60000||closed?'Did not finish':'In progress');
  const mins=(a)=>a&&a.submitted_at?Math.max(1,Math.round((new Date(a.submitted_at)-new Date(a.started_at))/60000)):null;
  const csv=()=>{download((test.title||'test').replace(/[^A-Za-z0-9 _-]/g,'')+' results.csv','﻿'+buildCSV(['Roll number','Student','Status','Correct','Total','Percent','Minutes taken'],rows.map(({m,a})=>[m.roll_number,m.name,status(a),a&&a.submitted_at?a.correct:'',a&&a.submitted_at?a.total:'',a&&a.submitted_at?pct(a.correct,a.total):'',mins(a)||'']))+'\n','text/csv');};
  return <Modal open onClose={onClose} width="max-w-2xl" title={'Results · '+test.title} footer={<><Btn variant="ghost" icon="download" onClick={csv} disabled={!rows.length}>Download spreadsheet</Btn><Btn variant="s" onClick={onClose}>Close</Btn></>}>
    <div className="space-y-3" data-testid="test-results">
      {fresh.loading&&!fresh.data?<ListSkel/>:<><div className="flex gap-2 flex-wrap text-xs"><Chip color="violet">{done.length} of {rows.length} handed in</Chip>{avg!=null&&<Chip color="mint">Average {avg}%</Chip>}</div>
      {rows.length===0?<p className="text-sm text-mut">No students are enrolled in this subject.</p>
      :<div className="rounded-xl border border-line overflow-hidden divide-y divide-line">{rows.map(({m,a})=><div key={m.student_id} className="flex items-center gap-3 px-3 py-2 text-sm flex-wrap" data-testid="result-row">
        <span className="font-medium flex-1 min-w-[120px] truncate">{m.name}</span><span className="text-xs text-mut">{status(a)}</span>
        <span className="w-24 text-right font-semibold">{a&&a.submitted_at?a.correct+'/'+a.total+' · '+pct(a.correct,a.total)+'%':'—'}</span></div>)}</div>}</>}
    </div></Modal>;
}

/* ---------- teacher: the Tests tab ---------- */
function TestsTab({cls:klass}){
  const{toast}=useApp();const now=useNow();
  const{data,loading,error,reload}=useAsync(async()=>{
    const[subjects,tests,members,assign,attempts]=await Promise.all([Classroom.subjects(klass.id),Classroom.tests(klass.id),Classroom.members(klass.id),Classroom.subjectStudents(klass.id),Classroom.testAttempts(klass.id)]);
    const counts=tests.length?await Classroom.testQuestionCounts(tests.map(t=>t.id)):{};
    return{subjects,tests,members,assign,attempts,counts};},[klass.id]);
  const[modal,setModal]=useState(null);const[qs,setQs]=useState(null);const[res,setRes]=useState(null);const[del,setDel]=useState(null);
  if(loading&&!data)return <ListSkel/>;if(error)return <LoadError error={error} onRetry={reload}/>;
  const{subjects,tests,members,assign,attempts,counts}=data;
  const mine=subjects.filter(s=>teaches(s,klass));
  const subjOf=(id)=>subjects.find(s=>s.id===id);
  const removeIt=async()=>{const t=del;setDel(null);try{await Classroom.deleteTest(t.id);toast('Test deleted.','info');reload(true);}catch(e){toast(e.detail||e.message,'error');}};
  const audience=(t)=>{const s=subjOf(t.subject_id);return s&&s.audience==='selected'?assign.filter(a=>a.subject_id===s.id).length:members.length;};
  return <div className="space-y-4">
    <div className="flex items-center justify-between gap-3 flex-wrap"><p className="text-sm text-mut">A special test opens and closes at times you choose and has a time limit. It is separate from the topic quizzes.</p>
      <Btn variant="p" icon="plus" onClick={()=>setModal({})} disabled={!mine.length}>New test</Btn></div>
    {!mine.length?<div className="card p-6 text-center text-sm text-mut">You don’t teach a subject in this class yet. Tests belong to a subject you teach.</div>
    :tests.length===0?<div className="card"><Empty icon="timer" title="No tests yet" body="Create a test, add its questions, and choose when it opens for your students." cta="New test" onCta={()=>setModal({})}/></div>
    :tests.map(t=>{const st=stateOf(t,now);const sub=subjOf(t.subject_id);const n=counts[t.id]||0;const handed=attempts.filter(a=>a.test_id===t.id&&a.submitted_at).length;const[color,label]=STATE_CHIP[st];
      return <div key={t.id} className="card p-4 sm:p-5" data-testid="test-card">
        <div className="flex items-start gap-3 flex-wrap"><div className="min-w-0 flex-1"><h3 className="font-display font-semibold">{t.title}</h3>
          <p className="text-xs text-mut mt-0.5">{sub?sub.name+' · ':''}Opens {fmtWhen(t.opens_at)} · closes {fmtWhen(t.closes_at)} · {t.duration_min} min</p>
          <p className="text-xs mt-1.5 flex gap-2 flex-wrap items-center"><Chip color={color} className="!text-[10px]">{label}</Chip><span className="text-mut">{n} question{n===1?'':'s'}</span><span className="text-mut">{handed} of {audience(t)} handed in</span>
            {n===0&&<Chip color="coral" className="!text-[10px]">Add questions before it opens</Chip>}</p></div>
          <div className="flex items-center gap-1.5"><Btn size="sm" variant="s" icon="list" onClick={()=>setQs(t)}>{st==='upcoming'?'Questions':'View questions'}</Btn><Btn size="sm" variant="s" icon="bars" onClick={()=>setRes(t)}>Results</Btn>
            <IBtn icon="pencil" label={'Edit '+t.title} size={14} onClick={()=>setModal({existing:t})}/><IBtn icon="trash" label={'Delete '+t.title} size={14} onClick={()=>setDel(t)}/></div></div></div>;})}
    <TestModal open={!!modal} onClose={()=>setModal(null)} klass={klass} subjects={mine} existing={modal&&modal.existing} onSaved={(isNew)=>reload(true)}/>
    {qs&&<QuestionEditor open onClose={()=>{setQs(null);reload(true);}} title={'Questions · '+qs.title} note="Students are graded automatically. You can change questions only until the test opens."
      locked={stateOf(qs,now)!=='upcoming'} load={()=>Classroom.testQuestions(qs.id)} save={(q,pos)=>Classroom.saveTestQuestion(qs.id,q,pos)} remove={Classroom.deleteTestQuestion}/>}
    {res&&<ResultsModal test={res} klass={klass} members={members} assign={assign} subject={subjOf(res.subject_id)} onClose={()=>{setRes(null);reload(true);}}/>}
    <Modal open={!!del} onClose={()=>setDel(null)} title="Delete this test?" footer={<><Btn variant="ghost" onClick={()=>setDel(null)}>Cancel</Btn><Btn variant="danger" icon="trash" onClick={removeIt}>Delete</Btn></>}>
      <p className="text-sm text-mut">“{del&&del.title}”, its questions and every student’s result will be deleted. This cannot be undone.</p></Modal>
  </div>;
}

/* ---------- student: take a test ---------- */
function TestRunner({test,onClose,onDone}){
  const{toast}=useApp();
  const[paper,setPaper]=useState(null);const[err,setErr]=useState('');const[picked,setPicked]=useState({});const[left,setLeft]=useState(null);const[sending,setSending]=useState(false);const[result,setResult]=useState(null);
  const sent=useRef(false);const pickedRef=useRef({});pickedRef.current=picked;
  useEffect(()=>{let live=true;Classroom.startTest(test.id).then(p=>{if(live)setPaper(p);}).catch(e=>{if(live)setErr(e.detail||e.message);});return()=>{live=false;};},[test.id]);
  const send=async()=>{if(sent.current)return;sent.current=true;setSending(true);
    try{const r=await Classroom.submitTest(test.id,pickedRef.current);setResult(r);onDone&&onDone();}
    catch(e){sent.current=false;setErr(e.detail||e.message);}setSending(false);};
  useEffect(()=>{if(!paper||result)return;const end=new Date(paper.ends_at).getTime();
    const tick=()=>{const s=Math.max(0,Math.round((end-Date.now())/1000));setLeft(s);if(s<=0)send();};tick();const i=setInterval(tick,1000);return()=>clearInterval(i);},[paper,result]);
  const mm=(s)=>Math.floor(s/60)+':'+String(s%60).padStart(2,'0');
  const answered=paper?paper.questions.filter(q=>picked[q.id]!==undefined).length:0;
  return <Modal open onClose={result||err&&!paper?onClose:()=>toast('Hand in your test first, or wait for the timer.','info')} width="max-w-2xl" title={test.title}
    footer={result||(err&&!paper)?<Btn variant="s" onClick={onClose}>Close</Btn>:<Btn variant="p" icon="check" loading={sending} disabled={!paper} onClick={send}>Hand in ({answered}/{paper?paper.questions.length:0} answered)</Btn>}>
    <div className="space-y-4" data-testid="test-runner">
      {err&&!paper&&<p className="text-sm text-coral" role="alert">{err}</p>}
      {!paper&&!err&&<ListSkel/>}
      {result?<div className="rounded-xl border border-mint/50 bg-mint/10 p-5 text-center" data-testid="test-score"><div className="font-display font-bold text-3xl">{result.correct} / {result.total}</div>
        <p className="text-sm mt-1">{pct(result.correct,result.total)}% — your test is handed in. Your teacher sees the result.</p></div>
      :paper&&<>
        <div className="flex items-center gap-3 sticky top-0 z-10 bg-surface rounded-xl border border-line px-3 py-2"><Icon name="timer" size={16} className="text-violet"/>
          <span className={cls('font-mono font-bold text-lg',left!=null&&left<60&&'text-coral')} data-testid="test-timer">{left==null?'—':mm(left)}</span><span className="text-xs text-mut">left</span></div>
        {paper.instructions&&<p className="text-sm text-mut whitespace-pre-line">{paper.instructions}</p>}
        {err&&<p className="text-xs text-coral" role="alert">{err}</p>}
        {paper.questions.map((q,n)=><fieldset key={q.id} className="rounded-xl border border-line p-3" data-testid="test-q"><legend className="px-1 text-sm font-semibold">{n+1}. {q.question}</legend>
          <div className="space-y-1">{q.options.map((o,i)=><label key={i} className={cls('flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg cursor-pointer text-sm hover:bg-surface2',picked[q.id]===i&&'bg-surface2')}>
            <input type="radio" name={'t'+q.id} checked={picked[q.id]===i} onChange={()=>setPicked(p=>({...p,[q.id]:i}))}/><span>{o}</span></label>)}</div></fieldset>)}</>}
    </div></Modal>;
}

/* ---------- student: the Tests tab ---------- */
function StudentTests({classId}){
  const now=useNow(15000);
  const{data,loading,error,reload}=useAsync(async()=>{const[tests,attempts,subjects]=await Promise.all([Classroom.tests(classId),Classroom.testAttempts(classId),Classroom.subjects(classId)]);return{tests,attempts,subjects};},[classId]);
  const[ask,setAsk]=useState(null);const[run,setRun]=useState(null);
  if(loading&&!data)return <ListSkel/>;if(error)return <LoadError error={error} onRetry={reload}/>;
  const{tests,attempts,subjects}=data;
  if(!tests.length)return <div className="card"><Empty icon="timer" title="No tests yet" body="When your teacher plans a test, it shows up here with the time it opens."/></div>;
  return <div className="space-y-3" data-testid="student-tests">{tests.map(t=>{
    const a=attempts.find(x=>x.test_id===t.id);const st=stateOf(t,now);const sub=subjects.find(s=>s.id===t.subject_id);
    const end=a?Math.min(new Date(t.closes_at).getTime(),new Date(a.started_at).getTime()+t.duration_min*60000):null;
    let right;
    if(a&&a.submitted_at)right=<Chip color="mint">Handed in · {a.correct}/{a.total} ({pct(a.correct,a.total)}%)</Chip>;
    else if(a&&now<end)right=<Btn size="sm" variant="p" icon="play" onClick={()=>setRun(t)}>Continue</Btn>;
    else if(a)right=<Chip color="amber">Not handed in</Chip>;
    else if(st==='upcoming')right=<Chip color="sky">Opens {fmtWhen(t.opens_at)}</Chip>;
    else if(st==='open')right=<Btn size="sm" variant="p" icon="play" onClick={()=>setAsk(t)}>Start test</Btn>;
    else right=<Chip color="coral">Missed</Chip>;
    return <div key={t.id} className="card p-4 flex items-center gap-3 flex-wrap" data-testid="student-test">
      <div className="min-w-0 flex-1"><h3 className="font-display font-semibold">{t.title}</h3>
        <p className="text-xs text-mut">{sub?sub.name+' · ':''}{t.duration_min} min · open {fmtWhen(t.opens_at)} to {fmtWhen(t.closes_at)}</p>
        {t.instructions&&st!=='closed'&&<p className="text-xs text-mut mt-1 whitespace-pre-line">{t.instructions}</p>}</div>{right}</div>;})}
    <Modal open={!!ask} onClose={()=>setAsk(null)} title="Start this test?" footer={<><Btn variant="ghost" onClick={()=>setAsk(null)}>Not yet</Btn><Btn variant="p" icon="play" onClick={()=>{const t=ask;setAsk(null);setRun(t);}}>Start now</Btn></>}>
      <p className="text-sm text-mut">You get <b>{ask&&ask.duration_min} minutes</b> and one attempt. The clock starts the moment you press Start and keeps running even if you close this page.</p></Modal>
    {run&&<TestRunner test={run} onClose={()=>{setRun(null);reload(true);}} onDone={()=>reload(true)}/>}
  </div>;
}

export { StudentTests, TestsTab };
