import React from 'react';

/* ================= UTILS ================= */
const uuid = ()=> (crypto.randomUUID ? crypto.randomUUID() : 'xxxx-xxxx-4xxx-yxxx'.replace(/[xy]/g,c=>{const r=crypto.getRandomValues(new Uint8Array(1))[0]%16;return (c==='x'?r:(r%4+8)).toString(16);})+'-'+Date.now().toString(16));
const nowISO = ()=> new Date().toISOString();
const cls = (...a)=>a.filter(Boolean).join(' ');
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
const hexA=(hex,a)=>{const n=parseInt(hex.slice(1),16);return `rgba(${n>>16&255},${n>>8&255},${n&255},${a})`;};
const PALETTE = {violet:'#0D8576',cyan:'#F4A62A',magenta:'#E85D75',mint:'#34C77B',amber:'#E9B949',coral:'#EF5350',sky:'#4C9EEB',lime:'#A3D139'};
const COLORS8 = Object.keys(PALETTE);
const SUBJ_ICONS = ['book','code','calc','sigma','layers','brain','database','branch','activity','library'];
const dayKey=(d)=>{const x=new Date(d);return x.getFullYear()+'-'+String(x.getMonth()+1).padStart(2,'0')+'-'+String(x.getDate()).padStart(2,'0');};
const daysAgoISO=(n,h=12)=>{const d=new Date();d.setDate(d.getDate()-n);d.setHours(h,Math.floor(Math.random()*50),0,0);return d.toISOString();};
const fmtDate=(d)=>new Date(d).toLocaleDateString('en-GB',{day:'numeric',month:'short'});
const fmtDateFull=(d)=>new Date(d).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'});
const fmtTime=(d)=>new Date(d).toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'});
function fmtRel(d){const diff=Date.now()-new Date(d).getTime();const m=Math.round(diff/60000);if(Math.abs(m)<1)return 'just now';if(Math.abs(m)<60)return m>0?m+'m ago':'in '+(-m)+'m';const h=Math.round(m/60);if(Math.abs(h)<24)return h>0?h+'h ago':'in '+(-h)+'h';const dd=Math.round(h/24);return dd>0?dd+'d ago':'in '+(-dd)+'d';}
function dueInfo(d){const due=new Date(d.due_at);const now=new Date();const diff=due-now;const days=Math.ceil(diff/86400000);
  if(d.status==='done')return{label:'Done · '+fmtDate(due),tone:'mint'};
  if(diff<0)return{label:Math.abs(Math.floor(diff/86400000))>=1?Math.abs(Math.floor(diff/86400000))+'d overdue':'Overdue · '+fmtTime(due),tone:'coral',overdue:true};
  if(dayKey(due)===dayKey(now))return{label:'Today '+fmtTime(due),tone:'amber',soon:true};
  if(days<=2)return{label:'In '+days+'d · '+fmtDate(due),tone:'amber',soon:true};
  return{label:fmtDate(due)+' · '+fmtTime(due),tone:'sky'};}
const toLocalInput=(iso)=>{const d=new Date(iso);const p=n=>String(n).padStart(2,'0');return d.getFullYear()+'-'+p(d.getMonth()+1)+'-'+p(d.getDate())+'T'+p(d.getHours())+':'+p(d.getMinutes());};
const shuffle=(arr)=>{const a=arr.slice();for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a;};
const norm=(s)=>(s||'').toLowerCase().replace(/[^\w\s+\-*/^().=]/g,' ').replace(/\s+/g,' ').trim();
const STOP=new Set('the a an is are was were of to in on for and or what how why does do i me my we you your it this that with as at be by from can please explain tell about'.split(' '));
const tokens=(s)=>norm(s).split(' ').filter(w=>w.length>2&&!STOP.has(w));
function download(name,content,mime='text/plain'){const blob=content instanceof Blob?content:new Blob([content],{type:mime});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),4000);}
const csvEscape=(v)=>{const s=String(v??'');return /[",\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;};
const buildCSV=(headers,rows)=>[headers.map(csvEscape).join(','),...rows.map(r=>r.map(csvEscape).join(','))].join('\n');
async function hashPw(pw,salt){
  if(crypto.subtle){const enc=new TextEncoder();const key=await crypto.subtle.importKey('raw',enc.encode(pw),'PBKDF2',false,['deriveBits']);const bits=await crypto.subtle.deriveBits({name:'PBKDF2',salt:enc.encode(salt),iterations:120000,hash:'SHA-256'},key,256);return Array.from(new Uint8Array(bits)).map(b=>b.toString(16).padStart(2,'0')).join('');}
  let h=5381;const s=salt+pw;for(let r=0;r<4000;r++)for(let i=0;i<s.length;i++)h=((h<<5)+h+s.charCodeAt(i))|0;return 'fb'+(h>>>0).toString(16);
}
const fmtNum=(n)=>{const r=Math.round(n*1e6)/1e6;return Number.isInteger(r)?String(r):String(r);};

export { COLORS8, PALETTE, STOP, SUBJ_ICONS, buildCSV, clamp, cls, csvEscape, dayKey, daysAgoISO, download, dueInfo, fmtDate, fmtDateFull, fmtNum, fmtRel, fmtTime, hashPw, hexA, norm, nowISO, shuffle, toLocalInput, tokens, uuid };
