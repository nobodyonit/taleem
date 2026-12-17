import React, { useId, useState } from 'react';
import { PALETTE, clamp, hexA } from '../lib/utils.js';

/* ================= CHARTS (hand-built SVG, palette-committed) ================= */
function ChartTip({x,y,children,w}){return <g transform={`translate(${clamp(x,40,w-40)},${Math.max(y-10,14)})`}><rect x={-38} y={-16} width={76} height={20} rx={6} fill="var(--overlay)" stroke="var(--line2)"/><text x={0} y={-2} textAnchor="middle" fontSize="9.5" fill="var(--text)" fontWeight="600">{children}</text></g>;}
function BarsChart({data,height=170,unit='m'}){
  const[hover,setHover]=useState(null);const w=360,h=height,pad=26,bw=(w-pad*2)/data.length;
  const max=Math.max(10,...data.map(d=>d.value));
  return <svg viewBox={`0 0 ${w} ${h}`} className="w-full" role="img" aria-label="Weekly study chart">
    <defs><linearGradient id="barg" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#0D8576"/><stop offset="100%" stopColor="#F4A62A"/></linearGradient></defs>
    {[0.25,0.5,0.75,1].map(f=><line key={f} x1={pad} x2={w-pad} y1={h-24-(h-44)*f} y2={h-24-(h-44)*f} stroke="var(--line)" strokeDasharray="3 4"/>)}
    {data.map((d,i)=>{const bh=(d.value/max)*(h-44);const x=pad+i*bw+bw*0.18;
      return <g key={i} onMouseEnter={()=>setHover(i)} onMouseLeave={()=>setHover(null)}>
        <rect x={x} y={h-24-bh} width={bw*0.64} height={Math.max(bh,2)} rx={5} fill="url(#barg)" opacity={hover===null||hover===i?1:0.35} style={{transition:'opacity .2s'}}/>
        <text x={x+bw*0.32} y={h-9} textAnchor="middle" fontSize="9" fill="var(--muted)">{d.label}</text>
        {d.value>0&&<text x={x+bw*0.32} y={h-29-bh} textAnchor="middle" fontSize="8.5" fill="var(--muted)" fontWeight="600">{d.value}</text>}
        {hover===i&&<ChartTip x={x+bw*0.32} y={h-34-bh} w={w}>{d.value}{unit} · {d.full||d.label}</ChartTip>}
      </g>;})}
  </svg>;
}
function AreaChart({data,height=170,color='#F4A62A'}){
  const gid=useId().replace(/:/g,'');const[hover,setHover]=useState(null);
  const w=560,h=height,pad=24;const max=Math.max(10,...data.map(d=>d.value));
  const pts=data.map((d,i)=>[pad+i/(data.length-1||1)*(w-pad*2),h-22-(d.value/max)*(h-42)]);
  const path=pts.map((p,i)=>i===0?'M'+p.join(','):('L'+p.join(','))).join(' ');
  return <svg viewBox={`0 0 ${w} ${h}`} className="w-full" onMouseLeave={()=>setHover(null)} role="img" aria-label="Activity trend">
    <defs><linearGradient id={'ag'+gid} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={hexA(color,0.4)}/><stop offset="100%" stopColor={hexA(color,0.02)}/></linearGradient></defs>
    {[0.33,0.66,1].map(f=><line key={f} x1={pad} x2={w-pad} y1={h-22-(h-42)*f} y2={h-22-(h-42)*f} stroke="var(--line)" strokeDasharray="3 5"/>)}
    <path d={path+` L${pts[pts.length-1][0]},${h-22} L${pts[0][0]},${h-22} Z`} fill={`url(#ag${gid})`}/>
    <path d={path} fill="none" stroke={color} strokeWidth="2.2" strokeLinejoin="round"/>
    {data.map((d,i)=>(i%Math.ceil(data.length/8)===0)&&<text key={i} x={pts[i][0]} y={h-7} textAnchor="middle" fontSize="8.5" fill="var(--muted)">{d.label}</text>)}
    {pts.map((p,i)=><circle key={i} cx={p[0]} cy={p[1]} r={hover===i?4:9} fill={hover===i?color:'transparent'} stroke="none" onMouseEnter={()=>setHover(i)} style={{cursor:'pointer'}}/>)}
    {hover!==null&&<ChartTip x={pts[hover][0]} y={pts[hover][1]} w={w}>{data[hover].value}m · {data[hover].label}</ChartTip>}
  </svg>;
}
function RadarChart({axes,size=250}){
  const cx=size/2,cy=size/2,R=size/2-42;const n=axes.length;
  const pt=(i,f)=>{const a=-Math.PI/2+i*2*Math.PI/n;return[cx+Math.cos(a)*R*f,cy+Math.sin(a)*R*f];};
  const poly=axes.map((a,i)=>pt(i,clamp(a.value,0,100)/100).join(',')).join(' ');
  return <svg viewBox={`0 0 ${size} ${size}`} className="w-full max-w-[280px] mx-auto" role="img" aria-label="Subject mastery radar">
    {[0.33,0.66,1].map(f=><polygon key={f} points={axes.map((_,i)=>pt(i,f).join(',')).join(' ')} fill="none" stroke="var(--line)"/>)}
    {axes.map((_,i)=>{const p=pt(i,1);return <line key={i} x1={cx} y1={cy} x2={p[0]} y2={p[1]} stroke="var(--line)"/>;})}
    <polygon points={poly} fill={hexA(PALETTE.violet,0.28)} stroke="#0D8576" strokeWidth="2" strokeLinejoin="round"/>
    {axes.map((a,i)=>{const p=pt(i,clamp(a.value,0,100)/100);const lp=pt(i,1.22);
      return <g key={i}><circle cx={p[0]} cy={p[1]} r="3.4" fill={a.color}/><text x={lp[0]} y={lp[1]} textAnchor="middle" fontSize="9.5" fill="var(--muted)" fontWeight="600">{a.label}</text><text x={lp[0]} y={lp[1]+11} textAnchor="middle" fontSize="9" fill={a.color} fontWeight="700">{Math.round(a.value)}</text></g>;})}
  </svg>;
}
function DonutChart({parts,size=190}){
  const total=parts.reduce((a,p)=>a+p.value,0)||1;const r=size/2-16,c=2*Math.PI*r;let off=0;
  const[hover,setHover]=useState(null);
  return <div className="flex items-center gap-5 flex-wrap justify-center">
    <svg width={size} height={size} className="-rotate-90 shrink-0" role="img" aria-label="Mastery distribution">
      <circle cx={size/2} cy={size/2} r={r} fill="none" stroke="var(--surface2)" strokeWidth="16"/>
      {parts.map((p,i)=>{const frac=p.value/total;const seg=<circle key={i} cx={size/2} cy={size/2} r={r} fill="none" stroke={p.color} strokeWidth={hover===i?20:16} strokeDasharray={`${frac*c} ${c}`} strokeDashoffset={-off*c} strokeLinecap="butt" opacity={hover===null||hover===i?1:0.3} style={{transition:'all .2s',cursor:'pointer'}} onMouseEnter={()=>setHover(i)} onMouseLeave={()=>setHover(null)}/>;off+=frac;return seg;})}
      <g className="rotate-90" style={{transformOrigin:'center'}}><text x={size/2} y={size/2-2} textAnchor="middle" fontSize="26" fontWeight="700" fill="var(--text)" fontFamily="Lexend">{hover!==null?parts[hover].value:total}</text><text x={size/2} y={size/2+16} textAnchor="middle" fontSize="9" fill="var(--muted)">{hover!==null?parts[hover].label:'topics tracked'}</text></g>
    </svg>
    <div className="space-y-2">{parts.map((p,i)=><button key={i} className="flex items-center gap-2 text-xs w-full text-left" onMouseEnter={()=>setHover(i)} onMouseLeave={()=>setHover(null)}>
      <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{background:p.color}}/><span className="text-mut flex-1">{p.label}</span><span className="font-mono font-semibold">{p.value}</span></button>)}</div>
  </div>;
}
function TrendChart({points,height=170}){
  const[hover,setHover]=useState(null);const w=560,h=height,pad=26;
  const pts=points.map((p,i)=>[pad+i/(points.length-1||1)*(w-pad*2),h-24-(p.score/100)*(h-46)]);
  const path=pts.map((p,i)=>(i?'L':'M')+p.join(',')).join(' ');
  const avg=points.reduce((a,p)=>a+p.score,0)/(points.length||1);
  return <svg viewBox={`0 0 ${w} ${h}`} className="w-full" onMouseLeave={()=>setHover(null)} role="img" aria-label="Quiz score trend">
    <line x1={pad} x2={w-pad} y1={h-24-(avg/100)*(h-46)} y2={h-24-(avg/100)*(h-46)} stroke="#E9B949" strokeDasharray="5 5" opacity="0.6"/>
    <text x={w-pad} y={h-28-(avg/100)*(h-46)} textAnchor="end" fontSize="8.5" fill="#E9B949">avg {Math.round(avg)}%</text>
    <path d={path} fill="none" stroke="#E85D75" strokeWidth="2.4" strokeLinejoin="round"/>
    {pts.map((p,i)=><g key={i}><circle cx={p[0]} cy={p[1]} r={hover===i?5:3.2} fill={points[i].score>=80?'#34C77B':points[i].score>=55?'#E9B949':'#EF5350'} stroke="var(--surface)" strokeWidth="1.5" onMouseEnter={()=>setHover(i)} style={{cursor:'pointer'}}/></g>)}
    {points.map((p,i)=>(i%Math.ceil(points.length/7)===0)&&<text key={i} x={pts[i][0]} y={h-8} textAnchor="middle" fontSize="8.5" fill="var(--muted)">{p.label}</text>)}
    {hover!==null&&<ChartTip x={pts[hover][0]} y={pts[hover][1]} w={w}>{points[hover].score}% · {points[hover].topic}</ChartTip>}
  </svg>;
}

export { AreaChart, BarsChart, ChartTip, DonutChart, RadarChart, TrendChart };
