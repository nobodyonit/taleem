import React, { useEffect, useRef, useState } from 'react';
import { Classroom } from './api.js';
import { ListSkel } from './ui.jsx';
import { cls } from '../lib/utils.js';
import { Icon } from '../ui/Icon.jsx';
import { Btn, Chip, Field, IBtn, Modal, useApp } from '../ui/primitives.jsx';

/* ================= QUIZZES AND TESTS: shared pieces =================
   - QuestionEditor: a teacher writes multiple-choice questions (used for topic quizzes and for special tests)
   - TopicQuiz: a student takes a topic's quiz (the teacher's, or one the student's own AI makes). 70% or more = learned
   - fmtWhen / toLocalInput: date and time helpers */
const PASS=70;
const fmtWhen=(iso)=>{try{return new Date(iso).toLocaleString([],{weekday:'short',day:'numeric',month:'short',hour:'numeric',minute:'2-digit'});}catch(_){return '';}};
const toLocalInput=(iso)=>{const d=new Date(iso);const p=(n)=>String(n).padStart(2,'0');return d.getFullYear()+'-'+p(d.getMonth()+1)+'-'+p(d.getDate())+'T'+p(d.getHours())+':'+p(d.getMinutes());};

/* ---------- teacher: write the questions ---------- */
function QuestionEditor({open,onClose,title,note,load,save,remove,locked,explain,onChanged}){
  const{toast}=useApp();
  const[rows,setRows]=useState(null);const[edit,setEdit]=useState(null);const[busy,setBusy]=useState(false);const[err,setErr]=useState('');
  const reload=async()=>{try{setRows(await load());}catch(e){toast(e.detail||e.message,'error');setRows([]);}};
  useEffect(()=>{if(open){setRows(null);setEdit(null);setErr('');reload();}},[open]);
  const blank=()=>({question:'',options:['','','',''],answer:0,explanation:''});
  const submit=async()=>{
    const q=edit.question.trim();if(!q){setErr('Write the question.');return;}
    const idx=edit.options.map((o,i)=>({o:o.trim(),i})).filter(x=>x.o);
    if(idx.length<2){setErr('Give at least two answer options.');return;}
    const correct=idx.findIndex(x=>x.i===edit.answer);if(correct<0){setErr('Pick the correct answer — it must not be an empty option.');return;}
    setBusy(true);setErr('');
    try{await save({id:edit.id,question:q,options:idx.map(x=>x.o),answer:correct,explanation:edit.explanation},rows.length);setEdit(null);await reload();onChanged&&onChanged();}
    catch(e){setErr(e.detail||e.message);}setBusy(false);};
  const del=async(r)=>{try{await remove(r.id);await reload();onChanged&&onChanged();}catch(e){toast(e.detail||e.message,'error');}};
  const startEdit=(r)=>{const o=[...r.options];while(o.length<4)o.push('');setEdit({id:r.id,question:r.question,options:o,answer:r.answer,explanation:r.explanation||''});setErr('');};
  return <Modal open={open} onClose={onClose} width="max-w-2xl" title={title} footer={<Btn variant="s" onClick={onClose}>Done</Btn>}>
    <div className="space-y-4" data-testid="question-editor">
      {note&&<p className="text-sm text-mut">{note}</p>}
      {locked&&<p className="text-xs rounded-xl border border-line bg-surface2 px-3 py-2 flex items-center gap-2"><Icon name="lock" size={13}/>This test has opened, so its questions can no longer be changed.</p>}
      {rows===null?<ListSkel/>:rows.length===0&&!edit?<p className="text-sm text-mut py-4 text-center">No questions yet.</p>
      :<div className="space-y-2">{rows.map((r,n)=><div key={r.id} className="rounded-xl border border-line p-3" data-testid="q-row">
        <div className="flex items-start gap-2"><span className="text-xs font-bold text-mut mt-0.5">{n+1}.</span><p className="flex-1 text-sm font-medium">{r.question}</p>
          {!locked&&<><IBtn icon="pencil" label={'Edit question '+(n+1)} size={13} onClick={()=>startEdit(r)}/><IBtn icon="trash" label={'Delete question '+(n+1)} size={13} onClick={()=>del(r)}/></>}</div>
        <ul className="mt-1.5 ml-5 space-y-0.5">{r.options.map((o,i)=><li key={i} className={cls('text-xs flex items-center gap-1.5',i===r.answer?'font-semibold text-mint':'text-mut')}><Icon name={i===r.answer?'checkCircle':'dot'} size={11}/>{o}</li>)}</ul></div>)}</div>}
      {edit?<div className="rounded-xl border border-violet/40 p-3 space-y-3" data-testid="q-form">
        <Field label="Question"><textarea className="inp min-h-[70px]" maxLength={500} value={edit.question} onChange={e=>setEdit(x=>({...x,question:e.target.value}))} aria-label="Question" autoFocus/></Field>
        <div className="space-y-2"><span className="block text-xs font-semibold text-mut">Answer options — tick the correct one</span>
          {edit.options.map((o,i)=><div key={i} className="flex items-center gap-2"><input type="radio" name="correct" checked={edit.answer===i} onChange={()=>setEdit(x=>({...x,answer:i}))} aria-label={'Option '+(i+1)+' is correct'}/>
            <input className="inp flex-1" maxLength={200} value={o} onChange={e=>setEdit(x=>({...x,options:x.options.map((y,j)=>j===i?e.target.value:y)}))} placeholder={'Option '+(i+1)+(i>1?' (optional)':'')} aria-label={'Option '+(i+1)}/></div>)}</div>
        {explain&&<Field label="Why it is right (optional)" hint="Shown to the student after they answer."><input className="inp" maxLength={500} value={edit.explanation} onChange={e=>setEdit(x=>({...x,explanation:e.target.value}))} aria-label="Explanation"/></Field>}
        {err&&<p className="text-xs text-coral" role="alert">{err}</p>}
        <div className="flex gap-2 justify-end"><Btn variant="ghost" onClick={()=>setEdit(null)}>Cancel</Btn><Btn variant="p" icon="check" loading={busy} onClick={submit}>Save question</Btn></div></div>
      :!locked&&<Btn variant="s" icon="plus" onClick={()=>{setEdit(blank());setErr('');}}>Add a question</Btn>}
    </div></Modal>;
}

