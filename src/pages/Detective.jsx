import React, { useState } from 'react';
import { JS_EXAMPLE, MATH_EXAMPLE, PY_EXAMPLE, analyzeCode } from '../engines/codeDetective.js';
import { analyzeMath, genPractice } from '../engines/mathDetective.js';
import { Sound } from '../lib/sound.js';
import { PALETTE, cls, fmtNum, hexA } from '../lib/utils.js';
import { store } from '../store/store.js';
import { Icon } from '../ui/Icon.jsx';
import { Btn, Chip, Empty, PageHead, Seg, useApp } from '../ui/primitives.jsx';

/* ================= MISTAKE DETECTIVE PAGE ================= */
function DetectivePage(){
  const{nav,toast}=useApp();
  const[tab,setTab]=useState('math');
  const[mathText,setMathText]=useState('');const[mathRes,setMathRes]=useState(null);const[hintShown,setHintShown]=useState(false);const[fixShown,setFixShown]=useState(false);
  const[practice,setPractice]=useState(null);const[practiceAns,setPracticeAns]=useState('');const[practiceState,setPracticeState]=useState(null);const[showSteps,setShowSteps]=useState(false);
  const[code,setCode]=useState('');const[lang,setLang]=useState('python');const[codeRes,setCodeRes]=useState(null);
  const runMath=()=>{const r=analyzeMath(mathText);setMathRes(r);setHintShown(false);setFixShown(false);setPractice(null);setPracticeState(null);
    if(r.error)toast(r.error,'warn');};
  const newPractice=()=>{setPractice(genPractice());setPracticeAns('');setPracticeState(null);setShowSteps(false);};
  const checkPractice=()=>{if(!practice)return;const v=parseFloat(practiceAns.replace(/^x\s*=\s*/i,'').replace('\u2212','-'));
    if(isNaN(v)){setPracticeState('empty');return;}
    if(Math.abs(v-practice.answer)<1e-6){setPracticeState('correct');Sound.play('correct');}
    else{setPracticeState('wrong');Sound.play('wrong');
      store.insert('mistakes',{source:'detective',topic_id:null,topic_name:'Linear equations',subject_id:null,question:practice.problem,given_answer:practiceAns,correct_answer:'x = '+practice.answer,concept:'Equation balance',resolved:false});}};
  const runCode=()=>{const r=analyzeCode(code,lang);setCodeRes(r);if(r.error)toast(r.error,'warn');};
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
          <div className="flex gap-2"><Seg size="sm" options={[{value:'python',label:'Python'},{value:'js',label:'JavaScript'}]} value={lang} onChange={v=>{setLang(v);setCodeRes(null);}}/>
            <Btn size="sm" variant="s" icon="wand" onClick={()=>{setCode(lang==='python'?PY_EXAMPLE:JS_EXAMPLE);setCodeRes(null);}}>Example</Btn></div></div>
        <textarea className="inp font-mono !text-xs min-h-[240px]" value={code} onChange={e=>setCode(e.target.value)} placeholder={lang==='python'?'def foo(x):\n    ...':'const arr = [1,2,3];\n...'}/>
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
          {codeRes.findings.map((f,i)=><div key={i} className="card p-4" style={{borderColor:hexA(PALETTE[f.sev==='error'?'coral':'amber'],0.4)}}>
            <div className="flex items-center gap-2 mb-2 flex-wrap">
              <Chip color={f.sev==='error'?'coral':'amber'}>Line {f.line} · {f.sev}</Chip><span className="font-semibold text-sm">{f.title}</span></div>
            <pre className="code bg-surface2 border border-line rounded-lg px-3 py-2 mb-2.5 overflow-x-auto"><span className="text-mut select-none">{f.line} │ </span><span style={{color:`var(--${f.sev==='error'?'coral':'amber'}-t)`}}>{(code.split('\n')[f.line-1]||'').trim()}</span></pre>
            <div className="space-y-1.5 text-xs">
              <p><span className="font-bold text-mut uppercase text-[9px] tracking-wide">Why · </span><span className="text-mut">{f.why}</span></p>
              <p><span className="font-bold text-mut uppercase text-[9px] tracking-wide">Concept · </span><Chip color="violet" className="!text-[9px] !py-0">{f.concept}</Chip></p>
              <p style={{color:'var(--mint-t)'}}><span className="font-bold uppercase text-[9px] tracking-wide">Fix · </span>{f.fix}</p>
              <p style={{color:'var(--cyan-t)'}}><span className="font-bold uppercase text-[9px] tracking-wide">Practice · </span>{f.practice}</p></div>
          </div>)}
        </div>}
      </div>
    </div>}
  </div>;
}

export { DetectivePage };
