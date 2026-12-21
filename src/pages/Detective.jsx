import React, { useState } from 'react';
import { AI } from '../ai/assistant.js';
import { CPP_EXAMPLE, JAVA_EXAMPLE, JS_EXAMPLE, MATH_EXAMPLE, PY_EXAMPLE, SQL_EXAMPLE, analyzeCode } from '../engines/codeDetective.js';
import { analyzeMath, genPractice } from '../engines/mathDetective.js';
import { Sound } from '../lib/sound.js';
import { PALETTE, cls, fmtNum, hexA } from '../lib/utils.js';
import { store } from '../store/store.js';
import { Icon } from '../ui/Icon.jsx';
import { Btn, Chip, Empty, PageHead, Seg, useApp } from '../ui/primitives.jsx';

/* ================= MISTAKE DETECTIVE PAGE ================= */
const LANGS=[{value:'python',label:'Python'},{value:'js',label:'JavaScript'},{value:'cpp',label:'C++'},{value:'java',label:'Java'},{value:'sql',label:'SQL'}];
const EXAMPLES={python:PY_EXAMPLE,js:JS_EXAMPLE,cpp:CPP_EXAMPLE,java:JAVA_EXAMPLE,sql:SQL_EXAMPLE};
const PLACEHOLDERS={python:'def foo(x):\n    ...',js:'const arr = [1,2,3];\n...',cpp:'#include <iostream>\nusing namespace std;\nint main() {\n  ...\n}',java:'public class Main {\n  public static void main(String[] args) {\n    ...\n  }\n}',sql:'SELECT name, marks\nFROM students\nWHERE ...;'};
const AI_MAX_CHARS=5500;
const aiCodeMessage=(e)=>{
  const c=e&&e.message;
  if(c==='ai-off-by-school')return 'Your school has turned off the AI helper, so only the rule checks are available.';
  if(c==='no-key')return 'Add an AI key in Settings (Gemini is free) to let the AI look for logic errors.';
  if(c==='no-backend')return 'The AI check needs the online version of Taleem Nest. The rule checks above still work offline.';
  return (e&&e.detail)||'The AI could not check this right now. The rule results above are still valid. Try again in a moment.';
};
function FindingCard({f,code,source}){
  const col=f.sev==='error'?'coral':'amber';
  return <div className="card p-4" style={{borderColor:hexA(PALETTE[col],0.4)}} data-testid="finding" data-source={source}>
    <div className="flex items-center gap-2 mb-2 flex-wrap">
      <Chip color={col}>Line {f.line} · {f.sev}</Chip><span className="font-semibold text-sm">{f.title}</span>
      <Chip color={source==='ai'?'violet':'sky'} className="ml-auto !text-[9px]">{source==='ai'?'Found by AI':'Found by rules'}</Chip></div>
    <pre className="code bg-surface2 border border-line rounded-lg px-3 py-2 mb-2.5 overflow-x-auto"><span className="text-mut select-none">{f.line} │ </span><span style={{color:`var(--${col}-t)`}}>{(code.split('\n')[f.line-1]||'').trim()}</span></pre>
    <div className="space-y-1.5 text-xs">
      <p><span className="font-bold text-mut uppercase text-[9px] tracking-wide">Why · </span><span className="text-mut">{f.why}</span></p>
      <p><span className="font-bold text-mut uppercase text-[9px] tracking-wide">Concept · </span><Chip color="violet" className="!text-[9px] !py-0">{f.concept}</Chip></p>
      <p style={{color:'var(--mint-t)'}}><span className="font-bold uppercase text-[9px] tracking-wide">Fix · </span>{f.fix}</p>
      {f.practice&&<p style={{color:'var(--cyan-t)'}}><span className="font-bold uppercase text-[9px] tracking-wide">Practice · </span>{f.practice}</p>}</div>
  </div>;
}
function DetectivePage(){
  const{nav,toast,aiAllowed}=useApp();
  const[tab,setTab]=useState('math');
  const[mathText,setMathText]=useState('');const[mathRes,setMathRes]=useState(null);const[hintShown,setHintShown]=useState(false);const[fixShown,setFixShown]=useState(false);
  const[practice,setPractice]=useState(null);const[practiceAns,setPracticeAns]=useState('');const[practiceState,setPracticeState]=useState(null);const[showSteps,setShowSteps]=useState(false);
  const[code,setCode]=useState('');const[lang,setLang]=useState('python');const[codeRes,setCodeRes]=useState(null);
  const[goal,setGoal]=useState('');const[ai,setAi]=useState({stage:'idle'});   // stage: idle | loading | done | error
  const runMath=()=>{const r=analyzeMath(mathText);setMathRes(r);setHintShown(false);setFixShown(false);setPractice(null);setPracticeState(null);
    if(r.error)toast(r.error,'warn');};
  const newPractice=()=>{setPractice(genPractice());setPracticeAns('');setPracticeState(null);setShowSteps(false);};
  const checkPractice=()=>{if(!practice)return;const v=parseFloat(practiceAns.replace(/^x\s*=\s*/i,'').replace('\u2212','-'));
    if(isNaN(v)){setPracticeState('empty');return;}
    if(Math.abs(v-practice.answer)<1e-6){setPracticeState('correct');Sound.play('correct');}
    else{setPracticeState('wrong');Sound.play('wrong');
      store.insert('mistakes',{source:'detective',topic_id:null,topic_name:'Linear equations',subject_id:null,question:practice.problem,given_answer:practiceAns,correct_answer:'x = '+practice.answer,concept:'Equation balance',resolved:false});}};
  const canAi=store.engine==='cloud'&&!!store.hosted&&aiAllowed;
  const runAi=async(rules,codeText,language)=>{
    if(codeText.length>AI_MAX_CHARS){setAi({stage:'error',msg:'This code is too long for the AI check (about 150 lines). Paste just the part you doubt.'});return;}
    setAi({stage:'loading'});
    try{const res=await AI.call('/api/ai/chat',{mode:'detect',lang:language,goal:goal.trim(),rules:rules.map(f=>f.title),messages:[{role:'user',content:codeText}]});
      setAi({stage:'done',findings:res.findings||[],verdict:res.verdict||'',provider:res.provider});}
    catch(e){setAi({stage:'error',msg:aiCodeMessage(e)});}};
  // rules first; only when they find nothing does the AI run on its own (a student can also press "Check deeper with AI")
  const runCode=()=>{const r=analyzeCode(code,lang);setCodeRes(r);setAi({stage:'idle'});if(r.error){toast(r.error,'warn');return;}
    if(r.findings.length===0&&canAi)runAi([],code,lang);};
  return <div>
    <PageHead title="Mistake Detective" sub="Find the FIRST wrong step in math, or real bugs with line numbers in code" actions={
      <Seg options={[{value:'math',label:'Math steps',icon:'calc'},{value:'code',label:'Code bugs',icon:'code'}]} value={tab} onChange={setTab}/>}/>
    <div className="card px-4 py-2.5 mb-5 flex items-center gap-2 text-xs text-mut flex-wrap">
      <Chip color="violet"><Icon name="database" size={10}/>Local engine</Chip>
      {tab==='math'?'Verifies linear single-variable chains by solving the first equation and substituting into every later step.':'Static rules catch syntax errors, off-by-one indexing, assignment-in-condition, coercion and more.'}
      <button className="ml-auto font-semibold text-violet hover:underline flex items-center gap-1" onClick={()=>nav('/app/assistant',{ask:tab==='math'?'Help me understand my algebra mistake: '+mathText.slice(0,120):'Review my '+lang+' code: '+code.slice(0,120)})}>Deeper review with assistant<Icon name="arrowR" size={11}/></button></div>
    {tab==='math'?<div className="grid lg:grid-cols-2 gap-4">
      <div>
        <div className="card p-5">
          <div className="flex items-center justify-between mb-3"><h3 className="font-display font-semibold flex items-center gap-2"><Icon name="calc" size={16} className="text-cyan"/>Paste your steps</h3>
            <Btn size="sm" variant="s" icon="wand" onClick={()=>{setMathText(MATH_EXAMPLE);setMathRes(null);}}>Load example</Btn></div>
          <textarea className="inp font-mono !text-xs min-h-[180px]" value={mathText} onChange={e=>setMathText(e.target.value)} placeholder={'One step per line, e.g.\nSolve 3x + 5 = 20\n3x = 20 + 5\n3x = 25\nx = 25/3'}/>
          <Btn variant="p" icon="search" className="w-full mt-3" onClick={runMath} disabled={!mathText.trim()}>Find my first mistake</Btn>
        </div>
        {practice&&<div className="card p-5 mt-4 pop-in" style={{borderColor:hexA(PALETTE.mint,0.35)}}>
          <h3 className="font-display font-semibold flex items-center gap-2 mb-2"><Icon name="zap" size={16} className="text-mint"/>Similar practice problem</h3>
          <div className="font-mono text-lg font-semibold mb-3 px-4 py-3 rounded-xl bg-surface2 border border-line">{practice.problem}</div>
          <div className="flex gap-2">
            <input className="inp flex-1" placeholder="x = ?" value={practiceAns} onChange={e=>setPracticeAns(e.target.value)} onKeyDown={e=>e.key==='Enter'&&checkPractice()}/>
            <Btn variant="p" onClick={checkPractice}>Check</Btn>
            <Btn variant="s" icon="shuffle" onClick={newPractice} aria-label="New problem"/></div>
          {practiceState==='correct'&&<p className="text-sm mt-3 flex items-center gap-1.5 pulse-ok rounded-lg" style={{color:'var(--mint-t)'}}><Icon name="checkCircle" size={15}/>Correct — x = {practice.answer}. You've repaired this pattern.</p>}
          {practiceState==='wrong'&&<p className="text-sm mt-3 flex items-center gap-1.5" style={{color:'var(--coral-t)'}}><Icon name="warn" size={15}/>Not yet — logged to your mistake record. Try again or reveal the steps.</p>}
          {practiceState==='empty'&&<p className="text-xs mt-2 text-mut">Enter a number (or "x = 8").</p>}
          <button className="text-xs font-semibold text-violet hover:underline mt-2" onClick={()=>setShowSteps(s=>!s)}>{showSteps?'Hide':'Show'} solution steps</button>
          {showSteps&&<pre className="code bg-surface2 border border-line rounded-xl p-3 mt-2">{practice.steps.join('\n')}</pre>}
        </div>}
      </div>
      <div>
        {!mathRes?<div className="card h-full min-h-[240px]"><Empty icon="bug" title="The detective is waiting" body="Paste your worked steps — the detective verifies each line against the true solution and flags the FIRST break." small/></div>
        :mathRes.error?<div className="card p-5"><p className="text-sm flex gap-2" style={{color:'var(--amber-t)'}}><Icon name="warn" size={16} className="shrink-0"/>{mathRes.error}</p></div>
        :<div className="space-y-4 pop-in">
          <div className="card p-5">
            <div className="flex items-center gap-2 mb-3">{mathRes.ok?<Chip color="mint"><Icon name="checkCircle" size={11}/>All steps verified</Chip>:<Chip color="coral"><Icon name="warn" size={11}/>First wrong step: line {mathRes.wrongLine}</Chip>}
              {mathRes.root!==null&&mathRes.root!==undefined&&<Chip color="sky">True solution: x = {fmtNum(mathRes.root)}</Chip>}</div>
            <div className="space-y-1.5">{mathRes.steps.map(s=><div key={s.line} className={cls('flex gap-2.5 px-3 py-2 rounded-xl border text-xs font-mono')} style={{borderColor:s.status==='wrong'?hexA(PALETTE.coral,0.5):s.status==='ok'?hexA(PALETTE.mint,0.25):'var(--line)',background:s.status==='wrong'?hexA(PALETTE.coral,0.08):'transparent'}}>
              <span className="text-mut w-5 shrink-0">{s.line}.</span>
              <span className="flex-1 break-words">{s.raw}{s.detail&&<span className="block text-[10px] font-sans text-mut mt-0.5">{s.detail}</span>}</span>
              <Icon name={s.status==='wrong'?'x':s.status==='ok'?'check':'minus'} size={13} className={s.status==='wrong'?'text-coral':s.status==='ok'?'text-mint':'text-mut'} style={{flexShrink:0,marginTop:2}}/>
            </div>)}</div></div>
          {!mathRes.ok&&<>
            <div className="card p-5" style={{borderColor:hexA(PALETTE.amber,0.4)}}>
              <h4 className="font-display font-semibold text-sm flex items-center gap-2 mb-2"><Icon name="bulb" size={15} className="text-amber"/>Concept: {mathRes.concept}</h4>
              <p className="text-sm text-mut mb-3">{mathRes.why}</p>
              {!hintShown?<Btn size="sm" variant="s" icon="eye" onClick={()=>setHintShown(true)}>Show hint first</Btn>
              :<div className="rounded-xl px-4 py-3 text-sm pop-in" style={{background:hexA(PALETTE.amber,0.1),color:'var(--amber-t)'}}><b>Hint:</b> {mathRes.hint}</div>}
            </div>
            <div className="card p-5" style={{borderColor:hexA(PALETTE.mint,0.4)}}>
              <h4 className="font-display font-semibold text-sm flex items-center gap-2 mb-2"><Icon name="checkCircle" size={15} className="text-mint"/>Corrected steps</h4>
              {!fixShown?<Btn size="sm" variant="p" icon="eye" onClick={()=>setFixShown(true)}>Reveal the fix</Btn>
              :<div className="pop-in"><pre className="code bg-surface2 border border-line rounded-xl p-3" style={{color:'var(--mint-t)'}}>{mathRes.corrected.join('\n')}</pre>
                <Btn size="sm" variant="s" icon="zap" className="mt-3" onClick={newPractice}>Generate similar practice problem</Btn></div>}
            </div></>}
          {mathRes.ok&&<Btn variant="s" icon="zap" onClick={newPractice}>Try a practice problem anyway</Btn>}
        </div>}
      </div>
    </div>
    :<div className="grid lg:grid-cols-2 gap-4">
      <div className="card p-5">
        <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
          <h3 className="font-display font-semibold flex items-center gap-2"><Icon name="code" size={16} className="text-magenta"/>Paste your code</h3>
          <div className="flex gap-2"><Seg size="sm" options={LANGS} value={lang} onChange={v=>{setLang(v);setCodeRes(null);setAi({stage:'idle'});}}/>
            <Btn size="sm" variant="s" icon="wand" onClick={()=>{setCode(EXAMPLES[lang]);setCodeRes(null);setAi({stage:'idle'});}}>Example</Btn></div></div>
        <textarea className="inp font-mono !text-xs min-h-[240px]" value={code} onChange={e=>setCode(e.target.value)} placeholder={PLACEHOLDERS[lang]} aria-label="Code to scan" spellCheck={false}/>
        <input className="inp mt-3 !text-xs" value={goal} maxLength={300} onChange={e=>setGoal(e.target.value)} placeholder="Optional: what should this code do? (helps the AI find logic errors)" aria-label="What should the code do"/>
        <Btn variant="p" icon="bug" className="w-full mt-3" onClick={runCode} disabled={!code.trim()}>Scan for bugs</Btn>
      </div>
      <div>
        {!codeRes?<div className="card h-full min-h-[240px]"><Empty icon="bug" title="No scan yet" body="The detective flags real bugs with exact line numbers, the concept behind each, a fix, and a practice task." small/></div>
        :codeRes.error?<div className="card p-5"><p className="text-sm text-mut">{codeRes.error}</p></div>
        :<div className="space-y-3 pop-in">
          {codeRes.findings.length===0?<div className="card p-5" style={{borderColor:hexA(PALETTE.mint,0.4)}}>
            <div className="flex items-center gap-2 font-display font-semibold mb-1" style={{color:'var(--mint-t)'}}><Icon name="checkCircle" size={17}/>No issues found by local rules</div>
            <p className="text-xs text-mut">{codeRes.scope} For logic-level review, ask the assistant (uses your AI key when connected).</p></div>
          :<div className="card px-4 py-3 flex items-center gap-2"><Chip color="coral">{codeRes.findings.filter(f=>f.sev==='error').length} errors</Chip><Chip color="amber">{codeRes.findings.filter(f=>f.sev==='warn').length} warnings</Chip><span className="text-xs text-mut ml-auto">{codeRes.lines} lines scanned</span></div>}
          {codeRes.findings.map((f,i)=><FindingCard key={'r'+i} f={f} code={code} source="rules"/>)}
          {ai.stage==='done'&&<>
            {ai.findings.length>0&&<div className="card px-4 py-2.5 text-xs flex items-center gap-2 flex-wrap" data-testid="ai-summary"><Chip color="violet"><Icon name="sparkles" size={10}/>AI review</Chip><span className="text-mut">{ai.verdict||'The AI found possible logic problems.'}</span></div>}
            {ai.findings.map((f,i)=><FindingCard key={'a'+i} f={f} code={code} source="ai"/>)}
            {ai.findings.length===0&&<div className="card p-4" style={{borderColor:hexA(PALETTE.mint,0.4)}} data-testid="ai-clean"><div className="flex items-center gap-2 font-display font-semibold text-sm mb-1" style={{color:'var(--mint-t)'}}><Icon name="checkCircle" size={16}/>The AI found no logic errors</div><p className="text-xs text-mut">{ai.verdict||'It looks correct.'}</p></div>}
            <p className="text-[11px] text-mut px-1">AI can be wrong. Treat its findings as hints to check, and run your code to confirm.</p></>}
          {ai.stage==='loading'&&<div className="card p-4 text-sm text-mut flex items-center gap-2" data-testid="ai-loading"><Icon name="sparkles" size={15} className="text-violet"/>{codeRes.findings.length===0?'The rules found nothing, so the AI is checking the logic…':'The AI is looking for logic errors…'}</div>}
          {ai.stage==='error'&&<div className="card p-4 text-xs text-mut" data-testid="ai-error" role="status">{ai.msg}{!canAi&&aiAllowed&&<> <button className="text-violet underline" onClick={()=>nav('/app/settings')}>Open Settings</button></>}</div>}
          {ai.stage==='idle'&&!codeRes.error&&(canAi
            ?<Btn variant="s" icon="sparkles" className="w-full" onClick={()=>runAi(codeRes.findings,code,lang)} data-testid="ai-check">Check deeper with AI</Btn>
            :<p className="text-[11px] text-mut px-1" data-testid="ai-unavailable">{!aiAllowed?'Your school has turned off the AI helper, so only the rule checks run.':'Sign in online and add an AI key in Settings to let the AI look for logic errors too.'}</p>)}
        </div>}
      </div>
    </div>}
  </div>;
}

export { DetectivePage };
