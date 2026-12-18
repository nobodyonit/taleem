import React, { useEffect, useState } from 'react';
import { Logo } from '../app/Shell.jsx';
import { createDemoSession } from '../data/demo.js';
import { PALETTE, clamp, cls, hexA } from '../lib/utils.js';
import { store } from '../store/store.js';
import { KeyInputRow, keyRowError } from '../ui/AiKeys.jsx';
import { Icon } from '../ui/Icon.jsx';
import { Btn, Field, useApp } from '../ui/primitives.jsx';
import { KINDS, School } from '../school/api.js';
import { Parent, RELATIONS } from '../parent/api.js';

/* ================= AUTH PAGES ================= */
function AuthFrame({children,title,sub,wide}){
  return <div className="landing h-full overflow-y-auto mesh grain relative">
    <div className="blob w-[420px] h-[420px]" style={{background:hexA(PALETTE.violet,0.3),top:'-10%',left:'-8%'}}/>
    <div className="blob w-[360px] h-[360px]" style={{background:hexA(PALETTE.cyan,0.18),bottom:'-10%',right:'-6%',animationDelay:'-7s'}}/>
    <div className="relative min-h-full flex flex-col items-center justify-center px-4 py-10">
      <button onClick={()=>{location.hash='#/landing';}} className="mb-6 focus-ring rounded-xl"><Logo size={30} light/></button>
      <div className={cls('card w-full p-6 sm:p-8 pop-in',wide?'max-w-2xl':'max-w-md')}>
        <h1 className="font-display font-bold text-2xl mb-1">{title}</h1>
        <p className="text-sm text-mut mb-6">{sub}</p>{children}</div>
    </div></div>;
}
const ROLES=[{v:'student',icon:'cap',t:'Student',d:'Learn and join classes'},{v:'teacher',icon:'library',t:'Teacher',d:'Teach classes and subjects'},{v:'school',icon:'shield',t:'School',d:'Run your school'},{v:'parent',icon:'user',t:'Parent',d:'Follow your child'}];
const roleWord=(r)=>r==='teacher'?'Teacher':r==='school'?'School':r==='parent'?'Parent':'Student';
function RolePicker({value,onChange}){
  return <div role="radiogroup" aria-label="I am a" className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-1">
    {ROLES.map(r=>
      <button type="button" role="radio" aria-checked={value===r.v} key={r.v} onClick={()=>onChange(r.v)} data-testid={'role-'+r.v}
        className={cls('flex flex-col items-start gap-0.5 px-3 py-3 rounded-xl border text-left transition-all focus-ring',value===r.v?'border-violet bg-violet/12':'border-line hover:border-line2')}>
        <span className={cls('flex items-center gap-1.5 text-sm font-semibold',value===r.v?'text-violet':'')}><Icon name={r.icon} size={14}/>{r.t}</span><span className="text-[11px] text-mut leading-tight">{r.d}</span></button>)}
  </div>;
}
/* Optional school code at sign-up: shows which school it belongs to before the account is made. */
function useCodePreview(code){
  const[st,setSt]=useState({state:'empty'});
  useEffect(()=>{const v=String(code||'').trim();if(!v){setSt({state:'empty'});return;}
    if(v.length<8){setSt({state:'short'});return;}
    setSt({state:'checking'});let live=true;const t=setTimeout(async()=>{const r=await School.peek(v);if(live)setSt(r?{state:'ok',...r}:{state:'unknown'});},350);
    return()=>{live=false;clearTimeout(t);};},[code]);
  return st;
}
function CodePreview({st,role}){
  if(st.state==='empty'||st.state==='short')return null;
  if(st.state==='checking')return <p className="text-[11px] text-mut mt-1.5 flex items-center gap-1.5"><Icon name="loader" size={11} className="spin"/>Checking the code…</p>;
  if(st.state==='unknown')return <p className="text-[11px] mt-1.5 flex items-center gap-1.5" style={{color:'var(--coral-t)'}} data-testid="code-preview"><Icon name="warn" size={11}/>No school uses this code (or it is switched off).</p>;
  const match=st.as===role;
  return <p className="text-[11px] mt-1.5 flex items-center gap-1.5" style={{color:match?'var(--mint-t)':'var(--amber-t)'}} data-testid="code-preview"><Icon name={match?'checkCircle':'warn'} size={11}/>
    {match?<>You’ll join <b>{st.name}</b>{st.city?' ('+st.city+')':''} as a {st.as}.</>:<>This is {st.name}’s {st.as} code. Choose “{roleWord(st.as)}” above, or ask for the {role} code.</>}</p>;
}
/* Teacher and School accounts live in the online database. Without it (offline mode) only a student workspace is possible. */
function OnlineNeeded({role,nav}){
  return <div className="rounded-xl border p-5 space-y-3" style={{borderColor:'rgba(233,185,73,.5)',background:'rgba(233,185,73,.08)'}} data-testid="online-needed">
    <div className="flex items-center gap-2 font-semibold"><Icon name="warn" size={16} style={{color:'var(--amber-t)'}}/>{role==='school'?'School':role==='parent'?'Parent':'Teacher'} accounts need the online setup</div>
    <p className="text-sm text-mut">This copy of Taleem Nest is running <b>offline</b> (no Supabase connected), so it can only make a private student workspace on this computer. Schools, teachers and parents need the shared database so everyone sees the same classes.</p>
    <ol className="text-sm text-mut list-decimal pl-5 space-y-1">
      <li>Create the Supabase project and run <code className="font-mono text-[12px]">supabase/schema.sql</code> (README, Step 1).</li>
      <li>Running on your own computer: fill in the 4 values in <code className="font-mono text-[12px]">taleem-nest.env</code> (next to the project folder), close the black window and start <code className="font-mono text-[12px]">start-local.bat</code> again.</li>
      <li>On Vercel: add the same 4 values under Settings → Environment Variables and redeploy.</li></ol>
    <Btn variant="s" size="sm" icon="cap" onClick={()=>nav('/register',{role:'student'})}>Continue as a student instead</Btn>
  </div>;
}
function LoginPage(){
  const{nav,toast,afterAuth}=useApp();
  const[role,setRole]=useState('student');const[form,setForm]=useState({email:'',password:''});const[show,setShow]=useState(false);const[err,setErr]=useState({});const[busy,setBusy]=useState(false);const[demoBusy,setDemoBusy]=useState(false);
  const submit=async(e)=>{e&&e.preventDefault();const errs={};
    if(!/^\S+@\S+\.\S+$/.test(form.email))errs.email='Enter a valid email.';if(!form.password)errs.password='Enter your password.';
    if(Object.keys(errs).length){setErr(errs);return;}
    setBusy(true);setErr({});
    try{const sess=store.hosted?await store.hostedSignIn(form.email,form.password):await store.loginLocal(form.email,form.password);
      if(store.hosted&&store.role!==role){const actual=store.role;await store.signOut();
        throw new Error('This is a '+actual+' account. Choose “'+roleWord(actual)+'” above and sign in again.');}
      afterAuth(sess);toast('Welcome back!','success');
}
    catch(ex){setErr({password:ex.message});}
    setBusy(false);};
  const demo=async()=>{setDemoBusy(true);try{const sess=await createDemoSession();afterAuth(sess);toast('Demo workspace ready — Ayesha\'s 6 weeks of study data.','success');}catch(ex){toast('Demo failed: '+ex.message,'error');}setDemoBusy(false);};
  return <AuthFrame title="Welcome back" sub="Sign in as a student, teacher, school or parent.">
    <form onSubmit={submit} className="space-y-4">
      <RolePicker value={role} onChange={setRole}/>
      {!store.hosted&&role!=='student'?<OnlineNeeded role={role} nav={nav}/>:<>
      <Field label="Email" error={err.email}><input className={cls('inp',err.email&&'inp-err')} type="email" value={form.email} onChange={e=>setForm(f=>({...f,email:e.target.value}))} placeholder="you@gmail.com" autoFocus/></Field>
      <Field label="Password" error={err.password}><div className="relative">
        <input className={cls('inp !pr-10',err.password&&'inp-err')} type={show?'text':'password'} value={form.password} onChange={e=>setForm(f=>({...f,password:e.target.value}))} placeholder="••••••••"/>
        <button type="button" className="absolute right-3 top-1/2 -translate-y-1/2 text-mut hover:text-ink" onClick={()=>setShow(s=>!s)} aria-label="Toggle password visibility"><Icon name={show?'eyeOff':'eye'} size={15}/></button></div></Field>
      <div className="flex justify-end"><button type="button" className="text-xs font-semibold text-violet hover:underline" onClick={()=>nav('/forgot')}>Forgot password?</button></div>
      <Btn variant="p" size="lg" icon="login" className="w-full" loading={busy} type="submit">Sign in</Btn></>}
    </form>
    {role==='student'&&<><div className="flex items-center gap-3 my-5"><div className="flex-1 h-px bg-line"/><span className="text-[10px] text-mut uppercase tracking-wider">or</span><div className="flex-1 h-px bg-line"/></div>
    <Btn variant="g" size="lg" icon="sparkles" className="w-full" loading={demoBusy} onClick={demo}>Explore demo — one click</Btn>
    <p className="text-[11px] text-mut text-center mt-2">Opens a labeled sample workspace in this browser only: 4 subjects, 10 deadlines, 18 attempts, 56 days of activity.</p></>}
    <p className="text-sm text-mut text-center mt-5">New here? <button className="font-semibold text-violet hover:underline" onClick={()=>nav('/register')}>Create an account</button></p>
  </AuthFrame>;
}
const PROGRAMMES=['School (Grades 1–10)','Intermediate (FA / FSc / ICS / I.Com)','O / A Levels','BS / University','Other'];
function RegisterPage(){
  const{nav,toast,afterAuth,intent,clearIntent}=useApp();
  const[form,setForm]=useState(()=>({role:(intent&&['student','teacher','school','parent'].includes(intent.role))?intent.role:'student',name:'',email:'',password:'',confirm:'',university:'',degree:PROGRAMMES[0],semester:1,learning_style:'Visual',skipKeys:false,
    code:'',roll:'',grade:'',schoolName:'',kind:'school',city:'',familyCode:'',relation:'Mother'}));
  useEffect(()=>{if(intent&&intent.role)clearIntent();},[]);
  const[keyRows,setKeyRows]=useState([{provider:'auto',apiKey:''}]);const[keyErrs,setKeyErrs]=useState([]);
  const[err,setErr]=useState({});const[busy,setBusy]=useState(false);const[sent,setSent]=useState(null);
  const set=(k)=>(e)=>setForm(f=>({...f,[k]:e&&e.target?e.target.value:e}));
  const isT=form.role==='teacher',isS=form.role==='school',isP=form.role==='parent',isStu=form.role==='student';
  const preview=useCodePreview(isS||isP?'':form.code);
  useEffect(()=>{if(preview.state==='ok'&&preview.as===form.role&&!form.university.trim())setForm(f=>({...f,university:preview.name}));},[preview.state,preview.name]);
  const strength=form.password.length>=12&&/\d/.test(form.password)&&/[A-Z]/.test(form.password)?3:form.password.length>=8?2:form.password.length>0?1:0;
  const submit=async(e)=>{e.preventDefault();const errs={};
    if(!store.hosted&&!isStu)return;
    if(!form.name.trim())errs.name=isS?'Who will manage the school account?':'Your name, please.';
    if(!/^\S+@\S+\.\S+$/.test(form.email.trim()))errs.email='Enter a valid email (any email works, e.g. Gmail).';
    if(form.password.length<8)errs.password='At least 8 characters.';
    if(form.confirm!==form.password)errs.confirm='Passwords do not match.';
    if(isS&&form.schoolName.trim().length<2)errs.schoolName='Your school’s name, please.';
    if(!isS&&!isP&&!form.university.trim())errs.university=isT?'Where do you teach?':'Where do you study?';
    if(isP&&form.familyCode.trim()&&form.familyCode.trim().length<8)errs.familyCode='The family code has 8 letters and numbers. Leave it empty to add it later.';
    if(!isS&&!isP&&form.code.trim()){
      if(preview.state==='unknown'||preview.state==='short')errs.code='This school code was not found. Check it, or leave it empty.';
      else if(preview.state==='ok'&&preview.as!==form.role)errs.code='This is the '+preview.as+' code. Use the '+form.role+' code.';}
    const rowErrs=keyRows.map(keyRowError);
    if(store.hosted&&!form.skipKeys&&isStu&&rowErrs.some(Boolean))errs.keys='Fix the highlighted key, or remove it.';
    setKeyErrs(form.skipKeys||!isStu?[]:rowErrs);
    if(Object.keys(errs).length){setErr(errs);return;}
    setBusy(true);setErr({});
    try{
      if(store.hosted){
        const keys=form.skipKeys||!isStu?[]:keyRows.filter(r=>r.apiKey.trim()).map(r=>({apiKey:r.apiKey.trim(),provider:r.provider==='auto'?undefined:r.provider,baseUrl:r.provider==='custom'?(r.baseUrl||'').trim():undefined,defaultModel:r.provider==='custom'?(r.model||'').trim():undefined}));
        const res=await store.hostedSignUp({...form,university:isS?form.schoolName:form.university,keys});
        if(res.confirmEmail){setSent(res.email);setBusy(false);return;}
        let msg=isT?'Teacher account ready.':isS?'School account ready.':isP?'Parent account ready.':'Account created — your work now saves to your account.';
        if(isS){try{await School.create({name:form.schoolName,kind:form.kind,city:form.city});msg='Your school is ready. Share the teacher and student codes from the dashboard.';}
          catch(ex){msg='Account ready, but the school was not created: '+(ex.detail||ex.message)+' Finish it on the dashboard.';}}
        else if(isP){if(form.familyCode.trim()){try{const r=await Parent.link(form.familyCode,form.relation);msg='Parent account ready — you now follow '+r.name+'.';}
            catch(ex){msg='Account ready, but the family code did not work: '+(ex.detail||ex.message)+' You can enter it again on the next page.';}}
          else msg='Parent account ready. Add your child with their family code.';}
        else if(form.code.trim()){try{const j=await School.join(form.code,form.roll,form.grade);
            msg=j.status==='pending'?'Account ready. '+j.name+' will approve you soon.':'Account ready — you joined '+j.name+'.';}
          catch(ex){msg='Account ready, but joining the school failed: '+(ex.detail||ex.message)+' Try again in Settings → My school.';}}
        afterAuth(res);toast(msg,'success');
        if(res.keyErrors&&res.keyErrors.length)toast((res.keysSaved?res.keysSaved+' key(s) saved, but ':'Account ready, but ')+res.keyErrors.length+' key(s) were not: '+res.keyErrors.map(k=>k.message).join(' ')+' Add them in Settings → AI keys.','warn',{label:'Open settings',fn:()=>nav('/app/settings',{scroll:'keys'})});}
      else{const sess=await store.registerLocal(form);afterAuth(sess);toast('Account created — your workspace starts fresh.','success');}}
    catch(ex){setErr({email:ex.message||'Could not create the account.'});}
    setBusy(false);};
  if(sent)return <AuthFrame title="Check your inbox" sub={'We sent a confirmation link to '+sent+'.'}>
    <div className="space-y-4 text-sm text-mut">
      <p>Open the link to confirm your email, then sign in.{isS?' After signing in you can finish setting up your school.':''}{form.code?' Then enter your school code under Settings → My school.':''}{isP?' Then enter your child’s family code on your dashboard.':''}</p>
      <Btn variant="p" size="lg" icon="login" className="w-full" onClick={()=>nav('/login')}>Go to sign in</Btn></div>
  </AuthFrame>;
  const pw=<>
    <Field label="Password" error={err.password}><input className={cls('inp',err.password&&'inp-err')} type="password" value={form.password} onChange={set('password')} placeholder="8+ characters" aria-label="Password"/>
      <div className="flex gap-1 mt-1.5">{[1,2,3].map(i=><div key={i} className="h-1 flex-1 rounded-full transition-colors" style={{background:strength>=i?PALETTE[strength===3?'mint':strength===2?'amber':'coral']:'var(--surface2)'}}/>)}</div></Field>
    <Field label="Confirm password" error={err.confirm}><input className={cls('inp',err.confirm&&'inp-err')} type="password" value={form.confirm} onChange={set('confirm')} placeholder="Repeat it" aria-label="Confirm password"/></Field></>;
  return <AuthFrame title={isS?'Create your school':isP?'Create your parent account':'Create your account'} sub={isS?'You’ll get a teacher code and a student code to share. Any email works.':isP?'Follow your child’s attendance and progress. Any email works.':'Any email works — no official school email needed.'} wide>
    <form onSubmit={submit} className="space-y-4">
      <RolePicker value={form.role} onChange={v=>{setForm(f=>({...f,role:v}));setErr({});}}/>
      {!store.hosted&&!isStu?<OnlineNeeded role={form.role} nav={(p,i)=>{setForm(f=>({...f,role:'student'}));}}/>:isS?<>
        <div className="grid sm:grid-cols-2 gap-4">
          <Field label="School name" error={err.schoolName}><input className={cls('inp',err.schoolName&&'inp-err')} value={form.schoolName} onChange={set('schoolName')} placeholder="City Grammar School" aria-label="School name" autoFocus/></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Type"><select className="inp" value={form.kind} onChange={set('kind')} aria-label="School type">{KINDS.map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></Field>
            <Field label="City"><input className="inp" value={form.city} onChange={set('city')} placeholder="Rawalpindi" aria-label="City"/></Field></div>
          <Field label="Your name (account manager)" error={err.name}><input className={cls('inp',err.name&&'inp-err')} value={form.name} onChange={set('name')} placeholder="Principal / office" aria-label="Full name"/></Field>
          <Field label="Email" error={err.email}><input className={cls('inp',err.email&&'inp-err')} type="email" value={form.email} onChange={set('email')} placeholder="office@gmail.com" aria-label="Email"/></Field>
          {pw}
        </div>
        <p className="text-[11px] text-mut flex items-start gap-1.5"><Icon name="info" size={12} className="mt-0.5 shrink-0"/>By default teachers need your approval to join and students get in straight away. You can change this, and turn the AI helper on or off for your students, in School settings.</p>
      </>:isP?<>
        <div className="grid sm:grid-cols-2 gap-4">
          <Field label="Your name" error={err.name}><input className={cls('inp',err.name&&'inp-err')} value={form.name} onChange={set('name')} placeholder="Fatima Khan" aria-label="Full name" autoFocus/></Field>
          <Field label="Email" error={err.email}><input className={cls('inp',err.email&&'inp-err')} type="email" value={form.email} onChange={set('email')} placeholder="you@gmail.com" aria-label="Email"/></Field>
          {pw}
        </div>
        <div className="rounded-xl border border-line bg-surface2 p-4">
          <div className="grid sm:grid-cols-[1fr_auto] gap-3">
            <Field label="Your child’s family code (optional)" error={err.familyCode} hint={!err.familyCode?'Your child finds it in Settings → Family code. You can also add it after signing up.':undefined}>
              <input className={cls('inp font-mono tracking-[0.2em] uppercase',err.familyCode&&'inp-err')} value={form.familyCode} maxLength={10} onChange={e=>{set('familyCode')(e);setErr(x=>({...x,familyCode:undefined}));}} placeholder="e.g. K7P2QXMA" aria-label="Family code" autoComplete="off" spellCheck={false}/></Field>
            <Field label="You are their"><select className="inp" value={form.relation} onChange={set('relation')} aria-label="Relation">{RELATIONS.map(r=><option key={r}>{r}</option>)}</select></Field></div></div>
        <p className="text-[11px] text-mut flex items-start gap-1.5"><Icon name="info" size={12} className="mt-0.5 shrink-0"/>Parents can see attendance and which topics a child has finished. They cannot change anything, and cannot see notes, AI chats or other students.</p>
      </>:<>
        <div className="grid sm:grid-cols-2 gap-4">
          <Field label="Full name" error={err.name}><input className={cls('inp',err.name&&'inp-err')} value={form.name} onChange={set('name')} placeholder={isT?'Sara Ahmed':'Ayesha Khan'} aria-label="Full name" autoFocus/></Field>
          <Field label="Email" error={err.email}><input className={cls('inp',err.email&&'inp-err')} type="email" value={form.email} onChange={set('email')} placeholder="you@gmail.com" aria-label="Email"/></Field>
          {pw}
          <Field label={isT?'Where you teach':'School / college / university'} error={err.university}><input className={cls('inp',err.university&&'inp-err')} value={form.university} onChange={set('university')} placeholder="City Grammar School" aria-label="Institution"/></Field>
          {isStu&&<Field label="What you study"><select className="inp" value={form.degree} onChange={set('degree')} aria-label="Programme">{PROGRAMMES.map(d=><option key={d}>{d}</option>)}</select></Field>}
        </div>
        {store.hosted&&<div className="rounded-xl border border-line bg-surface2 p-4">
          <Field label="School code (optional)" error={err.code} hint={!err.code&&preview.state==='empty'?'Got an 8-letter code from your school? Enter it to join now. You can also do this later in Settings.':undefined}>
            <input className={cls('inp font-mono tracking-[0.2em] uppercase',err.code&&'inp-err')} value={form.code} maxLength={12} onChange={e=>{set('code')(e);setErr(x=>({...x,code:undefined}));}} placeholder="e.g. K7P2QXMA" aria-label="School code" autoComplete="off" spellCheck={false}/></Field>
          <CodePreview st={preview} role={form.role}/>
          {isStu&&preview.state==='ok'&&preview.as==='student'&&<div className="grid grid-cols-2 gap-3 mt-3">
            <Field label="Roll number (optional)"><input className="inp" value={form.roll} maxLength={30} onChange={set('roll')} aria-label="School roll number"/></Field>
            <Field label="Class / grade (optional)"><input className="inp" value={form.grade} maxLength={40} onChange={set('grade')} placeholder="Grade 9" aria-label="Class or grade"/></Field></div>}
        </div>}
        {isStu&&<div className="grid sm:grid-cols-2 gap-4">
          <Field label="Year or semester"><div className="flex items-center gap-3">
            <Btn type="button" variant="s" icon="minus" onClick={()=>setForm(f=>({...f,semester:clamp(f.semester-1,1,12)}))} aria-label="Decrease"/>
            <span className="font-display font-bold text-xl w-8 text-center">{form.semester}</span>
            <Btn type="button" variant="s" icon="plus" onClick={()=>setForm(f=>({...f,semester:clamp(f.semester+1,1,12)}))} aria-label="Increase"/></div></Field>
          <Field label="Learning style"><div className="grid grid-cols-4 gap-1.5">
            {[{v:'Visual',icon:'eye'},{v:'Auditory',icon:'headphones'},{v:'Reading',icon:'bookOpen'},{v:'Kinesthetic',icon:'move'}].map(st=>
              <button type="button" key={st.v} title={st.v} onClick={()=>setForm(f=>({...f,learning_style:st.v}))} className={cls('flex flex-col items-center gap-1 py-2 rounded-xl border text-[9px] font-semibold transition-all focus-ring',form.learning_style===st.v?'border-violet bg-violet/12 text-violet':'border-line text-mut')}>
                <Icon name={st.icon} size={15}/>{st.v.slice(0,6)}</button>)}</div></Field>
        </div>}
        {store.hosted&&isStu&&<div className="rounded-xl border border-line bg-surface2 p-4">
          <div className="flex items-center justify-between gap-2 mb-1"><span className="text-xs font-semibold text-mut">Your AI keys</span>
            {!form.skipKeys&&<button type="button" className="text-[11px] text-mut hover:text-ink" onClick={()=>{setForm(f=>({...f,skipKeys:true}));setErr(e=>({...e,keys:undefined}));}}>I’ll add keys later</button>}</div>
          <p className="text-[11px] text-mut mb-3">Optional — a free Gemini or Groq key works well. You can add or change keys later in Settings. Each key is checked, stored encrypted, and used only for your own chats.</p>
          {form.skipKeys
            ?<div className="flex items-center gap-2 text-xs text-mut py-1"><Icon name="info" size={13}/>You can add keys later in Settings.<button type="button" className="font-semibold text-violet hover:underline ml-auto" onClick={()=>setForm(f=>({...f,skipKeys:false}))}>Add now</button></div>
            :<div className="space-y-3">
              {keyRows.map((r,i)=><KeyInputRow key={i} value={r} error={keyErrs[i]} compact onChange={v=>{setKeyRows(rs=>rs.map((x,j)=>j===i?v:x));setKeyErrs(es=>es.map((x,j)=>j===i?null:x));setErr(e=>({...e,keys:undefined}));}}
                onRemove={keyRows.length>1?()=>{setKeyRows(rs=>rs.filter((_,j)=>j!==i));setKeyErrs(es=>es.filter((_,j)=>j!==i));}:null}/>)}
              {keyRows.length<5&&<button type="button" className="text-xs font-semibold text-violet hover:underline flex items-center gap-1" onClick={()=>setKeyRows(rs=>[...rs,{provider:'auto',apiKey:''}])}><Icon name="plus" size={12}/>Add another key</button>}
              {err.keys&&<p className="text-[11px] flex items-center gap-1" style={{color:'var(--coral-t)'}}><Icon name="warn" size={11}/>{err.keys}</p>}
            </div>}
        </div>}
        {isT&&store.hosted&&<p className="text-[11px] text-mut flex items-center gap-1.5"><Icon name="info" size={12}/>Teachers don’t need an AI key. Students use their own key when they ask the AI about your topics.</p>}
      </>}
      {(store.hosted||isStu)&&<Btn variant="g" size="lg" icon="userPlus" className="w-full" loading={busy} type="submit">{isS?'Create school account':'Create account'}</Btn>}
      <p className="text-sm text-mut text-center">Already registered? <button type="button" className="font-semibold text-violet hover:underline" onClick={()=>nav('/login')}>Sign in</button></p>
    </form>
  </AuthFrame>;
}
function ForgotPage(){
  const{nav,toast}=useApp();
  const[email,setEmail]=useState('');const[err,setErr]=useState('');const[busy,setBusy]=useState(false);const[code,setCode]=useState(null);const[mailed,setMailed]=useState(false);
  const submit=async(e)=>{e.preventDefault();
    if(!/^\S+@\S+\.\S+$/.test(email)){setErr('Enter a valid email.');return;}
    setBusy(true);setErr('');
    if(store.hosted){try{await store.hostedReset(email);setMailed(true);}catch(ex){setErr(ex.message);}setBusy(false);return;}
    try{const c=await store.requestReset(email);setCode(c);}catch(ex){setErr(ex.message);}
    setBusy(false);};
  if(mailed)return <AuthFrame title="Check your inbox" sub={'If an account exists for '+email+', a reset link is on its way.'}>
    <p className="text-sm text-mut mb-4">Open the link in this browser to choose a new password.</p>
    <Btn variant="s" size="lg" icon="login" className="w-full" onClick={()=>nav('/login')}>Back to sign in</Btn></AuthFrame>;
  return <AuthFrame title="Reset your password" sub="We'll get you back into your workspace.">
    {code
      ?<div className="space-y-4">
        <div className="rounded-xl border p-4" style={{borderColor:hexA(PALETTE.mint,0.4),background:hexA(PALETTE.mint,0.07)}}>
          <div className="flex items-center gap-2 text-sm font-semibold mb-1" style={{color:'var(--mint-t)'}}><Icon name="key" size={15}/>Your reset code</div>
          <p className="text-xs text-mut mb-2">Local mode has no email service, so the code is shown here honestly. With Supabase connected, a real reset email is sent instead.</p>
          <div className="flex items-center gap-2"><span className="font-mono font-bold text-2xl tracking-[0.3em]">{code}</span>
            <Btn size="sm" variant="s" icon="copy" onClick={()=>{navigator.clipboard?.writeText(code);toast('Code copied.','success');}}>Copy</Btn></div>
          <p className="text-[10px] text-mut mt-2">Expires in 15 minutes.</p></div>
        <Btn variant="p" size="lg" icon="arrowR" className="w-full" onClick={()=>nav('/reset',{email,code})}>Continue to reset</Btn>
      </div>
      :<form onSubmit={submit} className="space-y-4">
        <Field label="Account email" error={err}><input className={cls('inp',err&&'inp-err')} type="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="you@gmail.com" autoFocus/></Field>
        <Btn variant="p" size="lg" icon="mail" className="w-full" loading={busy} type="submit">Send reset {store.hosted?'email':'code'}</Btn>
        <p className="text-sm text-mut text-center"><button type="button" className="font-semibold text-violet hover:underline" onClick={()=>nav('/login')}>Back to sign in</button></p>
      </form>}
  </AuthFrame>;
}
function HostedResetPage(){
  const{nav,toast,session}=useApp();
  const[form,setForm]=useState({password:'',confirm:''});const[err,setErr]=useState({});const[busy,setBusy]=useState(false);
  if(!session||store.engine!=='cloud')return <AuthFrame title="Link expired" sub="This reset link has expired or was opened in a different browser.">
    <Btn variant="p" size="lg" icon="mail" className="w-full" onClick={()=>nav('/forgot')}>Send a new link</Btn></AuthFrame>;
  const submit=async(e)=>{e.preventDefault();const errs={};
    if(form.password.length<8)errs.password='At least 8 characters.';
    if(form.confirm!==form.password)errs.confirm='Passwords do not match.';
    if(Object.keys(errs).length){setErr(errs);return;}
    setBusy(true);
    try{await store.hostedUpdatePassword(form.password);toast('Password updated.','success');nav('/app/dashboard');}
    catch(ex){setErr({password:ex.message});}
    setBusy(false);};
  return <AuthFrame title="Choose a new password" sub={'For '+session.email}>
    <form onSubmit={submit} className="space-y-4">
      <Field label="New password" error={err.password}><input className={cls('inp',err.password&&'inp-err')} type="password" value={form.password} onChange={e=>setForm(f=>({...f,password:e.target.value}))} autoFocus/></Field>
      <Field label="Confirm new password" error={err.confirm}><input className={cls('inp',err.confirm&&'inp-err')} type="password" value={form.confirm} onChange={e=>setForm(f=>({...f,confirm:e.target.value}))}/></Field>
      <Btn variant="p" size="lg" icon="key" className="w-full" loading={busy} type="submit">Update password</Btn>
    </form></AuthFrame>;
}
function ResetPage(){return store.hosted?<HostedResetPage/>:<LocalResetPage/>;}
function LocalResetPage(){
  const{nav,toast,intent,clearIntent}=useApp();
  const[form,setForm]=useState({email:'',code:'',password:'',confirm:''});const[err,setErr]=useState({});const[busy,setBusy]=useState(false);
  useEffect(()=>{if(intent?.email){setForm(f=>({...f,email:intent.email,code:intent.code||''}));clearIntent();}},[intent]);
  const submit=async(e)=>{e.preventDefault();const errs={};
    if(!/^\S+@\S+\.\S+$/.test(form.email))errs.email='Valid email required.';
    if(!/^\d{6}$/.test(form.code.trim()))errs.code='6-digit code from the previous step.';
    if(form.password.length<8)errs.password='At least 8 characters.';
    if(form.confirm!==form.password)errs.confirm='Passwords do not match.';
    if(Object.keys(errs).length){setErr(errs);return;}
    setBusy(true);
    try{await store.resetPassword(form.email,form.code,form.password);toast('Password updated — sign in with the new one.','success');nav('/login');}
    catch(ex){setErr({code:ex.message});}
    setBusy(false);};
  return <AuthFrame title="Choose a new password" sub="Enter the code you received and your new password.">
    <form onSubmit={submit} className="space-y-4">
      <Field label="Email" error={err.email}><input className={cls('inp',err.email&&'inp-err')} type="email" value={form.email} onChange={e=>setForm(f=>({...f,email:e.target.value}))}/></Field>
      <Field label="Reset code" error={err.code}><input className={cls('inp font-mono tracking-widest',err.code&&'inp-err')} value={form.code} onChange={e=>setForm(f=>({...f,code:e.target.value}))} placeholder="000000" maxLength={6}/></Field>
      <Field label="New password" error={err.password}><input className={cls('inp',err.password&&'inp-err')} type="password" value={form.password} onChange={e=>setForm(f=>({...f,password:e.target.value}))}/></Field>
      <Field label="Confirm new password" error={err.confirm}><input className={cls('inp',err.confirm&&'inp-err')} type="password" value={form.confirm} onChange={e=>setForm(f=>({...f,confirm:e.target.value}))}/></Field>
      <Btn variant="p" size="lg" icon="key" className="w-full" loading={busy} type="submit">Update password</Btn>
    </form>
  </AuthFrame>;
}

export { AuthFrame, ForgotPage, HostedResetPage, LocalResetPage, LoginPage, RegisterPage, ResetPage };
