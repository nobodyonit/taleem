import React, { useEffect, useRef, useState } from 'react';
import { MySchoolSection } from '../school/ui.jsx';
import { FamilyCodeSection } from '../parent/ui.jsx';
import { ChangePasswordForm } from '../ui/ChangePassword.jsx';
import { runDiagnostics } from '../app/diagnostics.js';
import { LEVELS } from '../data/library.js';
import { Sound } from '../lib/sound.js';
import { cls, download, fmtRel, nowISO } from '../lib/utils.js';
import { TABLES, store } from '../store/store.js';
import { AiKeysManager } from '../ui/AiKeys.jsx';
import { Icon } from '../ui/Icon.jsx';
import { Btn, Chip, Field, Modal, PageHead, Seg, Slider, Toggle, useApp } from '../ui/primitives.jsx';

/* ================= SETTINGS PAGE ================= */
function SettingsSection({icon,title,sub,children,innerRef}){
  return <div ref={innerRef} className="card p-5 sm:p-6 mb-4">
    <div className="flex items-center gap-2.5 mb-1"><span className="w-8 h-8 rounded-xl bg-violet/12 text-violet flex items-center justify-center"><Icon name={icon} size={16}/></span>
      <h3 className="font-display font-semibold">{title}</h3></div>
    {sub&&<p className="text-xs text-mut mb-4 ml-[42px]">{sub}</p>}<div className={sub?'':'mt-4'}>{children}</div></div>;
}
function SettingsPage(){
  const{settings,updateSettings,toast,session,signOut,intent,clearIntent,nav}=useApp();
  const[syncBusy,setSyncBusy]=useState(false);
  const[,forceK]=useState(0);
  useEffect(()=>{const u=store.sub('*',()=>forceK(x=>x+1));return u;},[]);
  const keysRef=useRef(null);
  const[diag,setDiag]=useState(null);const[diagRunning,setDiagRunning]=useState(false);
  const[wipeConfirm,setWipeConfirm]=useState(false);
  const diagRef=useRef(null);
  const runDiag=async()=>{setDiagRunning(true);setDiag([]);const res=await runDiagnostics(r=>setDiag(r));setDiag(res);setDiagRunning(false);
    const failed=res.filter(r=>!r.pass).length;toast(failed?failed+' diagnostic(s) failed — see details.':'All '+res.length+' diagnostics passed.','success');};
  useEffect(()=>{if(intent?.scroll==='keys'||intent?.scroll==='gemini'){setTimeout(()=>keysRef.current?.scrollIntoView({behavior:'smooth'}),150);clearIntent();}
    if(intent?.scroll==='diagnostics'){setTimeout(()=>diagRef.current?.scrollIntoView({behavior:'smooth'}),150);if(intent.run)runDiag();clearIntent();}},[intent]);
  const syncNow=async()=>{setSyncBusy(true);try{await store.flush();await store.cloudRefresh();toast('Synced with your account.','success');}catch(e){toast('Sync failed: '+(e.message||'network error'),'error');}setSyncBusy(false);};
  const exportJSON=()=>{const dump={exported_at:nowISO(),tables:Object.fromEntries(TABLES.map(t=>[t,store.list(t)]))};
    download('taleem-nest-workspace.json',JSON.stringify(dump,null,2),'application/json');toast('Workspace exported as JSON.','success');};
  const Section=SettingsSection;
  return <div className="max-w-3xl">
    <PageHead title="Settings" sub="Preferences save to your account and follow you across devices"/>
    {store.engine==='cloud'&&<Section icon="shield" title="My school" sub="Optional. Join your school with its student code to see its classes and news."><MySchoolSection role="student"/></Section>}
    {store.engine==='cloud'&&<Section icon="user" title="Family code" sub="Optional. Let a parent follow your attendance and progress."><FamilyCodeSection/></Section>}
    <Section icon="sun" title="Appearance" sub="Dark, light, or follow your system — stored in the database, not the browser.">
      <div className="grid grid-cols-3 gap-2 mb-4">
        {[{v:'dark',label:'Dark',icon:'moon',bg:'#0C1413',s:'#121C1A'},{v:'light',label:'Light',icon:'sun',bg:'#F6F4EE',s:'#FFFFFF'},{v:'system',label:'System',icon:'monitor',bg:'linear-gradient(120deg,#0C1413 50%,#F6F4EE 50%)',s:'#0D8576'}].map(t=>
          <button key={t.v} onClick={()=>updateSettings({theme:t.v})} className={cls('rounded-xl border p-3 transition-all focus-ring',settings.theme===t.v?'border-violet ring-2 ring-violet/30':'border-line hover:border-line2')}>
            <div className="h-12 rounded-lg mb-2 border border-line relative overflow-hidden" style={{background:t.bg}}><div className="absolute left-1.5 top-1.5 right-4 h-3 rounded" style={{background:t.s,border:'1px solid rgba(13,133,118,.3)'}}/><div className="absolute left-1.5 bottom-1.5 w-8 h-2 rounded bg-violet"/></div>
            <div className="flex items-center justify-center gap-1.5 text-xs font-semibold"><Icon name={t.icon} size={13}/>{t.label}</div></button>)}
      </div>
      <div className="flex items-center justify-between"><div><div className="text-sm font-semibold">Reduce motion</div><div className="text-xs text-mut">Disable animations and transitions</div></div>
        <Toggle checked={settings.reduced_motion} onChange={v=>updateSettings({reduced_motion:v})} label="Reduce motion"/></div>
    </Section>
    <Section icon="vol" title="Sound" sub="Soft WebAudio chimes on quiz-correct, quiz-complete and deadline-done. On by default.">
      <div className="flex items-center justify-between mb-4"><div className="text-sm font-semibold">Chimes {settings.sound?'on':'muted'}</div>
        <Toggle checked={settings.sound} onChange={v=>updateSettings({sound:v})} label="Sound"/></div>
      <Slider label="Volume" value={settings.volume} min={0} max={1} step={0.05} onChange={v=>updateSettings({volume:v})} fmt={v=>Math.round(v*100)+'%'} className="mb-4"/>
      <Btn size="sm" variant="s" icon="play" onClick={()=>{Sound.play('complete');toast(settings.sound?'That was the quiz-complete chime.':'Unmute to hear chimes.','info');}}>Test chime</Btn>
    </Section>
    <Section icon="cap" title="Learning defaults">
      <div className="space-y-4">
        <Field label="Default explanation level"><Seg options={LEVELS.map((l,i)=>({value:i,label:l}))} value={settings.level} onChange={v=>updateSettings({level:v})}/></Field>
        <Slider label="Voice rate" value={settings.tts_rate} min={0.5} max={2} step={0.1} onChange={v=>updateSettings({tts_rate:v})} fmt={v=>v.toFixed(1)+'×'}/>
        <Slider label="Voice pitch" value={settings.tts_pitch} min={0.5} max={2} step={0.1} onChange={v=>updateSettings({tts_pitch:v})} fmt={v=>v.toFixed(1)}/>
      </div>
    </Section>
    <Section icon="key" title="AI keys · Gemini, Groq, OpenAI, Anthropic" sub="Bring your own keys — save several, pick a default and a model for each. Each chat can use a different key." innerRef={keysRef}>
      {store.engine==='cloud'
        ?<AiKeysManager/>
        :store.hosted
        ?<div className="rounded-xl border border-line bg-surface2 p-4">
          <p className="text-sm text-mut mb-3">You’re in the demo workspace. It lives only in this browser and uses the offline engine. Create a free account to save your chats in the cloud and use your own Gemini, Groq, OpenAI or Anthropic keys.</p>
          <Btn variant="g" icon="userPlus" onClick={async()=>{await signOut();nav('/register');}}>Create a free account</Btn></div>
        :<p className="text-sm text-mut">Accounts, cloud-saved chats and AI keys are available on the deployed site. This copy is running without a server, so everything stays in this browser.</p>}
    </Section>
    {store.engine==='cloud'&&<Section icon="key" title="Change password" sub="Choose a new password for your account."><ChangePasswordForm/></Section>}
    <Section icon="cloud" title="Sync" sub={store.engine==='cloud'?'Your account lives in the cloud: every chat, quiz and deadline is saved and follows you to any device.':'This workspace lives only in this browser (IndexedDB) and syncs across tabs.'}>
      <div className="rounded-xl border border-line bg-surface2 p-4 space-y-1.5 text-xs">
        {store.engine==='cloud'&&session?.email&&<div className="flex justify-between gap-3"><span className="text-mut">Account</span><span className="font-semibold truncate">{session.email}</span></div>}
        <div className="flex justify-between"><span className="text-mut">Engine</span><span className="font-semibold">{store.engine==='cloud'?'Cloud account + live sync':'IndexedDB vault + live tab channel'}</span></div>
        <div className="flex justify-between"><span className="text-mut">Connection</span><span className="font-semibold" style={{color:store.online?'var(--mint-t)':'var(--amber-t)'}}>{store.online?'Online':'Offline'}</span></div>
        <div className="flex justify-between"><span className="text-mut">Queued offline writes</span><span className="font-mono">{store.outboxCount}</span></div>
        {store.lastSync&&<div className="flex justify-between"><span className="text-mut">Last sync</span><span>{fmtRel(store.lastSync)}</span></div>}
      </div>
      {store.engine==='cloud'&&<Btn size="sm" variant="s" icon="refresh" className="mt-3" loading={syncBusy} onClick={syncNow}>Sync now</Btn>}
    </Section>
    <Section icon="shield" title="Diagnostics" sub="27 real assertions: mastery math, retrieval honesty, detectives, CRUD + undo, isolation, exports." innerRef={diagRef}>
      <Btn variant="p" icon="shield" loading={diagRunning} onClick={runDiag}>{diag?'Run again':'Run self-tests'}</Btn>
      {diag&&<div className="mt-4">
        <div className="flex gap-2 mb-3"><Chip color="mint">{diag.filter(d=>d.pass).length} passed</Chip>{diag.some(d=>!d.pass)&&<Chip color="coral">{diag.filter(d=>!d.pass).length} failed</Chip>}<span className="text-xs text-mut ml-auto font-mono">{diag.reduce((a,d)=>a+d.ms,0)}ms</span></div>
        <div className="space-y-1 max-h-72 overflow-y-auto pr-1">{diag.map((d,i)=><div key={i} className="flex items-start gap-2 text-xs px-3 py-2 rounded-lg bg-surface2 border border-line">
          <Icon name={d.pass?'checkCircle':'x'} size={13} className={d.pass?'text-mint':'text-coral'} style={{marginTop:1,flexShrink:0}}/>
          <span className="flex-1"><b>{d.name}</b><span className="block text-mut">{d.detail}</span></span>
          <span className="text-mut font-mono shrink-0">{d.ms}ms</span></div>)}</div>
      </div>}
    </Section>
    <Section icon="database" title="Data">
      <div className="flex gap-2 flex-wrap">
        <Btn variant="s" icon="download" onClick={exportJSON}>Export workspace JSON</Btn>
        <Btn variant="danger" icon="trash" onClick={()=>setWipeConfirm(true)}>Delete workspace data</Btn>
        <Btn variant="ghost" icon="logout" onClick={signOut}>Sign out</Btn></div>
    </Section>
    <Modal open={wipeConfirm} onClose={()=>setWipeConfirm(false)} title="Delete all workspace data?" footer={<><Btn variant="ghost" onClick={()=>setWipeConfirm(false)}>Cancel</Btn>
      <Btn variant="danger" icon="trash" onClick={async()=>{await store.wipeWorkspace();setWipeConfirm(false);toast('Workspace cleared. Profile & settings kept.','info');}}>Delete everything</Btn></>}>
      <p className="text-sm text-mut">This permanently removes subjects, deadlines, documents, quizzes, attempts, progress, chats, mind maps, mistakes and views for this account on this engine. Your profile and settings survive. This cannot be undone.</p></Modal>
  </div>;
}

export { SettingsPage, SettingsSection };
