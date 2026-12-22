import { NO_TEXT } from '../lib/files.js';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AI } from '../ai/assistant.js';
import { LEVELS } from '../data/library.js';
import { retrieve } from '../engines/learning.js';
import { TTS } from '../lib/tts.js';
import { PALETTE, cls, dayKey, fmtRel, hexA, nowISO } from '../lib/utils.js';
import { store } from '../store/store.js';
import { PROVIDER_META, providerName } from '../ui/AiKeys.jsx';
import { Icon } from '../ui/Icon.jsx';
import { Btn, Chip, Drawer, IBtn, useApp, useRows } from '../ui/primitives.jsx';

/* ================= AI ASSISTANT PAGE ================= */
const AI_ERRORS={
  'no-key':'Add an AI key to get AI answers',
  'key-invalid':'That key was rejected by its provider',
  'key-unreadable':'That saved key can’t be read any more — add it again',
  'quota':'That key hit its rate limit',
  'no-credit':'That key has no credit left',
  'model-not-found':'That model isn’t available for this key',
  'key-not-found':'The key picked for this chat was deleted',
};
function fallbackNote(list){if(!list||!list.length)return '';
  return 'Switched from '+list.map(f=>(f.label||providerName(f.provider))+(AI_ERRORS[f.error]?' ('+AI_ERRORS[f.error].replace(/^That key /,'').replace(/^That /,'')+')':'')).join(', ');}

/* Send only the most relevant parts of a long document (the server keeps the best 14). */
function pickChunks(question,all){if(all.length<=40)return all;
  const hits=retrieve(question,all,40).map(h=>h.chunk);const seen=new Set(hits);
  for(const c of all){if(hits.length>=40)break;if(!seen.has(c)){hits.push(c);seen.add(c);}}
  return hits.sort((a,b)=>(a.page-b.page)||((a.ord||0)-(b.ord||0)));}
/* Which saved key + model this conversation uses. '' means "my default key" / "the key's default model". */
function AiPicker({conv:convIn,keys,settings,onChange,flash,pickerRef}){
  const conv=convIn||{ai_key_id:settings.ai_key_id,ai_model:settings.ai_model};
  const[models,setModels]=useState(null);const[loading,setLoading]=useState(false);
  const key=keys.find(k=>k.id===conv?.ai_key_id)||null;
  const effective=key||keys.find(k=>k.isDefault)||keys[0];
  useEffect(()=>{setModels(null);},[effective&&effective.id]);
  const loadModels=async()=>{if(!effective||models||loading)return;setLoading(true);try{const r=await store.listModels(effective.id);setModels(r.models);}catch(_){setModels(null);}setLoading(false);};
  const curModel=key&&conv.ai_model?conv.ai_model:'';
  return <div ref={pickerRef} className={cls('flex items-center gap-1.5 rounded-xl transition-shadow w-full sm:w-auto order-last sm:order-none',flash&&'ring-2 ring-violet shadow-glow')}>
    <select className="inp !py-1.5 !text-xs flex-1 min-w-0 sm:!w-auto sm:flex-none sm:max-w-[170px]" value={key?key.id:''} onChange={e=>onChange({ai_key_id:e.target.value||null,ai_model:null})} aria-label="AI key for this chat">
      <option value="">Default · {effective?effective.label:'—'}</option>
      {keys.map(k=><option key={k.id} value={k.id}>{k.label} · {providerName(k.provider)}</option>)}
    </select>
    <select className="inp !py-1.5 !text-xs font-mono flex-1 min-w-0 sm:!w-auto sm:flex-none sm:max-w-[190px]" value={curModel} onMouseDown={loadModels} onFocus={loadModels} disabled={!key}
      title={key?'Model for this chat':'Pick a key to choose its model'} onChange={e=>onChange({ai_model:e.target.value||null})} aria-label="Model for this chat">
      <option value="">{(key||effective)?.defaultModel||'Default model'}{loading?' …':''}</option>
      {curModel&&!(models||[]).some(m=>m.id===curModel)&&<option value={curModel}>{curModel}</option>}
      {(models||[]).filter(m=>m.id!==(key||effective)?.defaultModel).map(m=><option key={m.id} value={m.id}>{m.id}</option>)}
    </select>
  </div>;
}

