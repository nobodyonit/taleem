import React, { useState } from 'react';
import { CodeBadge, ListSkel, LoadError, useAsync } from '../classroom/ui.jsx';
import { fmtRel } from '../lib/utils.js';
import { Icon } from '../ui/Icon.jsx';
import { Btn, useApp } from '../ui/primitives.jsx';
import { Parent } from './api.js';

/* ================= STUDENT SIDE: the family code (Settings) ================= */
function FamilyCodeSection(){
  const{toast}=useApp();
  const q=useAsync(()=>Parent.myCode(),[]);const[busy,setBusy]=useState('');
  if(q.loading)return <ListSkel n={1}/>;
  if(q.error)return <LoadError error={q.error} onRetry={q.reload}/>;
  const{code,parents}=q.data;
  const renew=async()=>{if(!window.confirm('Make a new family code? Parents who already follow you keep their access; the old code stops working for new parents.'))return;
    setBusy('new');try{await Parent.newCode();await q.reload(true);toast('New family code ready.','success');}catch(e){toast(e.detail||e.message,'error');}setBusy('');};
  const remove=async(p)=>{if(!window.confirm('Stop '+p.name+' from seeing your attendance and progress?'))return;
    setBusy(p.id);try{await Parent.removeParent(p.id);await q.reload(true);toast(p.name+' can no longer see your progress.','success');}catch(e){toast(e.detail||e.message,'error');}setBusy('');};
  return <div className="space-y-4" data-testid="family-section">
    <div className="flex flex-wrap items-center gap-3">
      <CodeBadge code={code} what="Family code" share="your parent" testid="family-code"/>
      <Btn size="sm" variant="s" icon="refresh" loading={busy==='new'} onClick={renew}>New code</Btn></div>
    <p className="text-xs text-mut">Give this code to your mother, father or guardian. They sign up as a <b>Parent</b>, type the code, and can then see your <b>attendance</b> and which <b>topics you have finished</b>. They cannot see your notes, documents, AI chats or keys, and you can remove them at any time.</p>
    {parents.length===0?<p className="text-xs text-mut">Nobody follows you yet.</p>:
      <div className="space-y-2">{parents.map(p=><div key={p.id} className="flex items-center gap-3 rounded-xl border border-line p-3" data-testid="family-parent">
        <Icon name="user" size={15} className="text-mut"/><div className="flex-1 min-w-0"><div className="text-sm font-semibold truncate">{p.name}</div>
          <div className="text-[11px] text-mut">{p.relation||'Parent'} · since {fmtRel(p.since)}</div></div>
        <Btn size="sm" variant="ghost" icon="x" loading={busy===p.id} onClick={()=>remove(p)}>Remove</Btn></div>)}</div>}
  </div>;
}
export { FamilyCodeSection };
