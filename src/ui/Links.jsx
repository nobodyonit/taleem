import React from 'react';
import { cls } from '../lib/utils.js';
import { Icon } from './Icon.jsx';
import { Btn } from './primitives.jsx';

/* Links on a topic: a document, a website, a YouTube video or a shared AI chat.
   Only plain http(s) addresses are accepted. They always open in a new tab. Nothing is fetched or embedded. */
const KINDS={
  document:{label:'Document',icon:'file',tone:'sky'},
  website:{label:'Website',icon:'external',tone:'cyan'},
  video:{label:'YouTube video',icon:'play',tone:'coral'},
  ai:{label:'AI chat',icon:'sparkles',tone:'violet'},
};
const MAX_LINKS=8,MAX_URL=300,MAX_TITLE=80;

const safeUrl=(u)=>{try{const x=new URL(String(u||'').trim());return(x.protocol==='https:'||x.protocol==='http:')?x.href:null;}catch(_){return null;}};
function host(u){try{return new URL(u).hostname.replace(/^www\./,'');}catch(_){return '';}}
function detectKind(url){
  const h=host(url).toLowerCase();let path='';try{path=new URL(url).pathname.toLowerCase();}catch(_){}
  if(/(^|\.)youtube\.com$|(^|\.)youtu\.be$|(^|\.)youtube-nocookie\.com$/.test(h))return 'video';
  if(/(^|\.)chatgpt\.com$|(^|\.)chat\.openai\.com$|(^|\.)claude\.ai$|(^|\.)gemini\.google\.com$|(^|\.)g\.co$|(^|\.)perplexity\.ai$|(^|\.)copilot\.microsoft\.com$|(^|\.)grok\.com$|(^|\.)chat\.deepseek\.com$/.test(h))return 'ai';
  if(/(^|\.)(docs|drive|sheets|slides)\.google\.com$|(^|\.)(onedrive\.live\.com|1drv\.ms|sharepoint\.com|dropbox\.com|notion\.so|scribd\.com|slideshare\.net)$/.test(h)||/\.(pdf|docx?|pptx?|xlsx?|txt)$/.test(path))return 'document';
  return 'website';
}
/* turn editor rows into what is stored; throws a friendly message when something is wrong */
function cleanLinks(rows){
  const filled=(rows||[]).filter(r=>(r.url||'').trim()||(r.title||'').trim());
  const out=[];
  for(const r of filled){
    const url=safeUrl(r.url);
    if(!url)throw new Error('Every link needs a full address starting with https://');
    if(url.length>MAX_URL)throw new Error('One link is too long. Use a shorter address (up to '+MAX_URL+' characters).');
    const kind=KINDS[r.kind]?r.kind:detectKind(url);
    out.push({title:((r.title||'').trim()||KINDS[kind].label).slice(0,MAX_TITLE),url,kind});
  }
  if(out.length>MAX_LINKS)throw new Error('You can add up to '+MAX_LINKS+' links.');
  return out;
}
/* read stored links (also the older {title,url} shape without a kind) for display */
function readLinks(list){return(list||[]).map(r=>{const url=safeUrl(r&&r.url);return url?{title:(r.title||'').trim()||host(url),url,kind:KINDS[r.kind]?r.kind:detectKind(url)}:null;}).filter(Boolean);}

function LinkEditor({links,onChange,error,label='Links (optional)',testid='link-editor'}){
  const set=(i,k,v)=>onChange(links.map((r,j)=>j===i?{...r,[k]:v}:r));
  return <div role="group" aria-label={label} data-testid={testid}>
    <span className="block text-xs font-semibold text-mut mb-1.5">{label}</span>
    <div className="space-y-2">{links.map((r,i)=>{const u=safeUrl(r.url);const kind=KINDS[r.kind]?r.kind:(u?detectKind(u):'website');
      return <div key={i} className="flex gap-2 items-center flex-wrap sm:flex-nowrap" data-testid="res-row">
        <select className="inp !w-auto shrink-0 !py-2 text-xs" value={KINDS[r.kind]?r.kind:'auto'} onChange={e=>set(i,'kind',e.target.value)} aria-label={'Link type '+(i+1)} title={'Detected: '+KINDS[kind].label}>
          <option value="auto">Auto ({KINDS[kind].label})</option>{Object.entries(KINDS).map(([k,v])=><option key={k} value={k}>{v.label}</option>)}</select>
        <input className="inp w-36 shrink-0" maxLength={MAX_TITLE} value={r.title||''} onChange={e=>set(i,'title',e.target.value)} placeholder="Name, e.g. Notes" aria-label={'Link name '+(i+1)}/>
        <input className={cls('inp flex-1 min-w-[140px]',error&&'inp-err')} maxLength={MAX_URL} value={r.url||''} onChange={e=>set(i,'url',e.target.value)} placeholder="https://…" aria-label={'Link address '+(i+1)}/>
        <button type="button" className="text-mut hover:text-coral p-1.5" aria-label={'Remove link '+(i+1)} onClick={()=>onChange(links.filter((_,j)=>j!==i))}><Icon name="trash" size={13}/></button></div>;})}
      {links.length<MAX_LINKS&&<Btn size="sm" variant="s" icon="plus" onClick={()=>onChange([...links,{title:'',url:'',kind:'auto'}])}>Add a link</Btn>}</div>
    {error&&<span className="flex items-center gap-1 text-xs mt-1.5" style={{color:'var(--coral-t)'}}><Icon name="warn" size={12}/>{error}</span>}
    <span className="block text-[11px] text-mut mt-1.5">A document, website, YouTube video or a shared AI chat (ChatGPT, Gemini, Claude). Files stay in your Google Drive, OneDrive or Dropbox; set sharing to “anyone with the link can view”.</span>
  </div>;
}

function LinkList({links,heading,testid='topic-links'}){
  const list=readLinks(links);if(!list.length)return null;
  return <div className="mt-4" data-testid={testid}>
    {heading&&<div className="text-xs font-bold uppercase tracking-wider text-mut mb-2">{heading}</div>}
    <div className="grid sm:grid-cols-2 gap-2">{list.map((r,i)=>{const k=KINDS[r.kind];
      return <a key={i} href={r.url} target="_blank" rel="noopener noreferrer" data-kind={r.kind} className="flex items-center gap-3 px-3.5 py-3 rounded-xl border border-line bg-surface2 hover:border-violet transition-colors">
        <span className="w-9 h-9 rounded-lg flex items-center justify-center shrink-0" style={{background:`var(--${k.tone}-bg, rgba(120,120,120,.12))`,color:`var(--${k.tone}-t)`}}><Icon name={k.icon} size={16}/></span>
        <span className="min-w-0 flex-1"><span className="block text-sm font-semibold truncate">{r.title}</span>
          <span className="block text-[11px] text-mut truncate">{k.label} · {host(r.url)}</span></span>
        <Icon name="external" size={12} className="text-mut shrink-0"/></a>;})}</div>
  </div>;
}
export { KINDS, LinkEditor, LinkList, cleanLinks, detectKind, readLinks, safeUrl };
