import { createClient } from '@supabase/supabase-js';
import React from 'react';
import { Bus } from '../lib/bus.js';
import { DB } from '../lib/db.js';
import { hashPw, nowISO, uuid } from '../lib/utils.js';

/* ================= STORE (local vault engine + hosted Supabase cloud engine + the user's AI keys) ================= */
const TABLES=['profiles','user_settings','subjects','deadlines','documents','document_chunks','quizzes','quiz_questions','quiz_attempts','quiz_answers','learning_progress','mind_maps','chat_conversations','chat_messages','study_activity','mistakes','saved_views'];
const DEFAULT_SETTINGS={theme:'light',sound:true,volume:0.7,level:1,tts_rate:1,tts_pitch:1,reduced_motion:false,demo_banner_hidden:false,ai_key_id:null,ai_model:null,ai_fallback:true};
const REC='user_records';
const store=(()=>{
  let cache={},uid=null,engine='local',sb=null,cloudSession=null,ready=false,hosted=null,client=null,recovery=false,keysState=null,providers=null,lastPull=0,role='student',roleKnown=false;
  const modelCache=new Map();
  const subs=new Map();let outbox=[];let online=navigator.onLine;let lastSync=null;
  const emit=(t)=>{(subs.get(t)||[]).forEach(fn=>fn());(subs.get('*')||[]).forEach(fn=>fn());};
  const rowKey=(t,id)=>t+':'+id;
  const strip=(r)=>{const{_k,_t,_e,...rest}=r;return rest;};
  const wrap=(t,r)=>({...r,_k:rowKey(t,r.id),_t:t,_e:engine});
  const toRec=(t,r)=>({user_id:uid,tbl:t,id:String(r.id),data:{...r,user_id:uid},created_at:r.created_at||nowISO(),updated_at:r.updated_at||nowISO()});
  const fromRec=(x)=>({...(x.data||{}),id:(x.data&&x.data.id!=null)?x.data.id:x.id,user_id:x.user_id});
  async function persistPut(t,rows){ await DB.putRows(rows.map(r=>({...wrap(t,r),_e:engine==='cloud'?'cloud':'local'}))); }
  async function hydrate(u,e){uid=u;engine=e;cache={};
    const all=await Promise.all(TABLES.map(t=>DB.byTable(t)));
    TABLES.forEach((t,i)=>{cache[t]=all[i].filter(r=>r.user_id===u&&r._e===(e==='cloud'?'cloud':'local')).map(strip);});
    outbox=(await DB.kvGet('outbox-'+u))||[];
    emit('*');
  }
  /* ---- hosted config (/api/config on Vercel). Cached so a signed-in user can reopen the app offline. ---- */
  async function loadHostedConfig(){
    if(location.protocol==='file:')return null;
    try{const ctrl=new AbortController();const tm=setTimeout(()=>ctrl.abort(),6000);
      const r=await fetch('/api/config',{signal:ctrl.signal,cache:'no-store'});clearTimeout(tm);
      if(r.ok){const c=await r.json();if(c&&c.supabaseUrl&&c.supabaseAnonKey){try{localStorage.setItem('ll-config',JSON.stringify(c));}catch(_){}return c;}}
      if(r.status===503||r.status===404){try{localStorage.removeItem('ll-config');}catch(_){}return null;}
    }catch(_){}
    try{const c=JSON.parse(localStorage.getItem('ll-config')||'null');return c&&c.supabaseUrl?c:null;}catch(_){return null;}
  }
  async function makeClient(cfg){
    const c=createClient(cfg.supabaseUrl,cfg.supabaseAnonKey,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true,flowType:'pkce',storageKey:'tn-auth'}});
    c.auth.onAuthStateChange((ev,s)=>{
      if(s)cloudSession=s;
      if(ev==='PASSWORD_RECOVERY'){recovery=true;emit('*');}
      if(ev==='SIGNED_OUT'&&engine==='cloud'){cloudSession=null;}
    });
    return c;
  }
  async function queue(op){outbox.push(op);await DB.kvSet('outbox-'+uid,outbox);emit('*');}
  async function cloudCall(op){
    if(!sb)throw new Error('Cloud not connected');
    if(!online){await queue(op);return;}
    try{
      if(op.op==='delete'){
        for(let i=0;i<op.ids.length;i+=200){const{error}=await sb.from(REC).delete().eq('user_id',uid).eq('tbl',op.t).in('id',op.ids.slice(i,i+200).map(String));if(error)throw error;}
      }else{
        for(let i=0;i<op.rows.length;i+=200){const{error}=await sb.from(REC).upsert(op.rows.slice(i,i+200).map(r=>toRec(op.t,r)),{onConflict:'user_id,tbl,id'});if(error)throw error;}
      }
      lastSync=nowISO();
    }catch(e){ if(!navigator.onLine||/fetch|network|Failed|timeout|Load failed/i.test(e.message||'')){await queue(op);} else {console.warn('[sync]',op.t,e.message);throw e;} }
  }
  async function flush(){ if(engine!=='cloud'||!online||!sb)return;
    const q=outbox.slice();outbox=[];await DB.kvSet('outbox-'+uid,outbox);
    for(const op of q){try{await cloudCall(op);}catch(_){}}
    emit('*');
  }
  async function cloudRefresh(){ if(!sb||!uid)return;
    const me=uid;const all=[];
    for(let from=0;;from+=1000){
      const{data,error}=await sb.from(REC).select('user_id,tbl,id,data,created_at,updated_at').eq('user_id',me).order('tbl').order('id').range(from,from+999);
      if(error)throw error;all.push(...(data||[]));if(!data||data.length<1000)break;}
    if(uid!==me)return;
    const next={};TABLES.forEach(t=>next[t]=[]);
    all.forEach(x=>{if(next[x.tbl])next[x.tbl].push(fromRec(x));});
    // keep rows that were written offline and haven't reached the server yet
    const pending=new Set(outbox.filter(o=>o.op!=='delete').flatMap(o=>o.rows.map(r=>o.t+':'+r.id)));
    TABLES.forEach(t=>{(cache[t]||[]).forEach(r=>{if(pending.has(t+':'+r.id)&&!next[t].some(x=>String(x.id)===String(r.id)))next[t].push(r);});});
    const stale=(await DB.allRows()).filter(r=>r._e==='cloud'&&r.user_id===me).map(r=>r._k);
    await DB.delKeys(stale);cache=next;
    await DB.putRows(TABLES.flatMap(t=>next[t].map(r=>({...wrap(t,r),_e:'cloud'}))));
    lastSync=nowISO();lastPull=Date.now();emit('*');
  }
  // Inserts/updates arrive live from the user's other devices. Deletes sync on the next pull
  // (on focus), because Supabase cannot filter delete events per user.
  function cloudSubscribe(){ if(!sb)return;
    try{sb.removeAllChannels();}catch(_){}
    const me=uid;
    const onRow=(p)=>{
      const x=p.new;if(!x||x.user_id!==me||uid!==me||!TABLES.includes(x.tbl))return;
      const row=fromRec(x);const t=x.tbl;const cur=(cache[t]||[]).find(r=>String(r.id)===String(row.id));
      if(cur&&cur.updated_at&&row.updated_at&&cur.updated_at>row.updated_at)return;
      cache[t]=cur?cache[t].map(r=>String(r.id)===String(row.id)?row:r):[...(cache[t]||[]),row];
      persistPut(t,[row]);lastSync=nowISO();emit(t);
    };
    sb.channel('ll-'+me)
      .on('postgres_changes',{event:'INSERT',schema:'public',table:REC,filter:'user_id=eq.'+me},onRow)
      .on('postgres_changes',{event:'UPDATE',schema:'public',table:REC,filter:'user_id=eq.'+me},onRow)
      .subscribe();
  }
  async function ensureProfile(user){
    const meta=user.user_metadata||{};
    if(!(cache.profiles||[]).length){
      const p={id:user.id,user_id:user.id,name:meta.name||(user.email||'').split('@')[0],university:meta.university||'',degree:meta.degree||'',semester:parseInt(meta.semester)||1,learning_style:meta.learning_style||'Visual',avatar_url:null,demo:false,created_at:nowISO(),updated_at:nowISO()};
      cache.profiles=[p];await cloudCall({op:'put',t:'profiles',rows:[p]}).catch(()=>{});await persistPut('profiles',[p]);}
    if(!(cache.user_settings||[]).length){
      const s={id:user.id,user_id:user.id,...DEFAULT_SETTINGS,created_at:nowISO(),updated_at:nowISO()};
      cache.user_settings=[s];await cloudCall({op:'put',t:'user_settings',rows:[s]}).catch(()=>{});await persistPut('user_settings',[s]);}
  }
  // Teacher or student? Stored in the database (public.accounts) so it cannot be changed from the browser.
  async function loadRole(user){
    role='student';roleKnown=false;
    try{
      let{data,error}=await client.from('accounts').select('role').eq('id',user.id).maybeSingle();
      if(error)throw error;
      if(!data){const mr=user.user_metadata&&user.user_metadata.role;const want=(mr==='teacher'||mr==='school'||mr==='parent')?mr:'student';
        const r=await client.rpc('ensure_account',{p_role:want});if(r.error)throw r.error;data={role:r.data};}
      role=(data.role==='teacher'||data.role==='school'||data.role==='parent')?data.role:'student';roleKnown=true;
      try{localStorage.setItem('ll-role-'+user.id,role);}catch(_){}
    }catch(e){console.warn('[role] could not load',e.message||e);
      try{const c=localStorage.getItem('ll-role-'+user.id);if(c==='teacher'||c==='student'||c==='school'||c==='parent'){role=c;roleKnown=true;}}catch(_){}}
  }
  async function enterCloud(session){
    sb=client;cloudSession=session;keysState=null;modelCache.clear();if(hosted&&hosted.providers)providers=hosted.providers;
    await hydrate(session.user.id,'cloud');
    let pulled=false;try{await cloudRefresh();pulled=true;}catch(e){console.warn('[sync] pull failed',e.message);}
    await loadRole(session.user);
    if(pulled)await ensureProfile(session.user);
    await DB.kvSet('session',{uid:session.user.id,email:session.user.email,engine:'cloud'});
    cloudSubscribe();flush();emit('*');
    return{uid:session.user.id,email:session.user.email,engine:'cloud'};
  }
  async function api(path,opts={}){
    const{data}=await client.auth.getSession();const token=data.session&&data.session.access_token;
    if(!token)throw Object.assign(new Error('signed-out'),{detail:'Please sign in again.'});
    let r;try{r=await fetch(path,{...opts,headers:{'Content-Type':'application/json',Authorization:'Bearer '+token,...(opts.headers||{})}});}
    catch(_){throw Object.assign(new Error('unreachable'),{detail:'Could not reach the server. Check your connection.'});}
    let j={};try{j=await r.json();}catch(_){}
    if(!r.ok)throw Object.assign(new Error(j.error||('http-'+r.status)),{status:r.status,detail:j.detail});
    return j;
  }
  window.addEventListener('online',()=>{online=true;emit('*');flush();});
  window.addEventListener('offline',()=>{online=false;emit('*');});
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&engine==='cloud'&&sb&&online&&Date.now()-lastPull>20000){flush().then(()=>cloudRefresh()).catch(()=>{});}});
  Bus.on(async(msg)=>{ if(!uid||!ready)return; if(engine==='local'){ const rows=await DB.byTable(msg.t); cache[msg.t]=rows.filter(r=>r.user_id===uid&&r._e==='local').map(strip); emit(msg.t);} });
  return{
    get ready(){return ready;},get uid(){return uid;},get engine(){return engine;},get online(){return online;},
    get outboxCount(){return outbox.length;},get lastSync(){return lastSync;},get sb(){return sb;},get client(){return client;},get role(){return engine==='cloud'?role:'student';},get roleKnown(){return roleKnown;},get cloudSession(){return cloudSession;},
    get hosted(){return !!hosted;},get recovery(){return recovery;},get keys(){return keysState;},get providers(){return providers||(hosted&&hosted.providers)||null;},
    clearRecovery(){recovery=false;},
    sub:(t,fn)=>{if(!subs.has(t))subs.set(t,new Set());subs.get(t).add(fn);return()=>subs.get(t).delete(fn);},
    list:(t)=>(cache[t]||[]).slice(),
    async init(){ await DB.open();
      hosted=await loadHostedConfig();
      if(hosted){
        try{if(!client)client=await makeClient(hosted);
          const{data}=await client.auth.getSession();
          if(/[?&](code|error_description)=/.test(location.search)){const keepReset=/[?&]ll=reset/.test(location.search);history.replaceState(null,'',location.pathname+(keepReset?'#/reset':location.hash));if(keepReset)recovery=true;}
          if(data.session){const s=await enterCloud(data.session);ready=true;emit('*');return s;}
        }catch(e){console.warn('[auth] hosted init failed',e.message);}
      }
      const sess=await DB.kvGet('session');
      if(sess&&sess.engine==='local'){await hydrate(sess.uid,'local');ready=true;emit('*');return sess;}
      if(sess&&sess.engine==='cloud')await DB.kvDel('session');
      ready=true;emit('*');return null;},
    /* ---- hosted accounts (Supabase Auth) ---- */
    async hostedSignUp(f){ if(!client)throw new Error('Accounts are unavailable right now.');
      const email=f.email.toLowerCase().trim();
      const{data,error}=await client.auth.signUp({email,password:f.password,options:{emailRedirectTo:location.origin+location.pathname,data:{role:(f.role==='teacher'||f.role==='school'||f.role==='parent')?f.role:'student',name:f.name.trim(),university:(f.university||'').trim(),degree:f.degree,semester:f.semester,learning_style:f.learning_style}}});
      if(error)throw error;
      if(data.user&&Array.isArray(data.user.identities)&&data.user.identities.length===0)throw new Error('An account with this email already exists. Sign in instead.');
      // Keys are never stored in the browser: they are sent straight to /api/keys once a session exists.
      // If email confirmation is on there is no session yet, so the user adds keys after first sign-in.
      const keys=(f.keys||[]).filter(k=>k&&k.apiKey&&k.apiKey.trim());
      if(!data.session)return{confirmEmail:true,email,hadKeys:keys.length>0};
      const s=await enterCloud(data.session);const keyErrors=[];let saved=0;
      for(const k of keys){try{await api('/api/keys',{method:'POST',body:JSON.stringify({apiKey:k.apiKey.trim(),provider:k.provider||undefined,label:k.label||undefined,baseUrl:k.baseUrl||undefined,defaultModel:k.defaultModel||undefined})});saved++;}
        catch(e){keyErrors.push({provider:k.provider,message:e.detail||e.message});}}
      if(keys.length)await this.loadKeys(true).catch(()=>{});
      return{...s,keyErrors,keysSaved:saved};},
    async hostedSignIn(email,password){ if(!client)throw new Error('Accounts are unavailable right now.');
      const{data,error}=await client.auth.signInWithPassword({email:email.toLowerCase().trim(),password});
      if(error)throw new Error(/confirm/i.test(error.message)?'Confirm your email first — check your inbox for the link.':/invalid/i.test(error.message)?'Wrong email or password.':error.message);
      return enterCloud(data.session);},
    async hostedReset(email){ if(!client)throw new Error('Accounts are unavailable right now.');
      const{error}=await client.auth.resetPasswordForEmail(email.toLowerCase().trim(),{redirectTo:location.origin+location.pathname+'?ll=reset'});if(error)throw error;},
    async hostedChangePassword(current,next){ if(!client)throw new Error('Accounts are unavailable right now.');
      const{data:u}=await client.auth.getUser();const email=u&&u.user&&u.user.email;if(!email)throw new Error('Sign in again to change your password.');
      const chk=await client.auth.signInWithPassword({email,password:current});
      if(chk.error){const er=new Error(/invalid|credentials/i.test(chk.error.message)?'That is not your current password.':chk.error.message);er.field='current';throw er;}
      const{error}=await client.auth.updateUser({password:next});if(error)throw new Error(/same|different/i.test(error.message)?'Choose a password you have not used for this account.':error.message);},
    async hostedUpdatePassword(password){ if(!client)throw new Error('Accounts are unavailable right now.');
      const{error}=await client.auth.updateUser({password});if(error)throw error;recovery=false;},
    async accessToken(){ if(!client)return null;const{data}=await client.auth.getSession();return data.session?data.session.access_token:null;},
    /* ---- the user's own AI keys: Gemini, OpenAI, Anthropic (encrypted by /api/keys, never readable from the browser) ---- */
    async loadKeys(force){ if(engine!=='cloud'||!client)return[]; if(keysState&&!force)return keysState;
      const j=await api('/api/keys');keysState=j.keys||[];if(j.providers)providers=j.providers;emit('*');return keysState;},
    async addKey({apiKey,provider,label,makeDefault,baseUrl,defaultModel}){
      const j=await api('/api/keys',{method:'POST',body:JSON.stringify({apiKey:String(apiKey||'').trim(),provider:provider||undefined,label:label||undefined,makeDefault:!!makeDefault,baseUrl:baseUrl||undefined,defaultModel:defaultModel||undefined})});
      if(j.models)modelCache.set(j.key.id,{at:Date.now(),models:j.models,defaultModel:j.key.defaultModel});
      await this.loadKeys(true);return j.key;},
    async updateKey(id,patch){ const j=await api('/api/keys',{method:'PATCH',body:JSON.stringify({id,...patch})});keysState=j.keys||keysState;emit('*');return j.key;},
    async removeKey(id){ const j=await api('/api/keys?id='+encodeURIComponent(id),{method:'DELETE'});keysState=j.keys||[];modelCache.delete(id);emit('*');return keysState;},
    async listModels(keyId,refresh){ const hit=modelCache.get(keyId);if(hit&&!refresh&&Date.now()-hit.at<10*60000)return hit;
      const j=await api('/api/models?keyId='+encodeURIComponent(keyId)+(refresh?'&refresh=1':''));const v={at:Date.now(),models:j.models||[],defaultModel:j.defaultModel};modelCache.set(keyId,v);return v;},
    api,
    /* ---- local (on-device) accounts: used for the demo and when no server is configured ---- */
    async registerLocal(data){ const email=data.email.toLowerCase().trim();
      const existing=await DB.userGet(email); if(existing)throw new Error('An account with this email already exists on this device.');
      const id=uuid(),salt=uuid();const hash=await hashPw(data.password,salt);
      await DB.userPut({email,id,salt,hash,created_at:nowISO()});
      await hydrate(id,'local');
      const profile={id,user_id:id,name:data.name,university:data.university,degree:data.degree,semester:data.semester,learning_style:data.learning_style,avatar_url:null,demo:false,created_at:nowISO(),updated_at:nowISO()};
      const settings={id,user_id:id,...DEFAULT_SETTINGS,created_at:nowISO(),updated_at:nowISO()};
      cache.profiles=[profile];cache.user_settings=[settings];
      await DB.putRows([wrap('profiles',profile),wrap('user_settings',settings)]);
      await DB.kvSet('session',{uid:id,email,engine:'local'});emit('*');return{uid:id,email};},
    async loginLocal(email,password){ email=email.toLowerCase().trim();
      const u=await DB.userGet(email); if(!u)throw new Error('No account found for this email on this device.');
      const hash=await hashPw(password,u.salt); if(hash!==u.hash)throw new Error('Incorrect password. Try again or reset it.');
      await hydrate(u.id,'local');await DB.kvSet('session',{uid:u.id,email,engine:'local'});emit('*');return{uid:u.id,email};},
    async requestReset(email){ email=email.toLowerCase().trim();const u=await DB.userGet(email);
      if(!u)throw new Error('No account found for this email on this device.');
      const code=String(Math.floor(100000+Math.random()*900000));u.reset={code,exp:Date.now()+15*60000};await DB.userPut(u);return code;},
    async resetPassword(email,code,password){ email=email.toLowerCase().trim();const u=await DB.userGet(email);
      if(!u||!u.reset||u.reset.code!==code.trim()||u.reset.exp<Date.now())throw new Error('Invalid or expired reset code.');
      u.salt=uuid();u.hash=await hashPw(password,u.salt);delete u.reset;await DB.userPut(u);},
    async signOut(){ const wasCloud=engine==='cloud',me=uid;
      if(wasCloud&&outbox.length&&online){try{await flush();}catch(_){}}
      try{if(sb){sb.removeAllChannels();await sb.auth.signOut();}}catch(_){}
      if(wasCloud&&me){try{const keys=(await DB.allRows()).filter(r=>r._e==='cloud'&&r.user_id===me).map(r=>r._k);await DB.delKeys(keys);await DB.kvDel('outbox-'+me);}catch(_){}}
      cache={};uid=null;engine='local';role='student';roleKnown=false;sb=null;cloudSession=null;outbox=[];keysState=null;modelCache.clear();await DB.kvDel('session');emit('*');},
    insert(t,data,{silent}={}){ const row={id:data.id||uuid(),user_id:uid,created_at:nowISO(),updated_at:nowISO(),...data};
      cache[t]=[...(cache[t]||[]),row];emit(t);
      (async()=>{try{ if(engine==='cloud'){await cloudCall({op:'put',t,rows:[row]});await persistPut(t,[row]);} else {await DB.putRows([wrap(t,row)]);Bus.post(t);} }
        catch(e){cache[t]=cache[t].filter(r=>r.id!==row.id);emit(t);throw e;}})().catch(()=>{});
      return row;},
    insertMany(t,rows,{raw}={}){ const full=rows.map(r=>raw?r:{id:r.id||uuid(),user_id:uid,created_at:nowISO(),updated_at:nowISO(),...r});
      cache[t]=[...(cache[t]||[]),...full];emit(t);
      (async()=>{ if(engine==='cloud'){await cloudCall({op:'put',t,rows:full});await persistPut(t,full);} else {await DB.putRows(full.map(r=>wrap(t,r)));Bus.post(t);} })().catch(()=>{});
      return full;},
    update(t,id,patch){ const prev=(cache[t]||[]).find(r=>r.id===id);if(!prev)return null;
      const next={...prev,...patch,updated_at:nowISO()};
      cache[t]=cache[t].map(r=>r.id===id?next:r);emit(t);
      (async()=>{try{ if(engine==='cloud'){await cloudCall({op:'put',t,rows:[next]});await persistPut(t,[next]);} else {await DB.putRows([wrap(t,next)]);Bus.post(t);} }
        catch(e){cache[t]=cache[t].map(r=>r.id===id?prev:r);emit(t);throw e;}})().catch(()=>{});
      return next;},
    updateMany(t,patches){ patches.forEach(({id,patch})=>{const prev=(cache[t]||[]).find(r=>r.id===id);if(prev){cache[t]=cache[t].map(r=>r.id===id?{...prev,...patch,updated_at:nowISO()}:r);}});
      emit(t);const rows=cache[t].filter(r=>patches.some(p=>p.id===r.id));
      (async()=>{ if(engine==='cloud'){await cloudCall({op:'put',t,rows});await persistPut(t,rows);} else {await DB.putRows(rows.map(r=>wrap(t,r)));Bus.post(t);} })().catch(()=>{});},
    removeRows(t,ids){ const removed=(cache[t]||[]).filter(r=>ids.includes(r.id));
      cache[t]=(cache[t]||[]).filter(r=>!ids.includes(r.id));emit(t);
      (async()=>{ if(engine==='cloud'){if(ids.length)await cloudCall({op:'delete',t,ids});await DB.delKeys(ids.map(id=>rowKey(t,id)));}
        else {await DB.delKeys(ids.map(id=>rowKey(t,id)));Bus.post(t);} })().catch(()=>{});
      return removed;},
    restore(groups){ // [{t, rows}]
      groups.forEach(({t,rows})=>{cache[t]=[...(cache[t]||[]),...rows];emit(t);});
      (async()=>{ if(engine==='cloud'){for(const{t,rows}of groups)if(rows.length)await cloudCall({op:'put',t,rows});await Promise.all(groups.map(g=>persistPut(g.t,g.rows)));}
        else {await DB.putRows(groups.flatMap(({t,rows})=>rows.map(r=>wrap(t,r))));groups.forEach(g=>Bus.post(g.t));} })().catch(()=>{});},
    async wipeWorkspace(){ const keep=['profiles','user_settings'];
      for(const t of TABLES.filter(t=>!keep.includes(t))){const ids=(cache[t]||[]).map(r=>r.id);
        if(engine==='cloud'&&ids.length){try{await cloudCall({op:'delete',t,ids});}catch(_){}}
        await DB.delKeys(ids.map(id=>rowKey(t,id)));cache[t]=[];emit(t);}
      Bus.post('*');},
    async cloudRefresh(){return cloudRefresh();},
    flush,emit,
  };
})();

export { DEFAULT_SETTINGS, REC, TABLES, store };
