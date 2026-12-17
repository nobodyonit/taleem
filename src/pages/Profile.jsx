import React, { useEffect, useRef, useState } from 'react';
import { Avatar } from '../app/Shell.jsx';
import { PALETTE, clamp, cls, fmtDateFull } from '../lib/utils.js';
import { useStreak } from './Dashboard.jsx';
import { store } from '../store/store.js';
import { Icon } from '../ui/Icon.jsx';
import { Btn, Chip, Field, PageHead, Skel, useApp, useRows } from '../ui/primitives.jsx';

/* ================= PROFILE PAGE ================= */
function ProfilePage(){
  const{profile,toast,session}=useApp();
  const attempts=useRows('quiz_attempts'),activity=useRows('study_activity');
  const streak=useStreak(activity);
  const[form,setForm]=useState(null);const[saving,setSaving]=useState(false);const fileRef=useRef(null);
  useEffect(()=>{if(profile&&!form)setForm({name:profile.name,university:profile.university||'',degree:profile.degree||'',semester:profile.semester||1,learning_style:profile.learning_style||'Visual'});},[profile]);
  if(!profile||!form)return <div className="space-y-4"><Skel className="h-32"/><Skel className="h-64"/></div>;
  const save=async()=>{if(!form.name.trim()){toast('Name cannot be empty.','error');return;}
    setSaving(true);store.update('profiles',profile.id,{...form,name:form.name.trim()});
    setTimeout(()=>{setSaving(false);toast('Profile saved.','success');},250);};
  const uploadAvatar=(files)=>{const f=files[0];if(!f)return;
    if(!f.type.startsWith('image/')){toast('Choose an image file.','error');return;}
    const img=new Image();const url=URL.createObjectURL(f);
    img.onload=async()=>{const cv=document.createElement('canvas');cv.width=256;cv.height=256;const ctx=cv.getContext('2d');
      const s=Math.min(img.width,img.height);ctx.drawImage(img,(img.width-s)/2,(img.height-s)/2,s,s,0,0,256,256);
      const dataUrl=cv.toDataURL('image/jpeg',0.85);URL.revokeObjectURL(url);
      if(store.engine==='cloud'&&store.sb){try{const blob=await new Promise(r=>cv.toBlob(r,'image/jpeg',0.85));
        const path=store.uid+'/avatar.jpg';await store.sb.storage.from('avatars').upload(path,blob,{upsert:true});
        const{data}=store.sb.storage.from('avatars').getPublicUrl(path);store.update('profiles',profile.id,{avatar_url:data.publicUrl});toast('Avatar uploaded to Supabase Storage.','success');return;}catch(_){toast('Storage upload failed — saved on device instead.','warn');}}
      store.update('profiles',profile.id,{avatar_url:dataUrl});toast('Avatar updated.','success');};
    img.src=url;};
  const totalMin=activity.reduce((a,x)=>a+(x.minutes||0),0);
  return <div className="max-w-3xl">
    <PageHead title="Profile" sub="Synced to your account on every device"/>
    <div className="card p-6 mb-4">
      <div className="flex items-center gap-5 flex-wrap">
        <div className="relative">
          <Avatar profile={profile} size={88}/>
          <button onClick={()=>fileRef.current?.click()} aria-label="Upload avatar" className="absolute -bottom-1 -right-1 w-8 h-8 rounded-full bg-violet text-white flex items-center justify-center shadow-glow hover:scale-110 transition-transform"><Icon name="upload" size={14}/></button>
          <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={e=>uploadAvatar(e.target.files)}/>
        </div>
        <div className="flex-1 min-w-[200px]">
          <h2 className="font-display font-bold text-xl">{profile.name}</h2>
          <p className="text-sm text-mut">{profile.degree}{profile.semester?' · Semester '+profile.semester:''}</p>
          <p className="text-xs text-mut mt-0.5">{profile.university}</p>
          {profile.demo&&<Chip color="amber" className="mt-2"><Icon name="sparkles" size={10}/>Demo identity</Chip>}
        </div>
        <div className="grid grid-cols-3 gap-4 text-center">
          {[{v:streak,l:'streak',icon:'flame',c:'amber'},{v:attempts.length,l:'quizzes',icon:'cap',c:'violet'},{v:Math.round(totalMin/60)+'h',l:'studied',icon:'timer',c:'cyan'}].map((s,i)=>
            <div key={i}><Icon name={s.icon} size={16} className="mx-auto mb-1" style={{color:PALETTE[s.c]}}/><div className="font-display font-bold text-lg">{s.v}</div><div className="text-[9px] text-mut uppercase tracking-wide">{s.l}</div></div>)}
        </div>
      </div>
    </div>
    <div className="card p-6 space-y-4">
      <div className="grid sm:grid-cols-2 gap-4">
        <Field label="Full name"><input className="inp" value={form.name} onChange={e=>setForm(f=>({...f,name:e.target.value}))}/></Field>
        <Field label="University"><input className="inp" value={form.university} onChange={e=>setForm(f=>({...f,university:e.target.value}))}/></Field>
        <Field label="Degree"><select className="inp" value={form.degree} onChange={e=>setForm(f=>({...f,degree:e.target.value}))}>
          {['BS Computer Science','BS Software Engineering','BS Mathematics','BS Physics','BS Electrical Engineering','BBA','Other'].map(d=><option key={d}>{d}</option>)}</select></Field>
        <Field label="Semester"><div className="flex items-center gap-2">
          <Btn variant="s" icon="minus" onClick={()=>setForm(f=>({...f,semester:clamp(f.semester-1,1,12)}))} aria-label="Decrease semester"/>
          <span className="font-display font-bold text-lg w-8 text-center">{form.semester}</span>
          <Btn variant="s" icon="plus" onClick={()=>setForm(f=>({...f,semester:clamp(f.semester+1,1,12)}))} aria-label="Increase semester"/></div></Field>
      </div>
      <Field label="Learning style"><div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {[{v:'Visual',icon:'eye'},{v:'Auditory',icon:'headphones'},{v:'Reading',icon:'bookOpen'},{v:'Kinesthetic',icon:'move'}].map(s=>
          <button key={s.v} onClick={()=>setForm(f=>({...f,learning_style:s.v}))} className={cls('flex flex-col items-center gap-1.5 py-3 rounded-xl border text-xs font-semibold transition-all focus-ring',form.learning_style===s.v?'border-violet bg-violet/12 text-violet':'border-line text-mut hover:border-line2')}>
            <Icon name={s.icon} size={17}/>{s.v}</button>)}</div></Field>
      <div className="flex items-center justify-between pt-2">
        <span className="text-xs text-mut">Member since {fmtDateFull(profile.created_at)} · {session?.email}</span>
        <Btn variant="p" icon="check" loading={saving} onClick={save}>Save profile</Btn></div>
    </div>
  </div>;
}

export { ProfilePage };
