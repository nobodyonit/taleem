import React, { useEffect, useState } from 'react';
import { PALETTE, cls, fmtRel, hexA } from '../lib/utils.js';
import { store } from '../store/store.js';
import { Icon } from './Icon.jsx';
import { Btn, Chip, IBtn, Modal, Toggle, useApp } from './primitives.jsx';

/* ================= AI KEYS (add / rename / default / model / remove — Gemini, OpenAI, Anthropic) ================= */
const PROVIDER_META={
  gemini:{name:'Gemini',full:'Google Gemini',color:'sky',keyUrl:'https://aistudio.google.com/apikey',hint:'Free key, no card needed',placeholder:'AIza… or AQ.…'},
  openai:{name:'OpenAI',full:'OpenAI',color:'mint',keyUrl:'https://platform.openai.com/api-keys',hint:'Pay-as-you-go key',placeholder:'sk-…'},
  groq:{name:'Groq',full:'Groq',color:'magenta',keyUrl:'https://console.groq.com/keys',hint:'Free key, very fast',placeholder:'gsk_…'},
  custom:{name:'Other',full:'Other (any OpenAI-compatible)',color:'cyan',keyUrl:'',hint:'Mistral, DeepSeek, OpenRouter, Together, xAI…',placeholder:'Paste the key'},
  anthropic:{name:'Claude',full:'Anthropic Claude',color:'amber',keyUrl:'https://console.anthropic.com/settings/keys',hint:'Pay-as-you-go key',placeholder:'sk-ant-…'},
};
const PROVIDER_IDS=Object.keys(PROVIDER_META);
const CUSTOM_PRESETS=[
  {name:'OpenRouter',url:'https://openrouter.ai/api/v1',model:'openai/gpt-4o-mini'},
  {name:'Mistral',url:'https://api.mistral.ai/v1',model:'mistral-small-latest'},
  {name:'DeepSeek',url:'https://api.deepseek.com/v1',model:'deepseek-chat'},
  {name:'Together',url:'https://api.together.xyz/v1',model:'meta-llama/Llama-3.3-70B-Instruct-Turbo'},
  {name:'xAI',url:'https://api.x.ai/v1',model:'grok-3-mini'},
  {name:'Cerebras',url:'https://api.cerebras.ai/v1',model:'llama-3.3-70b'},
];
function detectProviderOf(key){const k=String(key||'').trim();if(/^gsk_/.test(k))return 'groq';if(/^sk-ant-/.test(k))return 'anthropic';if(/^sk-/.test(k))return 'openai';if(/^(AIza|AQ\.)/.test(k))return 'gemini';return null;}
const looksLikeApiKey=(k)=>/^[\x21-\x7e]{20,400}$/.test(String(k||'').trim());
function providerName(p){return (PROVIDER_META[p]||{}).name||p;}

function ProviderBadge({provider,className=''}){const m=PROVIDER_META[provider]||{name:provider,color:'violet'};
  return <Chip color={m.color} className={cls('!text-[10px]',className)}><Icon name={provider==='gemini'?'sparkles':provider==='openai'||provider==='groq'||provider==='custom'?'zap':'brain'} size={10}/>{m.name}</Chip>;}

