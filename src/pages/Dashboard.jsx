import { NextClassCard, StudentSchoolCards } from '../classroom/schedule.jsx';
import React, { useEffect, useMemo, useState } from 'react';
import { topicsOfSubject } from '../data/library.js';
import { PALETTE, cls, dayKey, dueInfo, fmtDate, fmtRel, hexA } from '../lib/utils.js';
import { store } from '../store/store.js';
import { Icon } from '../ui/Icon.jsx';
import { BarsChart } from '../ui/charts.jsx';
import { BandChip, Btn, Empty, useApp, useRows } from '../ui/primitives.jsx';

/* ================= PAGES: DASHBOARD ================= */
function useStreak(activity){
  return useMemo(()=>{
    const days=new Set(activity.map(a=>a.day));let streak=0;const d=new Date();
    if(!days.has(dayKey(d)))d.setDate(d.getDate()-1);
    while(days.has(dayKey(d))){streak++;d.setDate(d.getDate()-1);}
    return streak;
  },[activity]);
}
function MiniCal({deadlines,onDay}){
  const now=new Date();const y=now.getFullYear(),m=now.getMonth();
  const first=new Date(y,m,1);const startDow=(first.getDay()+6)%7;const dim=new Date(y,m+1,0).getDate();
  const cells=[];for(let i=0;i<startDow;i++)cells.push(null);for(let d=1;d<=dim;d++)cells.push(d);
  const byDay={};deadlines.forEach(dl=>{const k=dayKey(dl.due_at);(byDay[k]=byDay[k]||[]).push(dl);});
  return <div>
    <div className="grid grid-cols-7 gap-1 mb-1">{['M','T','W','T','F','S','S'].map((d,i)=><div key={i} className="text-center text-[9px] font-bold text-mut">{d}</div>)}</div>
    <div className="grid grid-cols-7 gap-1">
      {cells.map((d,i)=>{if(!d)return <div key={i}/>;
        const k=dayKey(new Date(y,m,d));const items=(byDay[k]||[]).filter(x=>x.status!=='done');
        const today=d===now.getDate();
        return <button key={i} onClick={()=>onDay&&onDay(k)} className={cls('relative aspect-square rounded-lg text-[11px] font-medium flex items-center justify-center transition-colors focus-ring',today?'text-white':'hover:bg-surface2 text-mut')} style={today?{background:'linear-gradient(135deg,#0D8576,#E85D75)'}:{}}>
          {d}{items.length>0&&<span className="absolute bottom-0.5 flex gap-0.5">{items.slice(0,3).map((it,j)=><span key={j} className="w-1 h-1 rounded-full" style={{background:PALETTE[it.priority==='high'?'coral':it.priority==='medium'?'amber':'sky']}}/>)}</span>}
        </button>;})}
    </div></div>;
}
function OnboardingCard(){
  const{nav}=useApp();
  const subjects=useRows('subjects'),deadlines=useRows('deadlines'),attempts=useRows('quiz_attempts'),docs=useRows('documents'),maps=useRows('mind_maps');
  const steps=[
    {done:subjects.length>0,label:'Create your first subject',icon:'book',go:()=>nav('/app/subjects',{new:true})},
    {done:deadlines.length>0,label:'Add a deadline',icon:'calendar',go:()=>nav('/app/deadlines',{new:true})},
    {done:attempts.length>0,label:'Take your first quiz',icon:'cap',go:()=>nav('/app/learn')},
    {done:docs.length>0,label:'Upload a study document',icon:'file',go:()=>nav('/app/documents')},
    {done:maps.length>0,label:'Generate a mind map',icon:'network',go:()=>nav('/app/mindmaps')},
  ];
  const[,force]=useState(0);
  useEffect(()=>{const u=store.sub('*',()=>force(x=>x+1));if(store.engine==='cloud')store.loadKeys().catch(()=>{});return u;},[]);
  if(store.engine==='cloud'&&store.keys)steps.unshift({done:store.keys.length>0,label:'Add an AI key',icon:'key',go:()=>nav('/app/settings',{scroll:'keys'})});
  const done=steps.filter(s=>s.done).length;
  if(done===steps.length)return null;
  return <div className="card p-5 mb-5" style={{borderColor:hexA(PALETTE.cyan,0.35)}}>
    <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
      <div className="flex items-center gap-2"><Icon name="rocket" size={18} className="text-cyan"/><h3 className="font-display font-semibold">Set up your workspace</h3></div>
      <span className="text-xs font-mono text-mut">{done}/{steps.length}</span></div>
    <div className="h-1.5 rounded-full bg-surface2 mb-4 overflow-hidden"><div className="h-full rounded-full transition-all duration-500" style={{width:(done/steps.length*100)+'%',background:'linear-gradient(90deg,#0D8576,#F4A62A)'}}/></div>
    <div className={cls('grid sm:grid-cols-2 gap-2',steps.length>5?'lg:grid-cols-3':'lg:grid-cols-5')}>
      {steps.map((s,i)=><button key={i} onClick={s.go} className={cls('flex items-center gap-2 px-3 py-2.5 rounded-xl border text-left text-xs font-medium transition-all focus-ring',s.done?'border-line text-mut':'border-line2 hover:bg-surface2')}>
        <span className={cls('w-5 h-5 rounded-full flex items-center justify-center shrink-0',s.done?'bg-mint text-white':'bg-surface2 text-mut')}>{s.done?<Icon name="check" size={11}/>:<Icon name={s.icon} size={11}/>}</span>
        <span className={s.done?'line-through opacity-60':''}>{s.label}</span></button>)}
    </div></div>;
}
function DashboardPage(){
  const{profile,nav}=useApp();
  const subjects=useRows('subjects'),deadlines=useRows('deadlines'),attempts=useRows('quiz_attempts'),activity=useRows('study_activity'),progress=useRows('learning_progress');
  const streak=useStreak(activity);
  const hour=new Date().getHours();const greet=hour<5?'Burning the midnight oil':hour<12?'Good morning':hour<17?'Good afternoon':'Good evening';
  const name=(profile?.name||'Student').split(' ')[0];
  const upcoming=deadlines.filter(d=>d.status!=='done'&&new Date(d.due_at)>=new Date()).sort((a,b)=>a.due_at.localeCompare(b.due_at));
  const overdue=deadlines.filter(d=>d.status!=='done'&&new Date(d.due_at)<new Date());
  const week=useMemo(()=>{const out=[];for(let i=6;i>=0;i--){const d=new Date();d.setDate(d.getDate()-i);const k=dayKey(d);
    out.push({label:d.toLocaleDateString('en-US',{weekday:'short'}),full:fmtDate(d),value:activity.filter(a=>a.day===k).reduce((a,x)=>a+(x.minutes||0),0)});}return out;},[activity]);
  const avgMastery=progress.length?Math.round(progress.reduce((a,p)=>a+p.score,0)/progress.length):0;
  const weak=progress.filter(p=>p.band==='weak').sort((a,b)=>a.score-b.score).slice(0,3);
  const weekMinutes=week.reduce((a,d)=>a+d.value,0);
  const feed=activity.slice().sort((a,b)=>b.created_at.localeCompare(a.created_at)).slice(0,8);
  const FEED_ICON={quiz:'cap',learn:'bookOpen',chat:'chat',voice:'headphones',deadline:'calendar',document:'file',mindmap:'network'};
  const subjProgress=subjects.map(s=>{const topics=s.lib?topicsOfSubject(s.lib):[];const ps=progress.filter(p=>topics.some(t=>t.id===p.topic_id)||(p.subject_id===s.id));
    return{...s,studied:ps.length,total:topics.length+(s.topics||[]).length,avg:ps.length?Math.round(ps.reduce((a,p)=>a+p.score,0)/ps.length):0};});
  return <div>
    {profile?.demo&&<div className="card px-4 py-3 mb-5 flex items-center gap-3 flex-wrap" style={{borderColor:hexA(PALETTE.amber,0.4),background:hexA(PALETTE.amber,0.06)}}>
      <Icon name="sparkles" size={16} className="text-amber"/><span className="text-sm flex-1">You're exploring <b>Ayesha Khan's demo workspace</b> — every record is sample data you can edit freely.</span>
      <Btn size="sm" variant="p" onClick={()=>nav('/register')}>Start fresh account</Btn></div>}
    <OnboardingCard/>
    {store.engine==='cloud'&&<><NextClassCard role="student"/><StudentSchoolCards/></>}
    <div className="flex flex-wrap items-end justify-between gap-3 mb-6">
      <div><h1 className="font-display font-bold text-2xl sm:text-3xl">{greet}, <span className="grad-text">{name}</span></h1>
        <p className="text-sm text-mut mt-1">{new Date().toLocaleDateString('en-US',{weekday:'long',month:'long',day:'numeric',year:'numeric'})}</p></div>
      <div className="flex items-center gap-2 px-3.5 py-2 rounded-2xl border" style={{borderColor:hexA(PALETTE.amber,0.4),background:hexA(PALETTE.amber,0.08)}}>
        <Icon name="flame" size={19} className="text-amber flick"/><div><div className="font-display font-bold text-lg leading-none">{streak}</div><div className="text-[9px] text-mut uppercase tracking-wide">day streak</div></div></div>
    </div>
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-5">
      {[{icon:'book',label:'Active subjects',value:subjects.length,sub:'in your workspace',color:'violet',go:'/app/subjects'},
        {icon:'calendar',label:'Due this week',value:upcoming.filter(d=>new Date(d.due_at)-Date.now()<7*86400000).length+(overdue.length?' + '+overdue.length+' late':''),sub:overdue.length?overdue.length+' overdue':'on track',color:overdue.length?'coral':'cyan',go:'/app/deadlines'},
        {icon:'gauge',label:'Avg mastery',value:avgMastery+'%',sub:progress.length+' topics scored',color:'magenta',go:'/app/progress'},
        {icon:'cap',label:'Quizzes taken',value:attempts.length,sub:weekMinutes+' min this week',color:'mint',go:'/app/analytics'}
      ].map((s,i)=><button key={i} onClick={()=>nav(s.go)} className="card card-h p-4 text-left focus-ring">
        <div className="flex items-center justify-between mb-2"><span className="w-8 h-8 rounded-xl flex items-center justify-center" style={{background:hexA(PALETTE[s.color],0.15),color:PALETTE[s.color]}}><Icon name={s.icon} size={16}/></span><Icon name="arrowR" size={13} className="text-mut"/></div>
        <div className="font-display font-bold text-xl">{s.value}</div><div className="text-[11px] text-mut">{s.label} · {s.sub}</div></button>)}
    </div>
    <div className="grid lg:grid-cols-3 gap-4">
      <div className="lg:col-span-2 space-y-4">
        <div className="card p-5"><div className="flex items-center justify-between mb-2"><h3 className="font-display font-semibold flex items-center gap-2"><Icon name="bars" size={16} className="text-cyan"/>Weekly study</h3><span className="text-xs text-mut font-mono">{weekMinutes} min total</span></div>
          {weekMinutes===0?<Empty small icon="timer" title="No study time yet" body="Take a quiz or study a lesson and your minutes will chart here." cta="Start a quiz" onCta={()=>nav('/app/learn')}/>:<BarsChart data={week}/>}</div>
        <div className="card p-5"><h3 className="font-display font-semibold flex items-center gap-2 mb-4"><Icon name="book" size={16} className="text-violet"/>Subject progress</h3>
          {subjProgress.length===0?<Empty small icon="book" title="No subjects yet" body="Add subjects to organize topics, deadlines and mastery." cta="Add subject" onCta={()=>nav('/app/subjects',{new:true})}/>
          :<div className="space-y-3.5">{subjProgress.map(s=><div key={s.id}>
            <div className="flex items-center gap-2 mb-1.5"><span className="w-6 h-6 rounded-lg flex items-center justify-center" style={{background:hexA(PALETTE[s.color],0.16),color:PALETTE[s.color]}}><Icon name={s.icon} size={13}/></span>
              <span className="text-sm font-semibold flex-1 truncate">{s.name}</span><span className="text-[11px] text-mut font-mono">{s.studied}/{s.total} topics</span><span className="text-xs font-bold" style={{color:PALETTE[s.color]}}>{s.avg}%</span></div>
            <div className="h-2 rounded-full bg-surface2 overflow-hidden"><div className="h-full rounded-full transition-all duration-700" style={{width:s.avg+'%',background:`linear-gradient(90deg,${PALETTE[s.color]},${hexA(PALETTE[s.color],0.6)})`}}/></div></div>)}</div>}</div>
        <div className="card p-5"><h3 className="font-display font-semibold flex items-center gap-2 mb-3"><Icon name="target" size={16} className="text-coral"/>Weak topics — attack these</h3>
          {weak.length===0?(attempts.length?<div className="flex items-center gap-2 text-sm py-3" style={{color:'var(--mint-t)'}}><Icon name="checkCircle" size={16}/>No weak topics right now — keep the streak alive.</div>
            :<Empty small icon="cap" title="Mastery is waiting" body="Your first quiz reveals which concepts need repair." cta="Take first quiz" onCta={()=>nav('/app/learn')}/>)
          :<div className="grid sm:grid-cols-3 gap-3">{weak.map(w=><div key={w.id} className="rounded-xl border border-line p-3.5 bg-surface2">
            <div className="text-sm font-semibold mb-1 lineclamp2">{w.topic_name}</div>
            <div className="flex items-center justify-between mb-2.5"><BandChip band={w.band}/><span className="font-display font-bold text-lg" style={{color:'var(--coral-t)'}}>{w.score}</span></div>
            <Btn size="sm" variant="p" icon="zap" className="w-full" onClick={()=>nav('/app/learn',{topicId:w.topic_id})}>Practice</Btn></div>)}</div>}</div>
      </div>
      <div className="space-y-4">
        <div className="card p-5"><div className="flex items-center justify-between mb-3"><h3 className="font-display font-semibold flex items-center gap-2"><Icon name="calendar" size={16} className="text-amber"/>Upcoming</h3>
          <button className="text-[11px] font-semibold text-violet hover:underline" onClick={()=>nav('/app/deadlines')}>View all</button></div>
          {overdue.length>0&&<button onClick={()=>nav('/app/deadlines')} className="w-full mb-2 px-3 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 focus-ring" style={{background:hexA(PALETTE.coral,0.12),color:'var(--coral-t)',border:'1px solid '+hexA(PALETTE.coral,0.35)}}><Icon name="warn" size={13}/>{overdue.length} overdue — fix now<Icon name="arrowR" size={11} className="ml-auto"/></button>}
          {upcoming.length===0&&overdue.length===0?<p className="text-sm text-mut py-4 text-center">Nothing due. Enjoy the calm. 🌿</p>
          :<div className="space-y-2">{upcoming.slice(0,5).map(d=>{const info=dueInfo(d);const subj=subjects.find(s=>s.id===d.subject_id);
            return <button key={d.id} onClick={()=>nav('/app/deadlines',{highlight:d.id})} className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl bg-surface2 border border-line hover:border-line2 text-left transition-colors focus-ring">
              <span className="w-1.5 h-8 rounded-full shrink-0" style={{background:PALETTE[d.priority==='high'?'coral':d.priority==='medium'?'amber':'sky']}}/>
              <div className="min-w-0 flex-1"><div className="text-xs font-semibold truncate">{d.title}</div><div className="text-[10px] text-mut">{subj?subj.name+' · ':''}<span style={{color:`var(--${info.tone}-t)`}}>{info.label}</span></div></div></button>;})}</div>}</div>
        <div className="card p-5"><h3 className="font-display font-semibold flex items-center gap-2 mb-3"><Icon name="calDays" size={16} className="text-magenta"/>{new Date().toLocaleDateString('en-US',{month:'long'})}</h3>
          <MiniCal deadlines={deadlines} onDay={()=>nav('/app/deadlines',{view:'calendar'})}/></div>
        <div className="card p-5"><h3 className="font-display font-semibold flex items-center gap-2 mb-3"><Icon name="activity" size={16} className="text-mint"/>Recent activity</h3>
          {feed.length===0?<p className="text-sm text-mut py-3 text-center">Your study story starts with one action.</p>
          :<div className="space-y-2.5">{feed.map(a=><div key={a.id} className="flex items-start gap-2.5">
            <span className="w-6 h-6 rounded-lg bg-surface2 border border-line flex items-center justify-center shrink-0 mt-0.5"><Icon name={FEED_ICON[a.type]||'dot'} size={11} className="text-violet"/></span>
            <div className="min-w-0"><div className="text-xs font-medium lineclamp2">{a.title}</div><div className="text-[10px] text-mut">{fmtRel(a.created_at)}{a.minutes?' · '+a.minutes+' min':''}</div></div></div>)}</div>}</div>
      </div>
    </div>
  </div>;
}

export { DashboardPage, MiniCal, OnboardingCard, useStreak };
