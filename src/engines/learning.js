import { norm, shuffle, tokens } from '../lib/utils.js';

/* ================= ENGINES: mastery, chunks, retrieval, grading ================= */
function calcMastery(attempts){ // attempts: newest first
  const last=attempts.slice(0,3); if(!last.length)return{score:0,band:'none',n:0};
  const W=[0.5,0.3,0.2].slice(0,last.length); const sum=W.reduce((a,b)=>a+b,0);
  const score=Math.round(last.reduce((a,at,i)=>a+at.score*W[i],0)/sum);
  return {score,band:score>=80?'strong':score>=55?'moderate':'weak',n:attempts.length};
}
const BAND_META={strong:{label:'Strong',color:'mint',icon:'checkCircle'},moderate:{label:'Moderate',color:'amber',icon:'gauge'},weak:{label:'Weak',color:'coral',icon:'warn'},none:{label:'Not studied',color:'sky',icon:'dot'}};
function chunkPages(pages){ // [{page, text}] -> ~900-char chunks preserving page
  const chunks=[];
  for(const p of pages){
    const sentences=(p.text||'').replace(/\s+/g,' ').match(/[^.!?\n]+[.!?]?/g)||[];
    let buf='',ord=0;
    for(const s of sentences){
      if(buf.length+s.length>900&&buf.length>0){chunks.push({page:p.page,ord:ord++,content:buf.trim()});buf='';}
      buf+=s;
      while(buf.length>1100){chunks.push({page:p.page,ord:ord++,content:buf.slice(0,900).trim()});buf=buf.slice(900);}
    }
    if(buf.trim())chunks.push({page:p.page,ord:ord++,content:buf.trim()});
    if(!sentences.length&&(p.text||'').trim())chunks.push({page:p.page,ord:0,content:p.text.trim().slice(0,1100)});
  }
  return chunks;
}
function retrieve(query,chunks,topK=4){
  const q=tokens(query); if(!q.length||!chunks.length)return[];
  const N=chunks.length; const df={};
  const chunkToks=chunks.map(c=>new Set(tokens(c.content)));
  q.forEach(t=>{df[t]=chunkToks.filter(s=>s.has(t)).length;});
  const scored=chunks.map((c,i)=>{
    let score=0,hits=0; const toks=tokens(c.content); const freq={};
    toks.forEach(t=>freq[t]=(freq[t]||0)+1);
    q.forEach(t=>{if(freq[t]){hits++;score+=(freq[t]/Math.sqrt(toks.length||1))*Math.log(1+N/(df[t]||1));}});
    return{chunk:c,score,hits};
  }).filter(s=>s.hits>0).sort((a,b)=>b.score-a.score);
  return scored.slice(0,topK);
}
function gradeShort(q,answer){
  const a=norm(answer); if(!a)return{correct:false,matched:0};
  const groups=q.k||[]; let matched=0;
  groups.forEach(g=>{if(g.some(syn=>a.includes(norm(syn))))matched++;});
  return{correct:groups.length>0&&matched/groups.length>=0.6,matched,total:groups.length};
}
function pickQuizQuestions(topic,count=5,excludeIds=[]){
  let pool=shuffle(topic.qs.map((q,i)=>({...q,qid:topic.id+'-q'+i})));
  if(excludeIds.length){const fresh=pool.filter(q=>!excludeIds.includes(q.qid));const old=pool.filter(q=>excludeIds.includes(q.qid));pool=[...fresh,...old];}
  const picked=pool.slice(0,count);
  return picked.map(q=>{
    if(q.t==='mcq'){const order=shuffle([0,1,2,3]);return{...q,o:order.map(i=>q.o[i]),a:order.indexOf(q.a)};}
    return q;
  });
}
function answerText(q){return q.t==='mcq'?q.o[q.a]:q.t==='tf'?(q.a?'True':'False'):q.a;}

export { BAND_META, answerText, calcMastery, chunkPages, gradeShort, pickQuizQuestions, retrieve };