/* One key input row: provider picker (auto-detect), the key itself, optional name. Used at sign-up and in Settings. */
function KeyInputRow({value,onChange,error,onRemove,autoFocus,compact}){
  const[show,setShow]=useState(false);
  const detected=detectProviderOf(value.apiKey);
  const effective=value.provider==='auto'?detected:value.provider;
  const meta=PROVIDER_META[effective];
  return <div className="space-y-2">
    <div className={cls('grid gap-2',compact?'grid-cols-[130px_1fr]':'sm:grid-cols-[150px_1fr]')}>
      <select className="inp !py-2" value={value.provider} onChange={e=>onChange({...value,provider:e.target.value})} aria-label="AI provider">
        <option value="auto">Auto-detect</option>{PROVIDER_IDS.map(p=><option key={p} value={p}>{PROVIDER_META[p].full}</option>)}</select>
      <div className="relative"><input className={cls('inp !pr-16 font-mono',error&&'inp-err')} type={show?'text':'password'} autoComplete="new-password" data-1p-ignore="true" data-lpignore="true" data-form-type="other" spellCheck={false} autoFocus={autoFocus}
          placeholder={meta?meta.placeholder:'Paste an API key'} value={value.apiKey} onChange={e=>onChange({...value,apiKey:e.target.value})} aria-label="API key"/>
        <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1">
          <button type="button" className="text-mut hover:text-ink p-1" onClick={()=>setShow(s=>!s)} aria-label="Toggle key visibility"><Icon name={show?'eyeOff':'eye'} size={15}/></button>
          {onRemove&&<button type="button" className="text-mut hover:text-coral p-1" onClick={onRemove} aria-label="Remove this key"><Icon name="x" size={14}/></button>}</div></div>
    </div>
    {effective==='custom'&&<div className="space-y-2 rounded-lg border border-line p-2.5">
      <div className="flex flex-wrap gap-1.5 items-center text-[11px] text-mut">Quick fill:{CUSTOM_PRESETS.map(p=><button key={p.name} type="button" className="px-2 py-0.5 rounded-full border border-line hover:border-violet hover:text-violet" onClick={()=>onChange({...value,baseUrl:p.url,model:p.model,provider:'custom'})}>{p.name}</button>)}</div>
      <input className="inp !py-2 font-mono text-xs" placeholder="Provider web address, e.g. https://api.mistral.ai/v1" value={value.baseUrl||''} onChange={e=>onChange({...value,baseUrl:e.target.value})} aria-label="Provider address (base URL)" spellCheck={false}/>
      <input className="inp !py-2 font-mono text-xs" placeholder="Model name this key uses, e.g. mistral-small-latest" value={value.model||''} onChange={e=>onChange({...value,model:e.target.value})} aria-label="Model name" spellCheck={false}/>
      <p className="text-[10px] text-mut">Works with any service that offers an “OpenAI-compatible” API. Copy the address and model name from that provider’s docs.</p></div>}
    <div className="flex items-center gap-2 flex-wrap text-[11px] min-h-[18px]">
      {value.provider==='auto'&&value.apiKey.trim().length>6&&(detected?<span className="text-mut flex items-center gap-1">Detected <ProviderBadge provider={detected}/></span>:<span style={{color:'var(--amber-t)'}}>Couldn’t tell which provider this is — pick it on the left.</span>)}
      {value.provider!=='auto'&&detected&&detected!==value.provider&&<span style={{color:'var(--amber-t)'}}>This looks like a {PROVIDER_META[detected].full} key.</span>}
      <span className="ml-auto flex items-center gap-3">{(meta?[effective]:PROVIDER_IDS).filter(p=>PROVIDER_META[p].keyUrl).map(p=><a key={p} className="font-semibold text-violet hover:underline flex items-center gap-1" href={PROVIDER_META[p].keyUrl} target="_blank" rel="noopener noreferrer">Get {p==='openai'?'an':'a'} {PROVIDER_META[p].name} key<Icon name="external" size={10}/></a>)}</span>
    </div>
    {error&&<p className="text-[11px] flex items-center gap-1" style={{color:'var(--coral-t)'}}><Icon name="warn" size={11}/>{error}</p>}
  </div>;
}
function keyRowError(v){const k=v.apiKey.trim();if(!k)return null;if(!looksLikeApiKey(k))return 'That does not look like an API key — copy the whole key, no spaces.';
  if(v.provider==='auto'&&!detectProviderOf(k))return 'Pick which provider this key is for.';
  if(v.provider==='custom'){if(!/^https:\/\//i.test((v.baseUrl||'').trim()))return 'Enter the provider address starting with https://';if(!(v.model||'').trim())return 'Enter the model name this key should use.';}return null;}

function ModelSelect({keyRow,onChange,className}){
  const[state,setState]=useState({loading:false,models:null,err:''});
  const load=async(refresh)=>{setState(s=>({...s,loading:true,err:''}));try{const r=await store.listModels(keyRow.id,refresh);setState({loading:false,models:r.models,err:''});}catch(e){setState({loading:false,models:null,err:e.detail||e.message});}};
  const list=state.models||[];const cur=keyRow.defaultModel;
  const options=list.some(m=>m.id===cur)||!cur?list:[{id:cur,label:''},...list];
  return <div className={cls('flex items-center gap-1.5',className)}>
    <select className="inp !py-1.5 !text-xs font-mono" value={cur||''} onFocus={()=>{if(!state.models&&!state.loading)load();}} onMouseDown={()=>{if(!state.models&&!state.loading)load();}}
      onChange={e=>onChange(e.target.value)} aria-label={'Model for '+keyRow.label}>
      {!state.models&&<option value={cur||''}>{cur||'Default model'}{state.loading?' (loading…)':''}</option>}
      {state.models&&options.map(m=><option key={m.id} value={m.id}>{m.id}{m.label&&m.label!==m.id?' — '+m.label:''}</option>)}
    </select>
    <IBtn icon={state.loading?'loader':'refresh'} label="Reload model list" size={13} className={state.loading?'spin':''} onClick={()=>load(true)}/>
    {state.err&&<span className="text-[10px]" style={{color:'var(--coral-t)'}}>{state.err}</span>}
  </div>;
}

function AiKeysManager(){
  const{toast,settings,updateSettings}=useApp();
  const[,force]=useState(0);
  const[loadErr,setLoadErr]=useState('');
  const[form,setForm]=useState({provider:'auto',apiKey:'',label:'',makeDefault:false,baseUrl:'',model:''});
  const[formErr,setFormErr]=useState('');const[busy,setBusy]=useState(false);
  const[editing,setEditing]=useState(null);const[editLabel,setEditLabel]=useState('');
  const[confirmDel,setConfirmDel]=useState(null);const[rowBusy,setRowBusy]=useState(null);
  useEffect(()=>{const u=store.sub('*',()=>force(x=>x+1));store.loadKeys(true).catch(e=>setLoadErr(e.detail||'Could not load your keys.'));return u;},[]);
  const keys=store.keys;
  const add=async()=>{setFormErr('');const e=keyRowError(form);if(e){setFormErr(e);return;}if(!form.apiKey.trim()){setFormErr('Paste a key first.');return;}
    setBusy(true);
    try{const k=await store.addKey({apiKey:form.apiKey,provider:form.provider==='auto'?undefined:form.provider,label:form.label.trim(),makeDefault:form.makeDefault,baseUrl:form.provider==='custom'?form.baseUrl.trim():undefined,defaultModel:form.provider==='custom'?form.model.trim():undefined});
      setForm({provider:'auto',apiKey:'',label:'',makeDefault:false,baseUrl:'',model:''});toast(providerName(k.provider)+' key verified and saved (encrypted) — using '+k.defaultModel+'.','success');}
    catch(ex){setFormErr(ex.detail||ex.message);}setBusy(false);};
  const act=async(id,fn,okMsg)=>{setRowBusy(id);try{await fn();if(okMsg)toast(okMsg,'success');}catch(ex){toast(ex.detail||ex.message,'error');}setRowBusy(null);};
  const saveLabel=(k)=>{const v=editLabel.trim();if(!v||v===k.label){setEditing(null);return;}act(k.id,()=>store.updateKey(k.id,{label:v}),'Key renamed.');setEditing(null);};
  return <div className="space-y-4">
    {loadErr&&<p className="text-xs" style={{color:'var(--coral-t)'}}>{loadErr}</p>}
    {!keys&&!loadErr&&<div className="space-y-2"><div className="skel h-14"/><div className="skel h-14"/></div>}
    {keys&&keys.length===0&&<div className="rounded-xl border p-4 flex items-start gap-3" style={{borderColor:hexA(PALETTE.amber,0.35),background:hexA(PALETTE.amber,0.06)}}>
      <Icon name="key" size={16} className="text-amber shrink-0 mt-0.5"/><div className="text-xs text-mut">No AI keys yet — the assistant answers from the offline engine. Add a free Gemini key, or an OpenAI / Anthropic key. You can save several and switch between them per chat.</div></div>}
    {keys&&keys.length>0&&<div className="space-y-2">{keys.map(k=><div key={k.id} className={cls('rounded-xl border bg-surface2 p-3.5',k.isDefault?'border-violet/60':'border-line')}>
      <div className="flex items-center gap-2 flex-wrap">
        <ProviderBadge provider={k.provider}/>
        {editing===k.id
          ?<input className="inp !py-1 !text-sm !w-48" value={editLabel} autoFocus onChange={e=>setEditLabel(e.target.value)} onBlur={()=>saveLabel(k)} onKeyDown={e=>{if(e.key==='Enter')saveLabel(k);if(e.key==='Escape')setEditing(null);}} aria-label="Key name" maxLength={60}/>
          :<button className="text-sm font-semibold hover:text-violet flex items-center gap-1 focus-ring rounded" onClick={()=>{setEditing(k.id);setEditLabel(k.label);}} title="Rename">{k.label}<Icon name="pencil" size={11} className="text-mut"/></button>}
        <span className="font-mono text-[11px] text-mut">{k.hint}</span>
        {k.isDefault?<Chip color="violet" className="!text-[10px]"><Icon name="star" size={10}/>Default</Chip>
          :<Btn size="sm" variant="ghost" icon="star" loading={rowBusy===k.id} onClick={()=>act(k.id,()=>store.updateKey(k.id,{makeDefault:true}),k.label+' is now your default key.')}>Make default</Btn>}
        <div className="flex-1"/>
        <IBtn icon="trash" label={'Remove '+k.label} size={14} onClick={()=>setConfirmDel(k)}/>
      </div>
      <div className="flex items-center gap-2 flex-wrap mt-2.5">
        <span className="text-[11px] text-mut">Model</span>
        <ModelSelect keyRow={k} onChange={m=>act(k.id,()=>store.updateKey(k.id,{defaultModel:m}),'Model set to '+m+'.')}/>
        <span className="text-[10px] text-mut ml-auto">{k.lastError?<span style={{color:'var(--amber-t)'}}><Icon name="warn" size={10} className="inline -mt-0.5"/> Last problem: {k.lastError}</span>:k.lastUsedAt?'Last used '+fmtRel(k.lastUsedAt):'Added '+fmtRel(k.createdAt)}</span>
      </div></div>)}</div>}
    {keys&&keys.length>1&&<div className="flex items-center justify-between gap-3 rounded-xl border border-line px-3.5 py-3">
      <div><div className="text-sm font-semibold">Automatic fallback</div><div className="text-xs text-mut">If a key is out of quota, invalid or down, try my other keys so the chat keeps going.</div></div>
      <Toggle checked={settings.ai_fallback!==false} onChange={v=>updateSettings({ai_fallback:v})} label="Automatic fallback"/></div>}
    <div className="rounded-xl border border-line2 p-4 space-y-3" style={{background:hexA(PALETTE.violet,0.04)}}>
      <div className="text-sm font-semibold flex items-center gap-2"><Icon name="plus" size={14} className="text-violet"/>{keys&&keys.length?'Add another key':'Add your first key'}</div>
      <KeyInputRow value={form} onChange={v=>{setForm(f=>({...f,...v}));setFormErr('');}} error={formErr}/>
      <div className="grid sm:grid-cols-[1fr_auto] gap-2 items-center">
        <input className="inp" placeholder="Name (optional) — e.g. “My free Gemini”" value={form.label} maxLength={60} onChange={e=>setForm(f=>({...f,label:e.target.value}))} aria-label="Key name"/>
        {keys&&keys.length>0&&<label className="flex items-center gap-2 text-xs text-mut cursor-pointer select-none"><input type="checkbox" className="accent-violet" checked={form.makeDefault} onChange={e=>setForm(f=>({...f,makeDefault:e.target.checked}))}/>Make default</label>}
      </div>
      <Btn variant="p" icon="shield" loading={busy} onClick={add} disabled={!form.apiKey.trim()}>Verify & save</Btn>
      <p className="text-[11px] text-mut">Keys are checked with the provider, encrypted on the server (AES-256-GCM) and never shown again — only the last 4 characters.</p>
    </div>
    <Modal open={!!confirmDel} onClose={()=>setConfirmDel(null)} title="Remove this key?" footer={<><Btn variant="ghost" onClick={()=>setConfirmDel(null)}>Cancel</Btn>
      <Btn variant="danger" icon="trash" onClick={()=>{const k=confirmDel;setConfirmDel(null);act(k.id,()=>store.removeKey(k.id),k.label+' removed from your account.');}}>Remove key</Btn></>}>
      <p className="text-sm text-mut">“{confirmDel?.label}” ({confirmDel&&providerName(confirmDel.provider)}, {confirmDel?.hint}) will be deleted from your account. Chats that used it switch to your default key. Your chats themselves are not deleted.</p></Modal>
  </div>;
}

export { AiKeysManager, CUSTOM_PRESETS, KeyInputRow, ModelSelect, PROVIDER_IDS, PROVIDER_META, ProviderBadge, detectProviderOf, keyRowError, looksLikeApiKey, providerName };