function AssistantPage(){
  const{toast,intent,clearIntent,settings,updateSettings,nav,aiAllowed}=useApp();
  const[,forceK]=useState(0);useEffect(()=>{const u=store.sub('*',()=>forceK(x=>x+1));if(store.engine==='cloud')store.loadKeys().catch(()=>{});return u;},[]);
  const cloud=store.engine==='cloud';
  const keys=cloud?(store.keys||[]):[];
  const keysLoaded=cloud&&!!store.keys;
  const keyMissing=keysLoaded&&keys.length===0;
  const convs=useRows('chat_conversations'),msgs=useRows('chat_messages'),docs=useRows('documents'),chunks=useRows('document_chunks');
  const[activeId,setActiveId]=useState(null);const[input,setInput]=useState('');const[busy,setBusy]=useState(false);
  const[level,setLevel]=useState(settings.level||1);const[attachOpen,setAttachOpen]=useState(false);const[listOpen,setListOpen]=useState(false);
  const[flashPicker,setFlashPicker]=useState(false);
  const endRef=useRef(null);const taRef=useRef(null);const pickerRef=useRef(null);
  const active=convs.find(c=>c.id===activeId)||null;
  const thread=useMemo(()=>msgs.filter(m=>m.conversation_id===activeId).sort((a,b)=>a.created_at.localeCompare(b.created_at)),[msgs,activeId]);
  useEffect(()=>{endRef.current?.scrollIntoView({behavior:'smooth',block:'end'});},[thread.length,busy]);
  useEffect(()=>{if(!activeId&&convs.length)setActiveId(convs.slice().sort((a,b)=>b.updated_at.localeCompare(a.updated_at))[0].id);},[convs,activeId]);
  const lastPick=()=>{const k=keys.find(x=>x.id===settings.ai_key_id);return k?{ai_key_id:k.id,ai_model:settings.ai_model||null}:{ai_key_id:null,ai_model:null};};
  const newConv=(docId)=>{const c=store.insert('chat_conversations',{title:'New conversation',level,document_id:docId||null,...lastPick()});setActiveId(c.id);setListOpen(false);return c;};
  useEffect(()=>{if(intent?.ask){const c=newConv(intent.docId);setLevel(c.level);setTimeout(()=>send(intent.ask,c,intent.docId),150);clearIntent();}
    else if(intent?.docId){newConv(intent.docId);toast('Document attached — ask anything about it.','info');clearIntent();}},[intent]);
  useEffect(()=>{if(active)setLevel(active.level);},[activeId]);
  const changePick=(patch)=>{
    if(active)store.update('chat_conversations',active.id,patch);
    const next={ai_key_id:active?active.ai_key_id:settings.ai_key_id,ai_model:active?active.ai_model:settings.ai_model,...patch};
    updateSettings({ai_key_id:next.ai_key_id||null,ai_model:next.ai_model||null});};
  const pointAtPicker=()=>{pickerRef.current?.scrollIntoView({behavior:'smooth',block:'nearest'});setFlashPicker(true);setTimeout(()=>setFlashPicker(false),1800);};
  async function send(text,convOverride,docOverride){
    const msg=(text!==undefined?text:input).trim();if(!msg||busy)return;
    let conv=convOverride||active;if(!conv)conv=newConv();
    setInput('');setBusy(true);
    const um=store.insert('chat_messages',{conversation_id:conv.id,role:'user',content:msg,source:null,citations:[]});
    if(conv.title==='New conversation')store.update('chat_conversations',conv.id,{title:msg.slice(0,48)+(msg.length>48?'…':''),level});
    store.update('chat_conversations',conv.id,{updated_at:nowISO()});
    const docId=docOverride!==undefined?docOverride:conv.document_id;
    const allDocChunks=docId?chunks.filter(c=>c.document_id===docId):null;
    const docChunks=allDocChunks?allDocChunks.filter(c=>!String(c.content).includes(NO_TEXT)):null;
    const pictureOnly=!!allDocChunks&&allDocChunks.length>0&&docChunks.length===0;
    const fresh=store.list('chat_conversations').find(c=>c.id===conv.id)||conv;
    const chosen=keys.find(k=>k.id===fresh.ai_key_id);
    let answer=null;
    if(pictureOnly){await new Promise(r=>setTimeout(r,300));
      answer={content:'I cannot read this document: its pages are pictures (a scan or photos), so there is no text for me to use, and AI models cannot see the pictures here. Please upload a version with selectable text, or type or paste the question text into a .txt file and attach that. Re-uploading also tries to read pictures automatically.',source:'local',model:null,key_label:null,fallback_from:[],citations:[],follow:[]};}
    else try{
      const history=store.list('chat_messages').filter(m=>m.conversation_id===conv.id&&m.id!==um.id).sort((a,b)=>a.created_at.localeCompare(b.created_at)).slice(-8).map(m=>({role:m.role,content:m.content}));
      const res=await AI.call('/api/ai/chat',{messages:[...history,{role:'user',content:msg}],level:LEVELS[level],
        context_chunks:docChunks?pickChunks(msg,docChunks).map(c=>({page:c.page,content:c.content})):[],
        keyId:chosen?chosen.id:undefined,model:chosen&&fresh.ai_model?fresh.ai_model:undefined,fallback:settings.ai_fallback!==false});
      const fb=(res.fallbackFrom||[]).map(f=>({label:f.keyLabel,provider:f.provider,error:f.error}));
      answer={content:res.reply,source:res.provider||'ai',model:res.model||null,key_label:res.keyLabel||null,fallback_from:fb,citations:res.citations||[],follow:res.follow_ups||[]};
      if(fb.length){toast(fallbackNote(fb)+' → '+(res.keyLabel||providerName(res.provider))+'.','info');store.loadKeys(true).catch(()=>{});}
    }catch(e){
      const code=e.message;
      const toSettings={label:'Open settings',fn:()=>nav('/app/settings',{scroll:'keys'})};
      const toPicker={label:'Switch key',fn:pointAtPicker};
      if(code==='ai-off-by-school'){toast('Your school has turned off the AI helper. The built-in offline helper answered instead.','warn');}
      else if(code==='no-key'){toast('Add an AI key (Gemini is free) to get AI answers — the offline engine answered this time.','warn',toSettings);store.loadKeys(true).catch(()=>{});}
      else if(code==='key-not-found'){toast((e.detail||'The key picked for this chat was deleted.')+' Offline engine answered.','warn',toPicker);store.update('chat_conversations',conv.id,{ai_key_id:null,ai_model:null});store.loadKeys(true).catch(()=>{});}
      else if(code!=='no-backend'){toast((e.detail||'The AI is unavailable right now.')+' Offline engine answered — your chat is kept.','warn',keys.length>1?toPicker:toSettings);store.loadKeys(true).catch(()=>{});}
      await new Promise(r=>setTimeout(r,420));
      answer={...AI.localAnswer({message:msg,level,docChunks}),ai_error:code!=='no-backend'?(e.detail||code):null};
    }
    store.insert('chat_messages',{conversation_id:conv.id,role:'assistant',content:answer.content,source:answer.source,model:answer.model||null,key_label:answer.key_label||null,
      fallback_from:answer.fallback_from||[],ai_error:answer.ai_error||null,citations:answer.citations||[],follow_ups:answer.follow||[]});
    store.insert('study_activity',{type:'chat',title:'Asked: '+msg.slice(0,50),minutes:1,day:dayKey(new Date()),meta:{}});
    setBusy(false);
  }
  const delConv=(c)=>{const cmsgs=msgs.filter(m=>m.conversation_id===c.id);
    store.removeRows('chat_messages',cmsgs.map(m=>m.id));store.removeRows('chat_conversations',[c.id]);
    if(activeId===c.id)setActiveId(null);
    toast('Conversation deleted.','info',{label:'Undo',fn:()=>store.restore([{t:'chat_conversations',rows:[c]},{t:'chat_messages',rows:cmsgs}])});};
  const attachDoc=(doc)=>{if(active){store.update('chat_conversations',active.id,{document_id:doc?doc.id:null});}setAttachOpen(false);
    toast(doc?'Attached “'+doc.name+'” — answers will cite its pages.':'Document detached.','info');};
  const listen=(m)=>{if(TTS.get().status==='playing'&&TTS.get().text===m.content){TTS.stop();}else{TTS.load(m.content);TTS.play();toast('Reading aloud — control it on the Voice page.','info');}};
  const prevUserOf=(m)=>thread.filter(x=>x.role==='user'&&x.created_at<=m.created_at).slice(-1)[0];
  const simpler=(m)=>{const prevUser=prevUserOf(m)||thread.filter(x=>x.role==='user').slice(-1)[0];send('Explain simpler: '+(prevUser?prevUser.content:'the last topic'));};
  const askAgain=(m)=>{const u=prevUserOf(m);if(u)send(u.content);};
  const activeDoc=active&&active.document_id?docs.find(d=>d.id===active.document_id):null;
  const sourceChip=(m)=>{
    if(m.source==='local'||!m.source)return <Chip color="violet" className="!text-[9px] !py-0"><Icon name="database" size={9}/>Offline engine</Chip>;
    const meta=PROVIDER_META[m.source]||{name:'AI',color:'sky'};
    return <Chip color={meta.color} className="!text-[9px] !py-0"><Icon name="cloud" size={9}/>{meta.name}{m.model?' · '+m.model:''}</Chip>;};
  const ConvList=()=> <div className="space-y-1.5">
    <Btn variant="p" icon="plus" className="w-full mb-2" onClick={()=>newConv()}>New chat</Btn>
    {convs.length===0&&<p className="text-xs text-mut text-center py-4">Saved conversations appear here — they reopen on any device.</p>}
    {convs.slice().sort((a,b)=>b.updated_at.localeCompare(a.updated_at)).map(c=>{const k=keys.find(x=>x.id===c.ai_key_id);
      return <div key={c.id} className={cls('group flex items-center gap-2 px-3 py-2.5 rounded-xl border cursor-pointer transition-colors',activeId===c.id?'border-violet bg-violet/10':'border-line hover:border-line2 bg-surface2')} onClick={()=>{setActiveId(c.id);setListOpen(false);}}>
      <Icon name="chat" size={13} className="text-mut shrink-0"/><div className="min-w-0 flex-1"><div className="text-xs font-semibold truncate">{c.title}</div><div className="text-[10px] text-mut truncate">{fmtRel(c.updated_at)}{c.document_id?' · 📎 doc':''}{k?' · '+k.label:''}</div></div>
      <button className="opacity-0 group-hover:opacity-100 text-mut hover:text-coral p-1 transition-opacity" aria-label="Delete conversation" onClick={e=>{e.stopPropagation();delConv(c);}}><Icon name="trash" size={12}/></button>
    </div>;})}
  </div>;
  const hdrKey=keys.find(k=>k.id===active?.ai_key_id)||keys.find(k=>k.isDefault)||keys[0];
  return <div className="flex gap-4 h-[calc(100dvh-190px)] lg:h-[calc(100dvh-140px)] min-h-[440px]">
    <aside className="hidden md:block w-60 shrink-0 overflow-y-auto pr-1"><ConvList/></aside>
    <Drawer open={listOpen} onClose={()=>setListOpen(false)} title="Conversations" side="left" width="max-w-[290px]"><ConvList/></Drawer>
    <div className="flex-1 card flex flex-col min-w-0 overflow-hidden">
      {!aiAllowed&&<div className="px-4 py-2 text-xs flex items-center gap-2 border-b border-line" style={{background:'rgba(233,185,73,.12)',color:'var(--amber-t)'}} data-testid="ai-off-banner"><Icon name="info" size={13}/>Your school has turned off the AI helper. The built-in offline helper still answers from its own library.</div>}
      <div className="px-4 py-3 border-b border-line flex items-center gap-2 flex-wrap shrink-0">
        <IBtn icon="panel" label="Conversations" className="md:hidden" onClick={()=>setListOpen(true)}/>
        <div className="min-w-0 flex-1"><div className="font-display font-semibold text-sm truncate">{active?active.title:'AI Study Assistant'}</div>
          <div className="text-[10px] text-mut flex items-center gap-1.5 truncate">{cloud
            ?(keys.length?<><Icon name="cloud" size={10}/>{providerName(hdrKey.provider)} · your own key · chats saved to your account</>:<><Icon name="cloud" size={10}/>Chats saved to your account · offline engine until you add a key</>)
            :<><Icon name="database" size={10}/>Offline engine · 17 topics + your documents</>}</div></div>
        {keys.length>0&&<AiPicker conv={active} keys={keys} settings={settings} onChange={changePick} flash={flashPicker} pickerRef={pickerRef}/>}
        <select className="inp !w-auto !py-1.5 !text-xs" value={level} onChange={e=>{const v=parseInt(e.target.value);setLevel(v);if(active)store.update('chat_conversations',active.id,{level:v});}} aria-label="Explanation level">
          {LEVELS.map((l,i)=><option key={l} value={i}>{l}</option>)}</select>
        <div className="relative">
          <Btn size="sm" variant={activeDoc?'p':'s'} icon="clip" onClick={()=>setAttachOpen(o=>!o)}>{activeDoc?activeDoc.name.slice(0,16):'Attach doc'}</Btn>
          {attachOpen&&<div className="absolute right-0 top-full mt-2 w-64 card p-2 pop-in z-30">
            {activeDoc&&<button className="w-full text-left px-3 py-2 rounded-lg text-xs hover:bg-surface2 text-coral font-semibold" onClick={()=>attachDoc(null)}>Detach document</button>}
            {docs.length===0?<p className="text-xs text-mut px-3 py-2">No documents yet — upload one first.</p>
            :docs.map(d=><button key={d.id} className="w-full text-left px-3 py-2 rounded-lg text-xs hover:bg-surface2 flex items-center gap-2" onClick={()=>attachDoc(d)}>
              <Icon name="file" size={12} className="text-mut"/><span className="truncate flex-1">{d.name}</span><span className="text-[9px] text-mut">{d.page_count}p</span></button>)}
          </div>}
        </div>
      </div>
      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
        {!active&&thread.length===0&&<div className="h-full flex flex-col items-center justify-center text-center py-8">
          <div className="w-16 h-16 rounded-3xl flex items-center justify-center mb-4 floaty" style={{background:'linear-gradient(135deg,'+hexA(PALETTE.violet,.25)+','+hexA(PALETTE.cyan,.18)+')',border:'1px solid '+hexA(PALETTE.violet,.35)}}><Icon name="sparkles" size={28} className="text-violet"/></div>
          <h3 className="font-display font-bold text-lg mb-1">Ask me anything you're studying</h3>
          <p className="text-sm text-mut max-w-sm mb-5">Every message is saved to your workspace and syncs across devices. Attach a document for grounded, page-cited answers.</p>
          <div className="flex flex-wrap gap-2 justify-center max-w-md">{['Explain the chain rule','What is Big-O?','How do linked lists work?','Explain eigenvalues simply'].map(s=><button key={s} onClick={()=>send(s)} className="px-3.5 py-2 rounded-full border border-line2 text-xs font-medium hover:bg-violet/10 hover:border-violet transition-colors focus-ring">{s}</button>)}</div>
        </div>}
        {thread.map(m=><div key={m.id} className={cls('flex',m.role==='user'?'justify-end':'justify-start')}>
          <div className={cls('max-w-[88%] sm:max-w-[78%] rounded-2xl px-4 py-3',m.role==='user'?'text-white rounded-br-md':'bg-surface2 border border-line rounded-bl-md')} style={m.role==='user'?{background:'linear-gradient(120deg,#0D8576,#0F7488)'}:{}}>
            {m.role==='assistant'&&<div className="flex items-center gap-1.5 mb-1.5 flex-wrap">
              {sourceChip(m)}
              {m.citations&&m.citations.length>0&&<Chip color="cyan" className="!text-[9px] !py-0"><Icon name="file" size={9}/>{m.citations.map(c=>'p.'+c.page).join(', ')}</Chip>}</div>}
            {m.role==='assistant'&&m.fallback_from&&m.fallback_from.length>0&&<div className="text-[10px] mb-1.5 flex items-center gap-1" style={{color:'var(--amber-t)'}}><Icon name="shuffle" size={10}/>{fallbackNote(m.fallback_from)}{m.key_label?' → '+m.key_label:''}</div>}
            <div className="text-sm whitespace-pre-wrap leading-relaxed">{m.content}</div>
            {m.role==='assistant'&&<div className="flex items-center gap-1 mt-2.5 flex-wrap">
              <button className="text-[10px] font-semibold text-mut hover:text-violet flex items-center gap-1 px-2 py-1 rounded-lg hover:bg-violet/10 transition-colors" onClick={()=>listen(m)}><Icon name="headphones" size={11}/>Listen</button>
              <button className="text-[10px] font-semibold text-mut hover:text-violet flex items-center gap-1 px-2 py-1 rounded-lg hover:bg-violet/10 transition-colors" onClick={()=>simpler(m)}><Icon name="wand" size={11}/>Explain simpler</button>
              <button className="text-[10px] font-semibold text-mut hover:text-violet flex items-center gap-1 px-2 py-1 rounded-lg hover:bg-violet/10 transition-colors" onClick={()=>{navigator.clipboard?.writeText(m.content);toast('Copied.','success');}}><Icon name="copy" size={11}/>Copy</button>
              {m.source==='local'&&keys.length>0&&!busy&&<button className="text-[10px] font-semibold text-violet flex items-center gap-1 px-2 py-1 rounded-lg hover:bg-violet/10 transition-colors" onClick={()=>askAgain(m)}><Icon name="refresh" size={11}/>Ask the AI again</button>}
            </div>}
            {m.role==='assistant'&&m.follow_ups&&m.follow_ups.length>0&&<div className="flex flex-wrap gap-1.5 mt-2">{m.follow_ups.slice(0,3).map((f,i)=><button key={i} onClick={()=>send(f)} className="text-[10px] px-2.5 py-1 rounded-full border border-line2 text-mut hover:text-violet hover:border-violet transition-colors">{f}</button>)}</div>}
          </div></div>)}
        {busy&&<div className="flex justify-start"><div className="bg-surface2 border border-line rounded-2xl rounded-bl-md px-4 py-3.5 flex gap-1.5">
          <span className="tdot w-2 h-2 rounded-full bg-violet inline-block"/><span className="tdot w-2 h-2 rounded-full bg-cyan inline-block"/><span className="tdot w-2 h-2 rounded-full bg-magenta inline-block"/></div></div>}
        <div ref={endRef}/>
      </div>
      <div className="px-3 py-3 border-t border-line shrink-0">
        {keyMissing&&<div className="flex items-center gap-2 mb-2 px-3 py-2 rounded-xl text-[11px] flex-wrap" style={{color:'var(--amber-t)',background:hexA(PALETTE.amber,0.08),border:'1px solid '+hexA(PALETTE.amber,0.3)}}><Icon name="key" size={12}/>No AI key yet — answers come from the offline engine.<button className="font-semibold underline ml-auto" onClick={()=>nav('/app/settings',{scroll:'keys'})}>Add Gemini or Groq (free), OpenAI or Anthropic</button></div>}
        {activeDoc&&<div className="flex items-center gap-2 mb-2 px-2 text-[11px]" style={{color:'var(--cyan-t)'}}><Icon name="clip" size={11}/>Grounded in {activeDoc.name} · answers cite pages, refuses if unsupported</div>}
        <div className="flex gap-2 items-end">
          <textarea ref={taRef} className="inp flex-1 min-h-[44px] max-h-32 resize-none" rows={1} value={input} placeholder={activeDoc?'Ask about your document…':'Ask about any topic…'}
            onChange={e=>setInput(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();send();}}}/>
          <Btn variant="g" icon="send" onClick={()=>send()} disabled={!input.trim()||busy} aria-label="Send">Send</Btn>
        </div></div>
    </div>
  </div>;
}

export { AI_ERRORS, AiPicker, AssistantPage, fallbackNote, pickChunks };
