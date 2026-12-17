import React, { useCallback, useEffect, useRef, useState } from 'react';
import { PALETTE, cls, hexA } from '../lib/utils.js';
import { Icon } from '../ui/Icon.jsx';
import { Btn, Skel, useApp } from '../ui/primitives.jsx';

/* ================= SMALL SHARED PIECES FOR THE CLASSROOM PAGES ================= */

// Loads something async and lets the page reload it. `silent` reloads keep the old data on screen.
function useAsync(fn,deps){
  const[st,setSt]=useState({loading:true,data:null,error:''});const tick=useRef(0);
  const load=useCallback(async(silent)=>{const my=++tick.current;if(!silent)setSt(s=>({...s,loading:true,error:''}));
    try{const data=await fn();if(my===tick.current)setSt({loading:false,data,error:''});}
    catch(e){if(my===tick.current)setSt(s=>({loading:false,data:silent===true?s.data:null,error:e.detail||e.message||'Something went wrong.'}));}},deps);
  useEffect(()=>{load();},[load]);
  return{...st,reload:load};
}
function LoadError({error,onRetry}){
  return <div className="card p-6 flex flex-col items-center text-center gap-3" role="alert">
    <Icon name="warn" size={22} style={{color:'var(--amber-t)'}}/><p className="text-sm text-mut max-w-md">{error}</p>
    {onRetry&&<Btn size="sm" variant="s" icon="refresh" onClick={()=>onRetry()}>Try again</Btn>}</div>;
}
function ListSkel({n=3}){return <div className="space-y-3">{Array.from({length:n}).map((_,i)=><Skel key={i} className="h-20"/>)}</div>;}

function CodeBadge({code,onCopy,className='',what='Class code',share='your students',testid='join-code'}){
  const{toast}=useApp();
  if(!code)return null;
  return <button type="button" data-testid={testid} title={'Copy '+what.toLowerCase()} className={cls('inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border border-line2 bg-surface2 font-mono font-bold tracking-[0.25em] text-sm hover:border-violet focus-ring',className)}
    onClick={()=>{try{navigator.clipboard?.writeText(code);}catch(_){}toast(what+' '+code+' copied. Share it with '+share+'.','success');onCopy&&onCopy();}}>
    {code}<Icon name="copy" size={13} className="text-mut tracking-normal"/></button>;
}
const colorOf=(c)=>PALETTE[c]||PALETTE.violet;

// Plain-text lessons with a little formatting: # headings, - bullets, 1. lists, ``` code, **bold**, `code`.
function inline(text,key){
  const parts=String(text).split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((p,i)=>/^\*\*[^*]+\*\*$/.test(p)?<strong key={key+i}>{p.slice(2,-2)}</strong>:/^`[^`]+`$/.test(p)?<code key={key+i} className="px-1 rounded bg-surface2 font-mono text-[12px]">{p.slice(1,-1)}</code>:<React.Fragment key={key+i}>{p}</React.Fragment>);
}
function RichText({text}){
  const lines=String(text||'').replace(/\r/g,'').split('\n');const out=[];let i=0,k=0;
  while(i<lines.length){
    const ln=lines[i];
    if(/^```/.test(ln)){const buf=[];i++;while(i<lines.length&&!/^```/.test(lines[i])){buf.push(lines[i]);i++;}i++;
      out.push(<pre key={k++} className="rounded-xl bg-surface2 border border-line p-3 overflow-x-auto text-[12px] font-mono my-3"><code>{buf.join('\n')}</code></pre>);continue;}
    if(/^#{1,3}\s+/.test(ln)){out.push(<h4 key={k++} className="font-display font-semibold text-base mt-5 mb-1.5">{inline(ln.replace(/^#{1,3}\s+/,''),'h'+k)}</h4>);i++;continue;}
    if(/^\s*[-*•]\s+/.test(ln)){const items=[];while(i<lines.length&&/^\s*[-*•]\s+/.test(lines[i])){items.push(lines[i].replace(/^\s*[-*•]\s+/,''));i++;}
      out.push(<ul key={k++} className="list-disc pl-5 space-y-1 my-2 text-sm leading-relaxed">{items.map((t,j)=><li key={j}>{inline(t,'u'+j)}</li>)}</ul>);continue;}
    if(/^\s*\d+[.)]\s+/.test(ln)){const items=[];while(i<lines.length&&/^\s*\d+[.)]\s+/.test(lines[i])){items.push(lines[i].replace(/^\s*\d+[.)]\s+/,''));i++;}
      out.push(<ol key={k++} className="list-decimal pl-5 space-y-1 my-2 text-sm leading-relaxed">{items.map((t,j)=><li key={j}>{inline(t,'o'+j)}</li>)}</ol>);continue;}
    if(!ln.trim()){i++;continue;}
    const buf=[ln];i++;while(i<lines.length&&lines[i].trim()&&!/^(```|#{1,3}\s|\s*[-*•]\s|\s*\d+[.)]\s)/.test(lines[i])){buf.push(lines[i]);i++;}
    out.push(<p key={k++} className="text-sm leading-relaxed my-2 whitespace-pre-line">{inline(buf.join('\n'),'p'+k)}</p>);
  }
  return <div>{out}</div>;
}
const safeUrl=(u)=>{try{const x=new URL(u);return(x.protocol==='https:'||x.protocol==='http:')?x.href:null;}catch(_){return null;}};
const STATUS={present:{label:'Present',short:'P',color:'mint'},absent:{label:'Absent',short:'A',color:'coral'},leave:{label:'Leave',short:'L',color:'amber'}};
function pctColor(pct,target){if(pct==null)return 'var(--muted)';return pct>=target?'var(--mint-t)':pct>=target-10?'var(--amber-t)':'var(--coral-t)';}
const ATT_TARGET_KEY='ll-att-target';
const getTarget=()=>{try{const v=parseInt(localStorage.getItem(ATT_TARGET_KEY),10);return v>=1&&v<=100?v:75;}catch(_){return 75;}};

export { ATT_TARGET_KEY, CodeBadge, ListSkel, LoadError, RichText, STATUS, colorOf, getTarget, pctColor, safeUrl, useAsync };
