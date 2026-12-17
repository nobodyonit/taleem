import { LIB } from '../data/library.js';
import { retrieve } from '../engines/learning.js';
import { clamp, norm, tokens } from '../lib/utils.js';
import { store } from '../store/store.js';

/* ================= AI BRIDGE (the user's own Gemini / OpenAI / Anthropic keys via /api; honest local fallback) ================= */
const PROVIDER_NAMES={gemini:'Gemini',openai:'OpenAI',groq:'Groq',custom:'Custom',anthropic:'Claude'};
const AI={
  async call(path,body){
    if(store.engine!=='cloud'||!store.hosted)throw new Error('no-backend');
    const token=await store.accessToken();if(!token)throw new Error('no-backend');
    const ctrl=new AbortController();const timer=setTimeout(()=>ctrl.abort(),75000);
    try{
      let res;
      try{res=await fetch(path,{method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer '+token},body:JSON.stringify(body),signal:ctrl.signal});}
      catch(e){throw Object.assign(new Error(e.name==='AbortError'?'timeout':'unreachable'),{detail:e.name==='AbortError'?'The AI took too long to answer.':'Could not reach the server.'});}
      let j={};try{j=await res.json();}catch(_){}
      if(!res.ok)throw Object.assign(new Error(j.error||('backend-'+res.status)),{status:res.status,detail:j.detail,attempts:j.attempts||[]});
      return j;
    }finally{clearTimeout(timer);}
  },
  matchTopic(text){
    const n=norm(text);
    let best=null,bestScore=0;
    LIB.forEach(t=>{let s=0;[t.name.toLowerCase(),...t.aliases].forEach(a=>{if(n.includes(a))s+=a.length;});if(s>bestScore){best=t;bestScore=s;}});
    return bestScore>=4?best:null;
  },
  localAnswer({message,level,docChunks,history}){
    const topic=this.matchTopic(message);
    if(docChunks&&docChunks.length){
      const hits=retrieve(message,docChunks);
      const q=tokens(message);
      const strong=hits.filter(h=>h.hits>=Math.min(2,q.length)||h.score>0.35);
      if(!strong.length)return{content:"I searched your document and it doesn't appear to cover that — I won't guess. Try asking about its actual topics, or attach a different document.",source:'local',citations:[],follow:[]};
      const parts=strong.slice(0,3).map(h=>{
        const sents=h.chunk.content.match(/[^.!?]+[.!?]*/g)||[h.chunk.content];
        const relevant=sents.filter(s=>tokens(s).some(t=>q.includes(t)));
        const pick=(relevant.length?relevant:sents).slice(0,2).join(' ').trim();
        return pick+' (p.'+h.chunk.page+')';
      });
      return{content:'From your document, grounded in the most relevant passages:\n\n'+parts.join('\n\n')+'\n\nThese are extracted directly from your file — page numbers cited. Ask a follow-up to dig deeper into any passage.',source:'local',citations:strong.slice(0,3).map(h=>({page:h.chunk.page,excerpt:h.chunk.content.slice(0,140)})),follow:['Summarize the whole document','Which page covers the key definitions?']};
    }
    if(topic){
      const lv=clamp(level,0,2);
      const simpler=/simpler|easy|beginner|eli5/.test(message.toLowerCase());
      const useLv=simpler?0:lv;
      const exampleOnly=/example|show me|worked/.test(message.toLowerCase())&&!/why|what|how/.test(message.toLowerCase());
      const point=topic.points.find(p=>tokens(p.h).filter(t=>norm(message).includes(t)).length>=2);
      let content;
      if(point)content=point.h+' — '+point.d+'\n\nIn context: '+topic.levels[useLv];
      else if(exampleOnly)content='Worked example — '+topic.example.title+':\n\n'+topic.example.steps.join('\n')+'\n\n'+topic.example.note;
      else content=topic.levels[useLv]+'\n\nKey points:\n'+topic.points.map(p=>'\u2022 '+p.h+' — '+p.d).join('\n')+'\n\nWorked example ('+topic.example.title+'):\n'+topic.example.steps.join('\n')+'\n\nReal-world use: '+topic.world+'\n\nWatch out: '+topic.mistake.wrong+' '+topic.mistake.fix;
      return{content,source:'local',citations:[],follow:topic.points.slice(0,3).map(p=>'Why does '+p.h.toLowerCase()+' matter?'),topicId:topic.id};
    }
    return{content:"I'm the local engine — I run fully offline and I'm honest about my limits. Right now I can:\n\n\u2022 Explain any of the 17 built-in topics (Python, Calculus, Data Structures, Linear Algebra) at three levels\n\u2022 Answer questions grounded in a document you attach, with page citations\n\u2022 Generate quizzes and find mistakes in math steps or code\n\nFor open-ended questions like this one, sign in and add your own AI key — Gemini or Groq (free), OpenAI or Anthropic — in Settings \u2192 AI keys, and the AI will take over. Try one of the suggestions below meanwhile.",source:'local',citations:[],follow:['Explain the chain rule','What is Big-O?','How do linked lists work?','Explain eigenvalues simply']};
  }
};

export { AI, PROVIDER_NAMES };