/* ---------- student: take a topic's quiz ---------- */
const aiMessage=(e,nav)=>{
  const c=e&&e.message;
  if(c==='ai-off-by-school')return 'Your school has turned off the AI helper, so only quizzes from your teacher are available.';
  if(c==='no-key')return 'Add an AI key in Settings (Gemini is free) and the AI can make a quiz from this lesson.';
  if(c==='no-backend')return 'The AI quiz needs the online version of Taleem Nest.';
  if(c==='no-lesson')return 'This topic has no lesson text yet, so the AI has nothing to make a quiz from.';
  return (e&&e.detail)||'The AI could not make a quiz right now. Try again.';
};
function TopicQuiz({topic,classId,best,onPassed}){
  const{aiAllowed,nav}=useApp();
  const[stage,setStage]=useState('idle');            // idle | loading | run | sending | result
  const[teacherN,setTeacherN]=useState(null);
  const[run,setRun]=useState(null);                   // {source,questions}
  const[picked,setPicked]=useState({});const[result,setResult]=useState(null);const[msg,setMsg]=useState('');
  const mounted=useRef(true);useEffect(()=>()=>{mounted.current=false;},[]);
  useEffect(()=>{let live=true;setTeacherN(null);setStage('idle');setRun(null);setResult(null);
    Classroom.quiz(topic.id).then(q=>{if(live)setTeacherN(q.length);}).catch(()=>{if(live)setTeacherN(0);});return()=>{live=false;};},[topic.id]);
  const begin=async(source)=>{setMsg('');setStage('loading');setPicked({});setResult(null);
    try{
      const qs=source==='teacher'?await Classroom.quiz(topic.id):(await Classroom.aiQuiz(topic,5)).map((q,i)=>({...q,id:'ai'+i}));
      if(!qs.length){setStage('idle');setMsg('There are no questions yet.');return;}
      setRun({source,questions:qs});setStage('run');
    }catch(e){setStage('idle');setMsg(source==='ai'?aiMessage(e,nav):(e.detail||e.message));}};
  const finish=async()=>{setStage('sending');
    try{
      let res;
      if(run.source==='teacher'){res=await Classroom.submitQuiz(topic.id,picked);}
      else{
        const results=run.questions.map(q=>({id:q.id,given:picked[q.id]??null,answer:q.answer,correct:picked[q.id]===q.answer,explanation:q.explanation||''}));
        const correct=results.filter(r=>r.correct).length;const out=await Classroom.recordAiQuiz(topic.id,correct,results.length);
        res={score:out.score,correct,total:results.length,passed:out.passed,results};
      }
      setResult(res);setStage('result');if(res.passed)onPassed&&onPassed(res);
    }catch(e){setStage('run');setMsg(e.detail||e.message);}};
  const allAnswered=run&&run.questions.every(q=>picked[q.id]!==undefined);
  return <div className="card p-5 sm:p-6" data-testid="topic-quiz">
    <div className="flex items-center gap-2 flex-wrap mb-1"><Icon name="target" size={16} className="text-violet"/><h3 className="font-display font-semibold">Quiz</h3>
      {best!=null&&<span data-testid="best-score"><Chip color={best>=PASS?'mint':'amber'} className="!text-[10px]">Best score {best}%</Chip></span>}</div>
    {stage==='idle'&&<>
      <p className="text-xs text-mut mb-3">Score {PASS}% or more and this topic counts as learned — even if you have not read the lesson here.</p>
      <div className="flex flex-wrap gap-2 items-center">
        {teacherN===null?<span className="text-xs text-mut">Checking for a quiz…</span>
        :teacherN>0?<Btn variant="p" icon="play" onClick={()=>begin('teacher')}>Take the quiz ({teacherN} question{teacherN===1?'':'s'})</Btn>
        :aiAllowed?<><Btn variant="p" icon="wand" onClick={()=>begin('ai')}>Make a quiz with AI</Btn><span className="text-xs text-mut">Your teacher has not added questions, so your own AI writes them from the lesson.</span></>
        :<span className="text-xs text-mut" data-testid="no-quiz">Your teacher has not added a quiz for this topic yet.</span>}
      </div>
      {msg&&<p className="text-xs text-coral mt-2" role="alert">{msg}</p>}</>}
    {stage==='loading'&&<p className="text-sm text-mut flex items-center gap-2"><Icon name="loader" size={14} className="animate-spin"/>Getting your questions…</p>}
    {(stage==='run'||stage==='sending')&&run&&<div className="space-y-4 mt-2">
      {run.source==='ai'&&<p className="text-[11px] text-mut flex items-center gap-1.5"><Icon name="wand" size={11}/>Written by your AI from this lesson. Check anything that looks odd with your teacher.</p>}
      {run.questions.map((q,n)=><fieldset key={q.id} className="rounded-xl border border-line p-3" data-testid="quiz-q"><legend className="px-1 text-sm font-semibold">{n+1}. {q.question}</legend>
        <div className="space-y-1">{q.options.map((o,i)=><label key={i} className={cls('flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg cursor-pointer text-sm hover:bg-surface2',picked[q.id]===i&&'bg-surface2')}>
          <input type="radio" name={'q'+q.id} checked={picked[q.id]===i} onChange={()=>setPicked(p=>({...p,[q.id]:i}))}/><span>{o}</span></label>)}</div></fieldset>)}
      {msg&&<p className="text-xs text-coral" role="alert">{msg}</p>}
      <div className="flex gap-2"><Btn variant="p" icon="check" disabled={!allAnswered} loading={stage==='sending'} onClick={finish}>Hand in</Btn><Btn variant="ghost" onClick={()=>{setStage('idle');setRun(null);}}>Cancel</Btn></div></div>}
    {stage==='result'&&result&&<div className="space-y-3 mt-2" data-testid="quiz-result">
      <div className={cls('rounded-xl p-4 border',result.passed?'border-mint/50 bg-mint/10':'border-amber/50 bg-amber/10')}>
        <div className="font-display font-bold text-2xl" data-testid="quiz-score">{result.score}%</div>
        <p className="text-sm">{result.correct} of {result.total} right. {result.passed?'You passed — this topic is now marked as learned.':'You need '+PASS+'% to count this topic as learned. Read the lesson and try again.'}</p></div>
      <div className="space-y-2">{run.questions.map((q,n)=>{const r=result.results.find(x=>x.id===q.id)||{};
        return <div key={q.id} className="rounded-xl border border-line p-3 text-sm"><div className="flex items-start gap-2"><Icon name={r.correct?'checkCircle':'x'} size={15} className={r.correct?'text-mint mt-0.5':'text-coral mt-0.5'}/><span className="font-medium">{n+1}. {q.question}</span></div>
          <p className="text-xs text-mut mt-1 ml-6">{r.correct?'Your answer: ':'Your answer: '}{r.given!=null?q.options[r.given]:'— none —'}{!r.correct&&<> · Right answer: <b className="text-mint">{q.options[r.answer]}</b></>}</p>
          {r.explanation&&<p className="text-xs text-mut mt-0.5 ml-6">{r.explanation}</p>}</div>;})}</div>
      <div className="flex gap-2"><Btn variant="s" icon="refresh" onClick={()=>begin(run.source)}>{run.source==='ai'?'New AI quiz':'Try again'}</Btn><Btn variant="ghost" onClick={()=>{setStage('idle');setRun(null);setResult(null);}}>Close</Btn></div></div>}
  </div>;
}

export { PASS, QuestionEditor, TopicQuiz, fmtWhen, toLocalInput };
