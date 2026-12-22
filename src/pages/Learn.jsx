import { LinkList } from '../ui/Links.jsx';
import React, { useEffect, useRef, useState } from 'react';
import { LEVELS, LIB_BY_ID, SUBJECT_DEFS, topicsOfSubject } from '../data/library.js';
import { BAND_META, answerText, calcMastery, gradeShort, pickQuizQuestions } from '../engines/learning.js';
import { Sound } from '../lib/sound.js';
import { TTS } from '../lib/tts.js';
import { PALETTE, cls, dayKey, hexA, nowISO } from '../lib/utils.js';
import { store } from '../store/store.js';
import { Icon } from '../ui/Icon.jsx';
import { BandChip, Btn, Chip, Modal, Empty, PageHead, Ring, Seg, useApp, useRows } from '../ui/primitives.jsx';

/* ================= LEARN & QUIZ PAGE ================= */
function LearnPage(){
  const{nav,toast,intent,clearIntent,settings}=useApp();
  const subjects=useRows('subjects'),progress=useRows('learning_progress');
  const[stage,setStage]=useState('pick');const[topic,setTopic]=useState(null);const[level,setLevel]=useState(settings.level||1);
  const[customTopic,setCustomTopic]=useState(null);
  const[quiz,setQuiz]=useState(null);const[qi,setQi]=useState(0);const[answers,setAnswers]=useState([]);
  const[choice,setChoice]=useState(null);const[saText,setSaText]=useState('');const[revealed,setRevealed]=useState(false);
  const[elapsed,setElapsed]=useState(0);const[feedback,setFeedback]=useState(null);const[results,setResults]=useState(null);
  const[exitConfirm,setExitConfirm]=useState(false);const[prevBand,setPrevBand]=useState(null);
  const startRef=useRef(null);const timerRef=useRef(null);const lessonStart=useRef(null);
  useEffect(()=>{if(intent?.topicId){const t=LIB_BY_ID[intent.topicId];if(t){openLesson(t);}clearIntent();}
    else if(intent?.customTopicId){for(const s of store.list('subjects')){const t=(s.topics||[]).find(x=>x.id===intent.customTopicId);if(t){openCustom(t,s);break;}}clearIntent();}},[intent]);
  useEffect(()=>()=>{if(timerRef.current)clearInterval(timerRef.current);},[]);
  const openLesson=(t,lv)=>{setTopic(t);setCustomTopic(null);if(lv!==undefined)setLevel(lv);setStage('lesson');lessonStart.current=Date.now();};
  const openCustom=(ct,subj)=>{setCustomTopic({...ct,subjName:subj.name});setTopic(null);setStage('lesson');lessonStart.current=Date.now();};
  const logLesson=()=>{if(lessonStart.current){const mins=Math.max(1,Math.round((Date.now()-lessonStart.current)/60000));
    store.insert('study_activity',{type:'learn',title:'Studied '+(topic?topic.name:customTopic?.name),minutes:mins,day:dayKey(new Date()),meta:{topic_id:topic?.id}});lessonStart.current=null;}};
  const startQuiz=(excludeIds=[])=>{
    if(!topic)return;logLesson();
    const qs=pickQuizQuestions(topic,5,excludeIds);
    const subj=subjects.find(s=>s.lib===topic.subj);
    const quizRow=store.insert('quizzes',{subject_id:subj?.id||null,topic_id:topic.id,topic_name:topic.name,level,source:'local'});
    const qRows=qs.map((q,i)=>store.insert('quiz_questions',{quiz_id:quizRow.id,ord:i,type:q.t,question:q.q,options:q.o||null,answer:answerText(q),explanation:q.x,concept:q.c}));
    const p=progress.find(x=>x.topic_id===topic.id);setPrevBand(p?{score:p.score,band:p.band}:{score:0,band:'none'});
    setQuiz({row:quizRow,qs,qRows,exclude:qs.map(q=>q.qid)});setQi(0);setAnswers([]);setChoice(null);setSaText('');setRevealed(false);setFeedback(null);setElapsed(0);
    startRef.current=Date.now();setStage('quiz');
    timerRef.current=setInterval(()=>setElapsed(Math.round((Date.now()-startRef.current)/1000)),1000);
  };
  const current=quiz?quiz.qs[qi]:null;
  const submitAnswer=()=>{
    if(!current||revealed)return;
    let correct=false,given='';
    if(current.t==='mcq'){if(choice===null)return;correct=choice===current.a;given=current.o[choice];}
    else if(current.t==='tf'){if(choice===null)return;correct=choice===current.a;given=choice?'True':'False';}
    else{if(!saText.trim())return;const g=gradeShort(current,saText);correct=g.correct;given=saText.trim();}
    setRevealed(true);setFeedback(correct?'correct':'wrong');
    Sound.play(correct?'correct':'wrong');
    setAnswers(a=>[...a,{q:current,qRow:quiz.qRows[qi],given,correct}]);
  };
  const next=()=>{
    if(qi+1<quiz.qs.length){setQi(qi+1);setChoice(null);setSaText('');setRevealed(false);setFeedback(null);return;}
    finishQuiz();
  };
  const finishQuiz=()=>{
    clearInterval(timerRef.current);
    const duration=Math.round((Date.now()-startRef.current)/1000);
    const correct=answers.filter(a=>a.correct).length;const score=Math.round(correct/quiz.qs.length*100);
    const attempt=store.insert('quiz_attempts',{quiz_id:quiz.row.id,topic_id:topic.id,topic_name:topic.name,subject_id:quiz.row.subject_id,score,correct_count:correct,total:quiz.qs.length,duration_s:duration});
    answers.forEach(a=>store.insert('quiz_answers',{attempt_id:attempt.id,question_id:a.qRow.id,answer:a.given,correct:a.correct}));
    answers.filter(a=>!a.correct).forEach(a=>store.insert('mistakes',{source:'quiz',topic_id:topic.id,topic_name:topic.name,subject_id:quiz.row.subject_id,question:a.q.q,given_answer:a.given,correct_answer:answerText(a.q),concept:a.q.c,resolved:false}));
    // mastery — deterministic formula, never AI
    const atts=store.list('quiz_attempts').filter(a=>a.topic_id===topic.id).sort((a,b)=>b.created_at.localeCompare(a.created_at));
    const m=calcMastery(atts);
    const existing=store.list('learning_progress').find(p=>p.topic_id===topic.id);
    const trend=[...(existing?.trend||[]),score].slice(-8);
    if(existing)store.update('learning_progress',existing.id,{score:m.score,band:m.band,attempts:atts.length,trend,last_attempt_at:nowISO()});
    else store.insert('learning_progress',{topic_id:topic.id,topic_name:topic.name,subject_id:quiz.row.subject_id,score:m.score,band:m.band,attempts:atts.length,trend,last_attempt_at:nowISO()});
    store.insert('study_activity',{type:'quiz',title:'Scored '+score+'% on '+topic.name,minutes:Math.max(1,Math.round(duration/60)),day:dayKey(new Date()),meta:{topic_id:topic.id,score}});
    Sound.play('complete');
    setResults({score,correct,duration,mastery:m,weak:[...new Set(answers.filter(a=>!a.correct).map(a=>a.q.c))]});
    setStage('results');
  };
  const exitQuiz=()=>{clearInterval(timerRef.current);setQuiz(null);setStage('lesson');setExitConfirm(false);toast('Attempt discarded — nothing was saved.','info');};
  const nextTopic=()=>{const sib=topicsOfSubject(topic.subj);const i=sib.findIndex(t=>t.id===topic.id);openLesson(sib[(i+1)%sib.length]);};
  const realAccount=store.engine==='cloud';const[showSample,setShowSample]=useState(false);const showLib=!realAccount||showSample;
  const catalog=Object.entries(SUBJECT_DEFS).map(([key,def])=>({...def,key,topics:topicsOfSubject(key)}));
  const customSubjects=subjects.filter(s=>(s.topics||[]).length>0);
  /* ---- PICK ---- */
  if(stage==='pick')return <div>
    <PageHead title="Learn & Quiz" sub="Learn → Quiz → Improve · the loop that builds real mastery"/>
    {realAccount&&customSubjects.length===0&&<div className="card" data-testid="learn-empty"><Empty icon="cap" title="No topics yet" body="Your topics appear here when you add a subject with topics, or when your teacher publishes lessons in a class you joined." cta="Open My Subjects" onCta={()=>nav('/app/subjects')}/></div>}
    {realAccount&&<div className="card px-4 py-3 mb-5 flex items-center gap-3 flex-wrap">
      <Icon name="library" size={17} className="text-mut"/><span className="text-sm flex-1 text-mut">{showSample?'Showing the built-in sample lessons (Python, Calculus, Data Structures, Linear Algebra).':'Want practice material? The app includes optional sample lessons for university subjects.'}</span>
      <Btn size="sm" variant="s" onClick={()=>setShowSample(v=>!v)} data-testid="toggle-sample">{showSample?'Hide sample lessons':'Show sample lessons'}</Btn></div>}
    {!realAccount&&<div className="card px-4 py-3 mb-5 flex items-center gap-3 flex-wrap" style={{borderColor:hexA(PALETTE.mint,0.35),background:hexA(PALETTE.mint,0.05)}}>
      <Icon name="library" size={17} className="text-mint"/><span className="text-sm flex-1"><b>17-topic offline library</b> — real lessons, worked examples and 102 quiz questions. Works before any API key exists.</span>
      <Chip color="mint"><Icon name="database" size={10}/>Local engine</Chip></div>}
    <div className="space-y-5">
      {showLib&&catalog.map(c=><div key={c.key} className="card p-5">
        <div className="flex items-center gap-3 mb-4">
          <span className="w-10 h-10 rounded-xl flex items-center justify-center" style={{background:hexA(PALETTE[c.color],0.16),color:PALETTE[c.color]}}><Icon name={c.icon} size={19}/></span>
          <div className="flex-1"><h3 className="font-display font-semibold">{c.name}</h3><div className="text-[11px] text-mut">{c.topics.length} topics · 3 levels each</div></div>
          {!subjects.some(s=>s.lib===c.key)&&<Btn size="sm" variant="s" icon="plus" onClick={()=>{store.insert('subjects',{name:c.name,color:c.color,icon:c.icon,lib:c.key,position:subjects.length,topics:[]});toast(c.name+' added to My Subjects.','success');}}>Add to subjects</Btn>}
        </div>
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2">
          {c.topics.map(t=>{const p=progress.find(x=>x.topic_id===t.id);
            return <button key={t.id} onClick={()=>openLesson(t)} className="flex items-center gap-2.5 px-3.5 py-3 rounded-xl border border-line bg-surface2 hover:border-violet hover:bg-violet/5 text-left transition-all focus-ring group">
              <Icon name="cap" size={15} className="text-mut group-hover:text-violet shrink-0"/><span className="text-sm font-medium flex-1 truncate">{t.name}</span>
              {p?<BandChip band={p.band}/>:<Chip color="sky" className="!text-[9px]">New</Chip>}</button>;})}
        </div></div>)}
      {customSubjects.map(s=><div key={s.id} className="card p-5">
        <div className="flex items-center gap-3 mb-3"><span className="w-9 h-9 rounded-xl flex items-center justify-center" style={{background:hexA(PALETTE[s.color],0.16),color:PALETTE[s.color]}}><Icon name={s.icon} size={17}/></span>
          <h3 className="font-display font-semibold flex-1">{s.name}</h3><Chip color="cyan">Custom topics</Chip></div>
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2">{s.topics.map(t=><button key={t.id} onClick={()=>openCustom(t,s)} className="flex items-center gap-2 px-3.5 py-3 rounded-xl border border-line bg-surface2 hover:border-violet text-left text-sm font-medium transition-all focus-ring"><Icon name="bookmark" size={14} className="text-mut"/>{t.name}</button>)}</div>
      </div>)}
    </div>
  </div>;
  /* ---- LESSON ---- */
  if(stage==='lesson'){
    if(customTopic)return <div>
      <button className="flex items-center gap-1 text-xs font-semibold text-mut hover:text-violet mb-4" onClick={()=>setStage('pick')}><Icon name="chevL" size={13}/>All topics</button>
      <PageHead title={customTopic.name} sub={customTopic.subjName+' · custom topic'}/>
      <div className="card p-6 max-w-3xl">
        <Chip color="cyan" className="mb-3"><Icon name="database" size={10}/>Study scaffold · local</Chip>
        <p className="text-sm leading-relaxed mb-4">This is a custom topic, so the offline library has no pre-written lesson for it — and I won't invent one. Here's a proven retrieval-practice scaffold to study it actively:</p>
        <ol className="space-y-3 text-sm">{['Write a one-sentence definition from memory, then check it against your notes.','List 3 key facts or rules. Cover them and recall each aloud.','Work one concrete example end-to-end without looking.','Explain where this is used in a real problem or project.','Write the mistake a beginner would make — and the fix.'].map((s,i)=><li key={i} className="flex gap-3"><span className="w-6 h-6 rounded-full bg-violet/15 text-violet font-bold text-xs flex items-center justify-center shrink-0">{i+1}</span><span className="text-mut">{s}</span></li>)}</ol>
        <div className="flex gap-2 mt-6 flex-wrap">
          <Btn variant="p" icon="chat" onClick={()=>nav('/app/assistant',{ask:'Explain '+customTopic.name})}>Ask the assistant</Btn>
          <Btn variant="s" icon="network" onClick={()=>nav('/app/mindmaps')}>Map it out</Btn></div>
        <LinkList links={customTopic.links} heading="Your links"/>
        <p className="text-[11px] text-mut mt-4">Custom topics are studied with the assistant (using your own AI key); the 17 built-in topics quiz fully offline.</p>
      </div></div>;
    const t=topic;
    return <div>
      <button className="flex items-center gap-1 text-xs font-semibold text-mut hover:text-violet mb-4" onClick={()=>{logLesson();setStage('pick');}}><Icon name="chevL" size={13}/>All topics</button>
      <div className="flex flex-wrap items-start justify-between gap-3 mb-5">
        <div><h1 className="font-display font-bold text-2xl">{t.name}</h1><p className="text-sm text-mut mt-0.5">{SUBJECT_DEFS[t.subj].name} · <Chip color="violet" className="!text-[9px] align-middle"><Icon name="database" size={9}/>Local engine</Chip></p></div>
        <Seg options={LEVELS.map((l,i)=>({value:i,label:l}))} value={level} onChange={setLevel}/>
      </div>
      <div className="grid lg:grid-cols-3 gap-4 max-w-6xl">
        <div className="lg:col-span-2 space-y-4">
          <div className="card p-6">
            <div className="flex items-center gap-2 mb-3"><Icon name="bookOpen" size={17} className="text-violet"/><h3 className="font-display font-semibold">Explanation — {LEVELS[level]}</h3></div>
            <p className="text-[15px] leading-relaxed">{t.levels[level]}</p></div>
          <div className="card p-6">
            <div className="flex items-center gap-2 mb-3"><Icon name="code" size={17} className="text-cyan"/><h3 className="font-display font-semibold">Worked example — {t.example.title}</h3></div>
            <pre className="code bg-surface2 border border-line rounded-xl p-4 mb-3">{t.example.steps.join('\n')}</pre>
            <p className="text-sm text-mut flex gap-2"><Icon name="bulb" size={15} className="text-amber shrink-0 mt-0.5"/>{t.example.note}</p></div>
          <div className="grid sm:grid-cols-2 gap-4">
            <div className="card p-5"><div className="flex items-center gap-2 mb-2"><Icon name="rocket" size={15} className="text-mint"/><h4 className="font-display font-semibold text-sm">Real-world use</h4></div>
              <p className="text-sm text-mut leading-relaxed">{t.world}</p></div>
            <div className="card p-5" style={{borderColor:hexA(PALETTE.coral,0.3)}}><div className="flex items-center gap-2 mb-2"><Icon name="warn" size={15} className="text-coral"/><h4 className="font-display font-semibold text-sm">Common mistake</h4></div>
              <p className="text-sm text-mut leading-relaxed mb-2">{t.mistake.wrong}</p>
              <p className="text-sm leading-relaxed" style={{color:'var(--mint-t)'}}><b>Fix:</b> {t.mistake.fix}</p></div>
          </div>
        </div>
        <div className="space-y-4">
          <div className="card p-5"><div className="flex items-center gap-2 mb-3"><Icon name="zap" size={15} className="text-amber"/><h4 className="font-display font-semibold text-sm">Key points</h4></div>
            <ul className="space-y-3">{t.points.map((p,i)=><li key={i} className="text-sm"><span className="font-semibold">{p.h}</span><span className="block text-xs text-mut mt-0.5">{p.d}</span></li>)}</ul></div>
          <div className="card p-5 text-center" style={{borderColor:hexA(PALETTE.violet,0.45),background:'linear-gradient(160deg,'+hexA(PALETTE.violet,.1)+','+hexA(PALETTE.magenta,.06)+')'}}>
            <Icon name="cap" size={26} className="text-violet mx-auto mb-2"/>
            <h4 className="font-display font-bold mb-1">Ready to prove it?</h4>
            <p className="text-xs text-mut mb-4">5 questions · MCQ, True/False & short answer · every wrong answer explained.</p>
            <Btn variant="g" size="lg" icon="zap" className="w-full" onClick={()=>startQuiz()}>Start 5-question quiz</Btn>
            <button className="text-[11px] text-mut hover:text-violet mt-3 flex items-center gap-1 mx-auto" onClick={()=>{TTS.load(t.levels[level]);TTS.play();toast('Reading the lesson aloud.','info');}}><Icon name="headphones" size={12}/>Listen to this lesson</button>
          </div>
        </div>
      </div>
    </div>;
  }
  /* ---- QUIZ ---- */
  if(stage==='quiz'&&current)return <div className="max-w-2xl mx-auto">
    <div className="flex items-center justify-between mb-4">
      <Btn size="sm" variant="ghost" icon="x" onClick={()=>setExitConfirm(true)}>Exit</Btn>
      <div className="flex items-center gap-3">
        <span className="text-xs font-mono text-mut flex items-center gap-1"><Icon name="timer" size={13}/>{Math.floor(elapsed/60)}:{String(elapsed%60).padStart(2,'0')}</span>
        <span className="text-sm font-display font-semibold">Question {qi+1}<span className="text-mut"> / {quiz.qs.length}</span></span></div></div>
    <div className="h-1.5 rounded-full bg-surface2 mb-6 overflow-hidden"><div className="h-full rounded-full transition-all duration-500" style={{width:((qi+(revealed?1:0))/quiz.qs.length*100)+'%',background:'linear-gradient(90deg,#0D8576,#F4A62A,#E85D75)'}}/></div>
    <div className={cls('card p-6',feedback==='wrong'&&'shake',feedback==='correct'&&'pulse-ok')} key={qi}>
      <div className="flex items-center gap-2 mb-4">
        <Chip color={current.t==='mcq'?'violet':current.t==='tf'?'cyan':'magenta'}>{current.t==='mcq'?'Multiple choice':current.t==='tf'?'True or False':'Short answer'}</Chip>
        <Chip color="sky">{current.c}</Chip></div>
      <h2 className="font-display font-semibold text-lg mb-5 leading-snug">{current.q}</h2>
      {current.t==='mcq'&&<div className="space-y-2">{current.o.map((o,i)=>{
        let style='border-line bg-surface2 hover:border-violet';
        if(revealed){if(i===current.a)style='border-mint bg-mint/10';else if(i===choice)style='border-coral bg-coral/10';else style='border-line bg-surface2 opacity-50';}
        else if(choice===i)style='border-violet bg-violet/10';
        return <button key={i} disabled={revealed} onClick={()=>setChoice(i)} className={cls('w-full flex items-center gap-3 px-4 py-3 rounded-xl border text-left text-sm font-medium transition-all focus-ring',style)}>
          <span className={cls('w-6 h-6 rounded-lg border flex items-center justify-center text-xs font-bold shrink-0',revealed&&i===current.a?'bg-mint border-mint text-white':choice===i&&!revealed?'bg-violet border-violet text-white':'border-line2 text-mut')}>{revealed&&i===current.a?<Icon name="check" size={12}/>:String.fromCharCode(65+i)}</span>
          <span className="flex-1">{o}</span>{revealed&&i===choice&&i!==current.a&&<Icon name="x" size={14} className="text-coral"/>}</button>;})}</div>}
      {current.t==='tf'&&<div className="grid grid-cols-2 gap-3">{[true,false].map(v=>{
        let style='border-line bg-surface2 hover:border-violet';
        if(revealed){if(v===current.a)style='border-mint bg-mint/10';else if(v===choice)style='border-coral bg-coral/10';else style='border-line opacity-50';}
        else if(choice===v)style='border-violet bg-violet/10';
        return <button key={String(v)} disabled={revealed} onClick={()=>setChoice(v)} className={cls('py-4 rounded-xl border font-display font-bold text-lg transition-all focus-ring',style)}>{v?'True':'False'}</button>;})}</div>}
      {current.t==='sa'&&<div>
        <textarea className="inp min-h-[90px]" placeholder="Type your answer in your own words — key ideas are what count." value={saText} onChange={e=>setSaText(e.target.value)} disabled={revealed}/>
        {revealed&&<div className="mt-3 rounded-xl border border-line bg-surface2 p-3.5 text-sm"><span className="font-semibold text-xs uppercase tracking-wide text-mut block mb-1">Model answer</span>{current.a}</div>}</div>}
      {revealed&&<div className={cls('mt-5 rounded-xl p-4 border pop-in')} style={{borderColor:hexA(PALETTE[feedback==='correct'?'mint':'coral'],0.4),background:hexA(PALETTE[feedback==='correct'?'mint':'coral'],0.07)}}>
        <div className="flex items-center gap-2 font-display font-semibold text-sm mb-1" style={{color:`var(--${feedback==='correct'?'mint':'coral'}-t)`}}>
          <Icon name={feedback==='correct'?'checkCircle':'warn'} size={16}/>{feedback==='correct'?'Correct!':'Not quite.'}</div>
        <p className="text-sm text-mut leading-relaxed">{current.x}</p></div>}
      <div className="flex justify-end mt-6">
        {!revealed?<Btn variant="p" size="lg" icon="check" onClick={submitAnswer} disabled={current.t==='sa'?!saText.trim():choice===null}>Check answer</Btn>
        :<Btn variant="g" size="lg" icon={qi+1<quiz.qs.length?'arrowR':'award'} onClick={next}>{qi+1<quiz.qs.length?'Next question':'See results'}</Btn>}
      </div>
    </div>
    <Modal open={exitConfirm} onClose={()=>setExitConfirm(false)} title="Leave this quiz?" footer={<><Btn variant="ghost" onClick={()=>setExitConfirm(false)}>Keep going</Btn><Btn variant="danger" onClick={exitQuiz}>Discard attempt</Btn></>}>
      <p className="text-sm text-mut">Your answers so far won't be saved. The mastery formula only counts finished attempts.</p></Modal>
  </div>;
  /* ---- RESULTS ---- */
  if(stage==='results'&&results){const r=results;
    return <div className="max-w-3xl mx-auto">
      <div className="card p-6 sm:p-8 text-center mb-4" style={{background:'linear-gradient(160deg,'+hexA(PALETTE.violet,.12)+','+hexA(PALETTE.cyan,.06)+')'}}>
        <div className="flex justify-center mb-3"><Ring value={r.score} size={110} stroke={9} color={r.score>=80?PALETTE.mint:r.score>=55?PALETTE.amber:PALETTE.coral} label="score"/></div>
        <h1 className="font-display font-bold text-2xl mb-1">{r.score>=80?'Excellent work!':r.score>=55?'Solid — keep pushing.':'This one needs repair.'}</h1>
        <p className="text-sm text-mut mb-4">{r.correct}/{quiz.qs.length} correct · {Math.floor(r.duration/60)}m {r.duration%60}s · saved to your record</p>
        <div className="flex items-center justify-center gap-3 flex-wrap">
          <div className="flex items-center gap-2 text-xs"><span className="text-mut">Mastery:</span><BandChip band={prevBand.band}/><span className="font-mono text-mut">{prevBand.score}</span>
            <Icon name="arrowR" size={13} className="text-violet"/><BandChip band={r.mastery.band}/><span className="font-mono font-bold" style={{color:`var(--${BAND_META[r.mastery.band].color}-t)`}}>{r.mastery.score}</span></div>
          <Chip color="violet" className="!text-[9px]">0.5·newest + 0.3·2nd + 0.2·3rd</Chip></div>
      </div>
      <div className="card p-5 mb-4">
        <h3 className="font-display font-semibold flex items-center gap-2 mb-3"><Icon name="list" size={16} className="text-cyan"/>Every question, reviewed</h3>
        <div className="space-y-2">{answers.map((a,i)=><details key={i} className={cls('rounded-xl border overflow-hidden')} style={{borderColor:hexA(PALETTE[a.correct?'mint':'coral'],0.35)}}>
          <summary className="flex items-center gap-2.5 px-4 py-3 cursor-pointer text-sm font-medium hover:bg-surface2 list-none">
            <Icon name={a.correct?'checkCircle':'x'} size={15} className={a.correct?'text-mint':'text-coral'} style={{flexShrink:0}}/>
            <span className="flex-1 lineclamp2">{a.q.q}</span><Chip color={a.correct?'mint':'coral'} className="!text-[9px]">{a.correct?'Correct':'Wrong'}</Chip></summary>
          <div className="px-4 pb-4 pt-1 text-sm space-y-1.5 border-t border-line bg-surface2">
            <p><span className="text-mut text-xs">Your answer:</span> {a.given}</p>
            {!a.correct&&<p style={{color:'var(--mint-t)'}}><span className="text-xs">Correct answer:</span> {answerText(a.q)}</p>}
            <p className="text-mut text-xs leading-relaxed pt-1">{a.q.x}</p></div>
        </details>)}</div></div>
      {r.weak.length>0&&<div className="card p-5 mb-4" style={{borderColor:hexA(PALETTE.amber,0.35)}}>
        <h3 className="font-display font-semibold flex items-center gap-2 mb-2"><Icon name="target" size={16} className="text-amber"/>Weak concepts detected</h3>
        <div className="flex gap-2 flex-wrap">{r.weak.map(w=><Chip key={w} color="amber">{w}</Chip>)}</div>
        <p className="text-xs text-mut mt-2">These were logged to your Mistake Detective record and drive the repair plan below.</p></div>}
      <h3 className="font-display font-semibold mb-3 flex items-center gap-2"><Icon name="wand" size={16} className="text-magenta"/>Your repair plan</h3>
      <div className="grid sm:grid-cols-3 gap-3">
        <div className="card card-h p-4"><Icon name="bookOpen" size={20} className="text-cyan mb-2"/>
          <h4 className="font-semibold text-sm mb-1">Relearn, easier</h4><p className="text-xs text-mut mb-3">Re-read the explanation one level simpler, with the worked example.</p>
          <Btn size="sm" variant="s" className="w-full" onClick={()=>openLesson(topic,Math.max(0,level-1))}>Relearn at {LEVELS[Math.max(0,level-1)]}</Btn></div>
        <div className="card card-h p-4" style={{borderColor:hexA(PALETTE.violet,0.4)}}><Icon name="shuffle" size={20} className="text-violet mb-2"/>
          <h4 className="font-semibold text-sm mb-1">Retry a new variant</h4><p className="text-xs text-mut mb-3">Fresh question mix — the unused bank question comes in first.</p>
          <Btn size="sm" variant="p" className="w-full" onClick={()=>startQuiz(quiz.exclude)}>New variant quiz</Btn></div>
        <div className="card card-h p-4"><Icon name="arrowR" size={20} className="text-mint mb-2"/>
          <h4 className="font-semibold text-sm mb-1">Move to next topic</h4><p className="text-xs text-mut mb-3">Keep momentum — the next topic in {SUBJECT_DEFS[topic.subj].name}.</p>
          <Btn size="sm" variant="s" className="w-full" onClick={nextTopic}>Next topic</Btn></div>
      </div>
      <div className="flex justify-center gap-2 mt-6">
        <Btn variant="ghost" icon="trendUp" onClick={()=>nav('/app/progress')}>See my progress</Btn>
        <Btn variant="ghost" icon="grid" onClick={()=>setStage('pick')}>All topics</Btn></div>
    </div>;
  }
  return null;
}

export { LearnPage };
