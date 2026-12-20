import React, { useEffect, useRef, useState } from 'react';
import { Classroom } from './api.js';
import { ListSkel, LoadError, useAsync } from './ui.jsx';
import { fmtWhen } from './quiz.jsx';
import { cls } from '../lib/utils.js';
import { store } from '../store/store.js';
import { Icon } from '../ui/Icon.jsx';
import { Btn, Chip, Empty, Field, Modal, PageHead, Toggle, useApp } from '../ui/primitives.jsx';

/* ================= PRIVATE MESSAGES =================
   A conversation is always between one teacher and one student, or one teacher and one student's parent.
   There is no student-to-student chat. The school can read conversations (a safety rule) and can switch messaging off. */
const same=(a,b)=>a.class_id===b.class_id&&a.student_id===b.student_id&&a.party_id===b.party_id&&a.teacher_id===b.teacher_id;
const youAre=()=>store.uid;

function Conversation({t,readOnly,onRead}){
  const{toast}=useApp();const[msgs,setMsgs]=useState(null);const[err,setErr]=useState('');const[text,setText]=useState('');const[busy,setBusy]=useState(false);const end=useRef(null);
  const load=async()=>{try{const m=await Classroom.thread(t);setMsgs(m);setErr('');if(!readOnly&&m.some(x=>x.sender_id!==store.uid&&!x.read_at)){await Classroom.markRead(t);onRead&&onRead();}}catch(e){setErr(e.detail||e.message);}};
  useEffect(()=>{setMsgs(null);load();const i=setInterval(load,10000);return()=>clearInterval(i);},[t.class_id,t.student_id,t.party_id,t.teacher_id]);
  useEffect(()=>{try{end.current&&end.current.scrollIntoView({block:'end'});}catch(_){}},[msgs&&msgs.length]);
  const send=async()=>{const b=text.trim();if(!b)return;setBusy(true);try{await Classroom.send(t,b);setText('');await load();}catch(e){toast(e.detail||e.message,'error');}setBusy(false);};
  const nameOf=(id)=>id===t.teacher_id?t.teacher_name:id===t.party_id?t.party_name:'';
  return <div className="flex flex-col h-full min-h-[360px]" data-testid="conversation">
    {err&&<p className="text-xs text-coral mb-2" role="alert">{err}</p>}
    <div className="flex-1 overflow-y-auto space-y-2 pr-1 mb-3 max-h-[52vh]">
      {msgs===null?<ListSkel n={2}/>:!msgs.length?<p className="text-sm text-mut text-center py-6">No messages yet. Say hello.</p>
      :msgs.map(m=>{const mine=m.sender_id===youAre();return <div key={m.id} className={cls('flex',mine?'justify-end':'justify-start')}>
        <div className={cls('max-w-[80%] rounded-2xl px-3 py-2 text-sm whitespace-pre-wrap break-words',mine?'bg-violet text-white':'bg-surface2 border border-line')} data-testid="msg-bubble">
          {(readOnly||!mine)&&<div className={cls('text-[10px] font-semibold mb-0.5',mine?'text-white/80':'text-mut')}>{nameOf(m.sender_id)}</div>}{m.body}
          <div className={cls('text-[9px] mt-0.5',mine?'text-white/70':'text-mut')}>{fmtWhen(m.created_at)}</div></div></div>;})}
      <div ref={end}/></div>
    {readOnly?<p className="text-[11px] text-mut">You are reading this as the school’s admin. You cannot reply here.</p>
    :<div className="flex gap-2"><textarea className="inp flex-1 min-h-[44px] max-h-32" maxLength={1000} rows={2} value={text} onChange={e=>setText(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)){e.preventDefault();send();}}} placeholder="Write a message…" aria-label="Message"  data-testid="msg-input"/>
      <Btn variant="p" icon="send" loading={busy} onClick={send} data-testid="msg-send" disabled={!text.trim()}>Send</Btn></div>}
  </div>;
}

function NewMessage({open,onClose,onPick}){
  const{data,loading,error}=useAsync(()=>open?Classroom.contacts():Promise.resolve([]),[open]);const[sel,setSel]=useState('');const[q,setQ]=useState('');
  const list=(data||[]).filter(c=>!q.trim()||(c.label+' '+c.class_name).toLowerCase().includes(q.trim().toLowerCase()));
  return <Modal open={open} onClose={onClose} title="New message" width="max-w-md" footer={<><Btn variant="ghost" onClick={onClose}>Cancel</Btn><Btn variant="p" icon="chat" disabled={!sel} onClick={()=>{const c=list[parseInt(sel,10)];if(c)onPick(c);}}>Start</Btn></>}>
    {loading?<ListSkel n={2}/>:error?<p className="text-sm text-coral">{error}</p>:!(data||[]).length?<p className="text-sm text-mut" data-testid="no-contacts">There is nobody you can message yet. Messages are between teachers and the students or parents of their classes, and your school may have switched messaging off.</p>
    :<div className="space-y-3"><input className="inp" value={q} onChange={e=>{setQ(e.target.value);setSel('');}} placeholder="Search…" aria-label="Search people"/>
      <div className="space-y-1.5 max-h-72 overflow-y-auto" role="listbox" aria-label="People you can message" data-testid="contact-list">{list.map((c,i)=><button key={i} type="button" role="option" aria-selected={sel===String(i)} onClick={()=>setSel(String(i))} className={cls('w-full text-left rounded-xl border px-3 py-2 focus-ring',sel===String(i)?'border-violet bg-violet/10':'border-line hover:border-line2')}>
        <div className="text-sm font-semibold">{c.label}</div><div className="text-[11px] text-mut">{c.class_name}</div></button>)}</div></div>}
  </Modal>;
}

