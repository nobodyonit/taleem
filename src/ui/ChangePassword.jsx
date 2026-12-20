import React, { useState } from 'react';
import { cls } from '../lib/utils.js';
import { store } from '../store/store.js';
import { Btn, Field, useApp } from './primitives.jsx';

/* Change password for a signed-in cloud account. The current password is checked first, so a stolen open session cannot lock the owner out. */
export function ChangePasswordForm(){
  const{toast,nav}=useApp();
  const[f,setF]=useState({current:'',next:'',confirm:''});const[err,setErr]=useState({});const[busy,setBusy]=useState(false);
  if(!store.hosted||store.engine!=='cloud')return <p className="text-sm text-mut">Password changes are available when you are signed in to an online account.</p>;
  const set=(k)=>(e)=>setF(x=>({...x,[k]:e.target.value}));
  const submit=async(e)=>{e.preventDefault();const errs={};
    if(!f.current)errs.current='Enter your current password.';
    if(f.next.length<8)errs.next='At least 8 characters.';
    else if(f.next===f.current)errs.next='Choose a password you have not used for this account.';
    if(f.confirm!==f.next)errs.confirm='The two passwords do not match.';
    setErr(errs);if(Object.keys(errs).length)return;
    setBusy(true);
    try{await store.hostedChangePassword(f.current,f.next);setF({current:'',next:'',confirm:''});toast('Password changed.','success');}
    catch(ex){setErr(ex.field==='current'?{current:ex.message}:{next:ex.message});}
    setBusy(false);};
  return <form onSubmit={submit} className="space-y-3 max-w-sm" data-testid="change-password">
    <Field label="Current password" error={err.current}><input className={cls('inp',err.current&&'inp-err')} type="password" autoComplete="current-password" value={f.current} onChange={set('current')} aria-label="Current password"/></Field>
    <Field label="New password" error={err.next}><input className={cls('inp',err.next&&'inp-err')} type="password" autoComplete="new-password" value={f.next} onChange={set('next')} placeholder="8+ characters" aria-label="New password"/></Field>
    <Field label="Confirm new password" error={err.confirm}><input className={cls('inp',err.confirm&&'inp-err')} type="password" autoComplete="new-password" value={f.confirm} onChange={set('confirm')} aria-label="Confirm new password"/></Field>
    <div className="flex items-center gap-3 flex-wrap"><Btn variant="p" icon="key" loading={busy} type="submit">Change password</Btn>
      <button type="button" className="text-xs font-semibold text-violet hover:underline" onClick={()=>nav('/forgot')}>Forgot your current password?</button></div>
  </form>;
}
