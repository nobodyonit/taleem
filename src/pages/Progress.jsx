import React, { useMemo } from 'react';
import { LIB, LIB_BY_ID, SUBJECT_DEFS, topicsOfSubject } from '../data/library.js';
import { BAND_META } from '../engines/learning.js';
import { PALETTE, cls, fmtRel, hexA } from '../lib/utils.js';
import { store } from '../store/store.js';
import { Icon } from '../ui/Icon.jsx';
import { BandChip, Btn, Chip, Empty, PageHead, Spark, useApp, useRows } from '../ui/primitives.jsx';

/* ================= PROGRESS PAGE ================= */
function ProgressPage(){
  const{nav,toast}=useApp();
  const progress=useRows('learning_progress'),mistakes=useRows('mistakes'),attempts=useRows('quiz_attempts');
  const subjects=useRows('subjects');const real=store.engine==='cloud';
  const libKeys=real?new Set(subjects.filter(s=>s.lib).map(s=>s.lib)):null;   // real accounts: only sample subjects they added
  const studied=new Set(progress.map(p=>p.topic_id));
  const notStudied=LIB.filter(t=>!studied.has(t.id)&&(!libKeys||libKeys.has(t.subj)));
  const recommendations=useMemo(()=>{
    const recs=[];
    progress.filter(p=>p.band==='weak').sort((a,b)=>a.score-b.score).slice(0,2).forEach(p=>recs.push({topic:LIB_BY_ID[p.topic_id],reason:'Weak ('+p.score+') — repair with an easier relearn + new variant quiz.',tone:'coral'}));
    notStudied.slice(0,Math.max(0,3-recs.length)).forEach(t=>recs.push({topic:t,reason:'Not studied yet — a first quiz establishes your baseline.',tone:'sky'}));
    if(recs.length<3)progress.filter(p=>p.band==='moderate').sort((a,b)=>a.score-b.score).slice(0,3-recs.length).forEach(p=>recs.push({topic:LIB_BY_ID[p.topic_id],reason:'Moderate ('+p.score+') — one strong attempt pushes you past 80.',tone:'amber'}));
    return recs.filter(r=>r.topic).slice(0,3);
  },[progress]);
  const resolveMistake=(m)=>{store.update('mistakes',m.id,{resolved:!m.resolved});if(!m.resolved)toast('Marked resolved — nice repair.','success');};
  return <div>
    <PageHead title="My Progress" sub="Deterministic mastery — computed from your attempts, never guessed by AI"/>
    <div className="card p-5 mb-5" style={{borderColor:hexA(PALETTE.violet,0.35)}}>
      <h3 className="font-display font-semibold flex items-center gap-2 mb-2"><Icon name="sigma" size={16} className="text-violet"/>The scoring formula, in the open</h3>
      <pre className="code bg-surface2 border border-line rounded-xl p-4 mb-3">{'mastery = 0.5\u00b7(newest attempt) + 0.3\u00b7(2nd newest) + 0.2\u00b7(3rd newest)\n(weights renormalized when fewer than 3 attempts exist)'}</pre>
      <div className="flex gap-2 flex-wrap"><Chip color="mint">Strong ≥ 80</Chip><Chip color="amber">Moderate 55–79</Chip><Chip color="coral">Weak &lt; 55</Chip><Chip color="sky">Not studied = 0 attempts</Chip></div>
      <p className="text-[11px] text-mut mt-2">Recomputed after every finished quiz. Newest evidence weighs most, so recovering from a bad week is always possible.</p>
    </div>
    <div className="mb-5">
      <h3 className="font-display font-semibold mb-3 flex items-center gap-2"><Icon name="bulb" size={16} className="text-amber"/>Study next</h3>
      {recommendations.length===0?<div className="card p-5 text-sm flex items-center gap-2" style={{color:progress.length===0?'var(--text-mut,inherit)':'var(--mint-t)'}}><Icon name="award" size={17}/>{progress.length===0?'Nothing to study yet. Add a subject with topics or take a quiz in your class, and suggestions appear here.':'Everything is Strong. Take on new topics or raise the difficulty with the assistant.'}</div>
      :<div className="grid sm:grid-cols-3 gap-3">{recommendations.map((r,i)=><div key={i} className="card card-h p-4">
        <Chip color={r.tone} className="mb-2">{r.tone==='coral'?'Repair':r.tone==='sky'?'Explore':'Push to Strong'}</Chip>
        <div className="font-semibold text-sm mb-1">{r.topic.name}</div>
        <p className="text-xs text-mut mb-3 leading-relaxed">{r.reason}</p>
        <Btn size="sm" variant="p" icon="zap" className="w-full" onClick={()=>nav('/app/learn',{topicId:r.topic.id})}>Study now</Btn></div>)}</div>}
    </div>
    <h3 className="font-display font-semibold mb-3 flex items-center gap-2"><Icon name="gauge" size={16} className="text-cyan"/>Topic mastery</h3>
    <div className="space-y-4 mb-6">
      {Object.entries(SUBJECT_DEFS).filter(([key])=>!libKeys||libKeys.has(key)).map(([key,def])=>{const topics=topicsOfSubject(key);
        return <div key={key} className="card p-4">
          <div className="flex items-center gap-2 mb-3"><span className="w-7 h-7 rounded-lg flex items-center justify-center" style={{background:hexA(PALETTE[def.color],0.15),color:PALETTE[def.color]}}><Icon name={def.icon} size={14}/></span>
            <span className="font-display font-semibold text-sm">{def.name}</span></div>
          <div className="grid sm:grid-cols-2 gap-2">{topics.map(t=>{const p=progress.find(x=>x.topic_id===t.id);
            return <div key={t.id} className="flex items-center gap-2.5 px-3 py-2.5 rounded-xl bg-surface2 border border-line">
              <div className="min-w-0 flex-1"><div className="text-xs font-semibold truncate">{t.name}</div>
                <div className="flex items-center gap-2 mt-1"><BandChip band={p?p.band:'none'}/>{p&&<span className="text-[10px] text-mut font-mono">{p.attempts} attempt{p.attempts===1?'':'s'}</span>}</div></div>
              {p&&<Spark data={p.trend} color={PALETTE[BAND_META[p.band].color]}/>}
              {p&&<span className="font-display font-bold text-sm w-8 text-right" style={{color:`var(--${BAND_META[p.band].color}-t)`}}>{p.score}</span>}
              <Btn size="sm" variant="s" onClick={()=>nav('/app/learn',{topicId:t.id})}>{p?'Retry':'Start'}</Btn>
            </div>;})}</div>
        </div>;})}
    </div>
    <h3 className="font-display font-semibold mb-3 flex items-center gap-2"><Icon name="bug" size={16} className="text-coral"/>Mistake log</h3>
    {mistakes.length===0?<div className="card"><Empty small icon="checkCircle" title="No mistakes logged" body="Wrong quiz answers and detective misses land here so you can hunt them down."/></div>
    :<div className="card overflow-hidden"><div className="overflow-x-auto"><table className="w-full text-xs min-w-[640px]">
      <thead><tr className="border-b border-line text-left text-mut">
        <th className="px-4 py-3 font-semibold">Question</th><th className="px-3 py-3 font-semibold">Your answer</th><th className="px-3 py-3 font-semibold">Correct</th><th className="px-3 py-3 font-semibold">Concept</th><th className="px-3 py-3 font-semibold">When</th><th className="px-3 py-3"/></tr></thead>
      <tbody>{mistakes.slice().sort((a,b)=>b.created_at.localeCompare(a.created_at)).slice(0,20).map(m=><tr key={m.id} className={cls('border-b border-line',m.resolved&&'opacity-45')}>
        <td className="px-4 py-2.5 max-w-[240px]"><span className="lineclamp2">{m.question}</span></td>
        <td className="px-3 py-2.5" style={{color:'var(--coral-t)'}}>{String(m.given_answer).slice(0,30)}</td>
        <td className="px-3 py-2.5" style={{color:'var(--mint-t)'}}>{String(m.correct_answer).slice(0,30)}</td>
        <td className="px-3 py-2.5"><Chip color="violet" className="!text-[9px]">{m.concept}</Chip></td>
        <td className="px-3 py-2.5 text-mut whitespace-nowrap">{fmtRel(m.created_at)}</td>
        <td className="px-3 py-2.5"><div className="flex gap-1">
          {m.topic_id&&LIB_BY_ID[m.topic_id]&&<Btn size="sm" variant="s" onClick={()=>nav('/app/learn',{topicId:m.topic_id})}>Redo</Btn>}
          <Btn size="sm" variant={m.resolved?'ghost':'s'} icon="check" onClick={()=>resolveMistake(m)}>{m.resolved?'Reopen':'Resolve'}</Btn></div></td>
      </tr>)}</tbody></table></div></div>}
  </div>;
}

export { ProgressPage };