function MessagesPage(){
  const{role}=useApp();
  const th=useAsync(()=>Classroom.threads(),[]);const[open,setOpen]=useState(null);const[newOpen,setNewOpen]=useState(false);
  useEffect(()=>{const i=setInterval(()=>th.reload(true),15000);return()=>clearInterval(i);},[th.reload]);
  const label=(t)=>role==='teacher'?(t.party_id===t.student_id?t.student_name:'Parent of '+t.student_name+' ('+t.party_name+')'):role==='parent'?t.teacher_name+' · about '+t.student_name:t.teacher_name;
  const threads=th.data||[];
  const startNew=(c)=>{setNewOpen(false);const t={class_id:c.class_id,class_name:c.class_name,student_id:c.student_id,student_name:c.student_name||'',party_id:c.party_id,party_name:'',teacher_id:c.teacher_id,teacher_name:c.teacher_name||'',unread:0};
    const ex=threads.find(x=>same(x,t));setOpen(ex||t);};
  return <div data-testid="messages-page">
    <PageHead title="Messages" sub="Private messages between teachers and students or parents. Your school can read them for safety." actions={<Btn variant="p" icon="plus" onClick={()=>setNewOpen(true)} data-testid="new-message">New message</Btn>}/>
    {th.loading&&!th.data?<ListSkel/>:th.error?<LoadError error={th.error} onRetry={th.reload}/>
    :<div className="grid md:grid-cols-[300px_1fr] gap-4">
      <div className={cls('space-y-2',open&&'hidden md:block')} data-testid="msg-threads">
        {!threads.length&&<div className="card"><Empty small icon="chat" title="No conversations" body="Press New message to write to someone."/></div>}
        {threads.map((t,i)=><button key={i} onClick={()=>setOpen(t)} className={cls('w-full text-left card card-h p-3 focus-ring',open&&same(open,t)&&'ring-1 ring-violet')} data-testid="thread-row">
          <div className="flex items-center gap-2"><span className="text-sm font-semibold truncate flex-1">{label(t)}</span>{t.unread>0&&<Chip color="coral" className="shrink-0">{t.unread} new</Chip>}</div>
          <div className="text-[11px] text-mut truncate">{t.class_name} · {t.last_body}</div></button>)}</div>
      <div className={cls('card p-4',!open&&'hidden md:block')}>
        {open?<><div className="flex items-center gap-2 mb-3"><button className="md:hidden text-xs text-violet" onClick={()=>setOpen(null)}>Back</button><div className="font-display font-semibold truncate">{label(open)}</div><span className="text-[11px] text-mut ml-auto">{open.class_name}</span></div>
          <Conversation t={open} onRead={()=>th.reload(true)}/></>
        :<Empty small icon="chat" title="Pick a conversation" body="Choose one on the left, or start a new message."/>}</div>
    </div>}
    <NewMessage open={newOpen} onClose={()=>setNewOpen(false)} onPick={startNew}/>
  </div>;
}

/* ---------- the school's page: switch, and read-only review ---------- */
function SchoolMessagesPage(){
  const{orgs,reloadOrgs,toast}=useApp();const org=(orgs||[]).find(o=>o.my_role==='admin');
  const th=useAsync(()=>org?Classroom.threads(org.id):Promise.resolve([]),[org&&org.id]);const[open,setOpen]=useState(null);const[busy,setBusy]=useState(false);
  if(!org)return <div className="card"><Empty icon="shield" title="Set up your school first" body="Messages belong to a school."/></div>;
  const flip=async(v)=>{setBusy(true);try{await Classroom.setMessaging(org.id,v);await reloadOrgs();toast(v?'Messaging is on.':'Messaging is off for everyone.','success');}catch(e){toast(e.detail||e.message,'error');}setBusy(false);};
  const threads=th.data||[];
  return <div data-testid="school-messages">
    <PageHead title="Messages" sub="Conversations between your teachers and students or parents. Read-only: this is for safety."/>
    <div className="card p-4 mb-4 flex items-center gap-3"><div className="flex-1"><div className="text-sm font-semibold">Private messages</div><div className="text-[11px] text-mut">{org.messaging_on===false?'Off: nobody can send messages.':'On: students and parents can write to the teachers of their classes. There is no student-to-student chat.'}</div></div>
      <Toggle checked={org.messaging_on!==false} onChange={flip} label="Private messages"/></div>
    {th.loading&&!th.data?<ListSkel/>:th.error?<LoadError error={th.error} onRetry={th.reload}/>
    :!threads.length?<div className="card"><Empty icon="chat" title="No conversations yet" body="They appear here when teachers and students or parents start writing."/></div>
    :<div className="grid md:grid-cols-[320px_1fr] gap-4"><div className="space-y-2" data-testid="school-threads">{threads.map((t,i)=><button key={i} onClick={()=>setOpen(t)} className={cls('w-full text-left card card-h p-3 focus-ring',open&&same(open,t)&&'ring-1 ring-violet')}>
        <div className="text-sm font-semibold truncate">{t.teacher_name} ↔ {t.party_id===t.student_id?t.student_name:t.party_name+' (parent of '+t.student_name+')'}</div><div className="text-[11px] text-mut truncate">{t.class_name} · {t.count} message{t.count===1?'':'s'}</div></button>)}</div>
      <div className="card p-4">{open?<Conversation t={open} readOnly/>:<Empty small icon="chat" title="Pick a conversation" body="Choose one to read it."/>}</div></div>}
  </div>;
}

export { MessagesPage, SchoolMessagesPage };
