import React, { useMemo } from 'react';
import { LIB, LIB_BY_ID, SUBJECT_DEFS, topicsOfSubject } from '../data/library.js';
import { PALETTE, buildCSV, dayKey, download, fmtDate } from '../lib/utils.js';
import { store } from '../store/store.js';
import { Icon } from '../ui/Icon.jsx';
import { AreaChart, BarsChart, DonutChart, RadarChart, TrendChart } from '../ui/charts.jsx';
import { Btn, Empty, PageHead, useApp, useRows } from '../ui/primitives.jsx';

/* ================= ANALYTICS PAGE ================= */
function AnalyticsPage(){
  const{nav,toast}=useApp();
  const activity=useRows('study_activity'),attempts=useRows('quiz_attempts'),progress=useRows('learning_progress'),subjects=useRows('subjects');
  const weekly=useMemo(()=>{const out=[];for(let i=6;i>=0;i--){const d=new Date();d.setDate(d.getDate()-i);const k=dayKey(d);
    out.push({label:d.toLocaleDateString('en-US',{weekday:'short'}),value:activity.filter(a=>a.day===k).reduce((a,x)=>a+(x.minutes||0),0)});}return out;},[activity]);
  const area=useMemo(()=>{const out=[];for(let i=55;i>=0;i--){const d=new Date();d.setDate(d.getDate()-i);const k=dayKey(d);
    out.push({label:fmtDate(d),value:activity.filter(a=>a.day===k).reduce((a,x)=>a+(x.minutes||0),0)});}return out;},[activity]);
  const radar=useMemo(()=>{const axes=[];
    Object.entries(SUBJECT_DEFS).forEach(([key,def])=>{const topics=topicsOfSubject(key);const ps=progress.filter(p=>topics.some(t=>t.id===p.topic_id));
      if(ps.length)axes.push({label:def.name.split(' ')[0],value:ps.reduce((a,p)=>a+p.score,0)/ps.length,color:PALETTE[def.color]});});
    subjects.filter(s=>!s.lib).forEach(s=>{const ps=progress.filter(p=>p.subject_id===s.id);if(ps.length)axes.push({label:s.name.slice(0,10),value:ps.reduce((a,p)=>a+p.score,0)/ps.length,color:PALETTE[s.color]});});
    return axes;},[progress,subjects]);
  const donut=useMemo(()=>{const real=store.engine==='cloud';const mine=real?subjects.reduce((a,s)=>a+(s.lib?topicsOfSubject(s.lib).length:0)+((s.topics||[]).length),0):LIB.length;
    const counts={strong:0,moderate:0,weak:0,none:mine-progress.length};
    progress.forEach(p=>{if(counts[p.band]!==undefined)counts[p.band]++;});
    return[{label:'Strong',value:counts.strong,color:PALETTE.mint},{label:'Moderate',value:counts.moderate,color:PALETTE.amber},{label:'Weak',value:counts.weak,color:PALETTE.coral},{label:'Not studied',value:Math.max(0,counts.none),color:'#4A5578'}];},[progress]);
  const trend=useMemo(()=>attempts.slice().sort((a,b)=>a.created_at.localeCompare(b.created_at)).map(a=>({label:fmtDate(a.created_at),score:a.score,topic:a.topic_name})),[attempts]);
  const strong=progress.filter(p=>p.band==='strong').sort((a,b)=>b.score-a.score);
  const weak=progress.filter(p=>p.band==='weak').sort((a,b)=>a.score-b.score);
  const exportAttempts=()=>{if(!attempts.length){toast('No attempts to export yet.','warn');return;}
    const csv=buildCSV(['date','topic','subject_id','score','correct','total','duration_s'],attempts.slice().sort((a,b)=>a.created_at.localeCompare(b.created_at)).map(a=>[a.created_at,a.topic_name,a.subject_id||'',a.score,a.correct_count,a.total,a.duration_s]));
    download('taleem-nest-quiz-attempts.csv',csv,'text/csv');toast('Quiz attempts exported as CSV.','success');};
  const exportActivity=()=>{if(!activity.length){toast('No activity to export yet.','warn');return;}
    const csv=buildCSV(['date','day','type','title','minutes'],activity.slice().sort((a,b)=>a.created_at.localeCompare(b.created_at)).map(a=>[a.created_at,a.day,a.type,a.title,a.minutes]));
    download('taleem-nest-study-activity.csv',csv,'text/csv');toast('Study activity exported as CSV.','success');};
  const hasData=attempts.length>0||activity.length>0;
  return <div>
    <PageHead title="Analytics" sub="Every chart is computed from your real records" actions={<>
      <Btn variant="s" icon="download" onClick={exportAttempts}>Quiz CSV</Btn>
      <Btn variant="s" icon="download" onClick={exportActivity}>Activity CSV</Btn></>}/>
    {!hasData?<div className="card"><Empty icon="bars" title="No data to chart yet" body="Take a quiz or explore the demo workspace — analytics light up with your first records." cta="Take a quiz" onCta={()=>nav('/app/learn')}/></div>
    :<div className="grid lg:grid-cols-2 gap-4">
      <div className="card p-5"><h3 className="font-display font-semibold flex items-center gap-2 mb-2"><Icon name="bars" size={16} className="text-violet"/>This week's minutes</h3><BarsChart data={weekly}/></div>
      <div className="card p-5"><h3 className="font-display font-semibold flex items-center gap-2 mb-2"><Icon name="pie" size={16} className="text-magenta"/>Mastery distribution</h3>{donut.reduce((a,p)=>a+p.value,0)===0?<Empty small icon="pie" title="No topics yet" body="Add a subject with topics, or take a quiz in a class, and your mastery shows here."/>:<DonutChart parts={donut}/>}</div>
      <div className="card p-5 lg:col-span-2"><h3 className="font-display font-semibold flex items-center gap-2 mb-2"><Icon name="activity" size={16} className="text-cyan"/>56-day activity</h3><AreaChart data={area}/></div>
      <div className="card p-5"><h3 className="font-display font-semibold flex items-center gap-2 mb-2"><Icon name="target" size={16} className="text-mint"/>Subject radar</h3>
        {radar.length>=3?<RadarChart axes={radar}/>:<Empty small icon="target" title="Need 3+ studied subjects" body="Score topics in at least three subjects to unlock the radar."/>}</div>
      <div className="card p-5"><h3 className="font-display font-semibold flex items-center gap-2 mb-2"><Icon name="lineChart" size={16} className="text-amber"/>Quiz score trend</h3>
        {trend.length>=2?<TrendChart points={trend}/>:<Empty small icon="lineChart" title="One more quiz" body="Two attempts draw your trend line."/>}</div>
      <div className="card p-5"><h3 className="font-display font-semibold flex items-center gap-2 mb-3" style={{color:'var(--mint-t)'}}><Icon name="award" size={16}/>Strong topics</h3>
        {strong.length===0?<p className="text-sm text-mut">Score ≥80 to plant your first flag.</p>
        :<div className="space-y-2">{strong.map(p=><div key={p.id} className="flex items-center gap-2 text-sm"><Icon name="checkCircle" size={14} className="text-mint"/><span className="flex-1 truncate">{p.topic_name}</span><span className="font-mono font-bold" style={{color:'var(--mint-t)'}}>{p.score}</span></div>)}</div>}</div>
      <div className="card p-5"><h3 className="font-display font-semibold flex items-center gap-2 mb-3" style={{color:'var(--coral-t)'}}><Icon name="target" size={16}/>Needs repair</h3>
        {weak.length===0?<p className="text-sm text-mut">Nothing weak — impressive.</p>
        :<div className="space-y-2">{weak.map(p=><div key={p.id} className="flex items-center gap-2 text-sm"><Icon name="warn" size={14} className="text-coral"/><span className="flex-1 truncate">{p.topic_name}</span><span className="font-mono font-bold" style={{color:'var(--coral-t)'}}>{p.score}</span>
          <Btn size="sm" variant="s" onClick={()=>nav('/app/learn',{topicId:p.topic_id})}>Fix</Btn></div>)}</div>}</div>
    </div>}
  </div>;
}

export { AnalyticsPage };
