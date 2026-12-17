import React from 'react';
import { LIB_BY_ID, SUBJECT_DEFS } from './library.js';
import { answerText, calcMastery, chunkPages, pickQuizQuestions } from '../engines/learning.js';
import { genMapNodes, layoutRadial } from '../engines/mindmap.js';
import { Bus } from '../lib/bus.js';
import { DB } from '../lib/db.js';
import { dayKey, daysAgoISO, nowISO, uuid } from '../lib/utils.js';
import { DEFAULT_SETTINGS, TABLES, store } from '../store/store.js';

/* ================= DEMO WORKSPACE ================= */
const DEMO_DOC_PAGES=[
{page:1,text:"Big-O Study Notes — Section 1: What complexity means. Big-O notation classifies how an algorithm's running time or memory grows as the input size n grows. It describes the shape of the growth curve, not exact seconds on a particular machine. Constant factors and lower-order terms are dropped: an algorithm doing 3n + 20 steps is O(n), because for large n the linear term dominates. O(1) means constant time: the cost does not grow with input size at all. Array indexing is O(1) because the address of element i is computed directly as base + i times element size. A common misunderstanding is that O(1) means exactly one operation; it means the count is bounded by a constant, which could be five or five hundred."},
{page:2,text:"Section 2: The growth ladder and how to read loops. From fastest to slowest growing: O(1), O(log n), O(n), O(n log n), O(n squared), O(2 to the n). Binary search is O(log n) because every comparison halves the remaining search space. A single loop over n items is O(n). Two nested loops each running n times multiply to O(n squared). Sequential phases add: two separate O(n) loops one after another are O(2n) which simplifies to O(n). Be careful counting nesting alone: an inner loop with a fixed bound of 10 inside an n-loop is O(10n) = O(n), not quadratic. Always check what the loop bounds depend on. Efficient comparison sorts such as mergesort and heapsort run in O(n log n)."},
{page:3,text:"Section 3: Amortized analysis and practical notes. Dynamic arrays (Python lists, Java ArrayList, C++ vector) append in amortized O(1). When the buffer fills, the array allocates roughly double capacity and copies all elements, an O(n) event. Because doublings become exponentially rare, the total copying across n appends is at most about 2n, so the average per append is constant. Inserting at the front remains O(n) because every element shifts. Big-O is a worst-case upper bound by convention; Theta notation pins growth from both sides. In practice constants and cache locality matter: contiguous arrays scan extremely fast, while linked lists lose time to pointer chasing even when their theoretical costs look similar. Choose structures by the operations you perform most: indexing favors arrays, splicing at known positions favors linked lists."}];
function buildDemoRows(uid){
  const rows={};TABLES.forEach(t=>rows[t]=[]);
  const mk=(t,data)=>{const r={id:uuid(),user_id:uid,created_at:nowISO(),updated_at:nowISO(),...data};rows[t].push(r);return r;};
  rows.profiles=[{id:uid,user_id:uid,name:'Ayesha Khan',university:'NED University of Engineering & Technology',degree:'BS Computer Science',semester:4,learning_style:'Visual',avatar_url:null,demo:true,created_at:daysAgoISO(56),updated_at:nowISO()}];
  rows.user_settings=[{id:uid,user_id:uid,...DEFAULT_SETTINGS,created_at:daysAgoISO(56),updated_at:nowISO()}];
  const subjIds={};
  Object.entries(SUBJECT_DEFS).forEach(([key,def],i)=>{const s=mk('subjects',{name:def.name,color:def.color,icon:def.icon,position:i,lib:key,topics:[]});subjIds[key]=s.id;});
  const DL=[['Problem Set 4 — Integration by parts','calculus',-3,17,'high','todo'],['Lab 7 report — Linked list operations','dsa',-1,23,'medium','todo'],['Quiz: Chain rule drills','calculus',1,9,'high','todo'],['Python assignment — Dictionary project','python',2,20,'medium','doing'],['Reading: Eigenvalues chapter 6','linalg',4,12,'low','todo'],['Group project sync — Study app','python',6,15,'medium','todo'],['Midterm revision — Big-O proofs','dsa',8,18,'high','todo'],['Office hours — Integrals questions','calculus',9,11,'low','todo'],['Flashcards: Matrix multiplication','linalg',12,20,'low','done'],['Weekly review + planner',null,14,19,'medium','todo']];
  DL.forEach(([title,subj,off,h,pri,st],i)=>{const d=new Date();d.setDate(d.getDate()+off);d.setHours(h,0,0,0);
    mk('deadlines',{title,subject_id:subj?subjIds[subj]:null,due_at:d.toISOString(),priority:pri,status:st,position:i,notes:''});});
  const ATT=[['py-loops',40,38],['py-loops',60,24],['py-loops',80,6],['py-variables',80,35],['py-variables',100,12],['py-functions',60,20],['calc-derivatives',40,40],['calc-derivatives',60,26],['calc-derivatives',80,9],['calc-integrals',40,15],['calc-limits',80,30],['calc-limits',100,18],['calc-chain',40,22],['calc-chain',60,5],['ds-bigo',80,33],['ds-bigo',100,3],['ds-arrays',60,28],['ds-linked',40,11],['la-eigen',80,7]];
  ATT.forEach(([tid,score,ago])=>{
    const topic=LIB_BY_ID[tid];const ts=daysAgoISO(ago,10+Math.floor(Math.random()*8));
    const quiz=mk('quizzes',{subject_id:subjIds[topic.subj],topic_id:tid,topic_name:topic.name,level:1,source:'local',created_at:ts});
    const qs=pickQuizQuestions(topic,5);const correct=score/20;
    const qRows=qs.map((q,i)=>mk('quiz_questions',{quiz_id:quiz.id,ord:i,type:q.t,question:q.q,options:q.o||null,answer:answerText(q),explanation:q.x,concept:q.c,created_at:ts}));
    const attempt=mk('quiz_attempts',{quiz_id:quiz.id,topic_id:tid,topic_name:topic.name,subject_id:subjIds[topic.subj],score,correct_count:correct,total:5,duration_s:180+Math.floor(Math.random()*240),created_at:ts});
    qs.forEach((q,i)=>{const ok=i<correct;mk('quiz_answers',{attempt_id:attempt.id,question_id:qRows[i].id,answer:ok?answerText(q):(q.t==='mcq'?q.o[(q.a+1)%4]:q.t==='tf'?String(!q.a):'not sure'),correct:ok,created_at:ts});});
  });
  // recompute progress with the real formula
  const byTopic={};rows.quiz_attempts.forEach(a=>{(byTopic[a.topic_id]=byTopic[a.topic_id]||[]).push(a);});
  Object.entries(byTopic).forEach(([tid,atts])=>{atts.sort((a,b)=>b.created_at.localeCompare(a.created_at));
    const m=calcMastery(atts);const topic=LIB_BY_ID[tid];
    mk('learning_progress',{topic_id:tid,topic_name:topic.name,subject_id:subjIds[topic.subj],score:m.score,band:m.band,attempts:atts.length,trend:atts.slice(0,6).map(a=>a.score).reverse(),last_attempt_at:atts[0].created_at});});
  // activity: 56 days, streak of last 9
  for(let d=55;d>=0;d--){const seed=Math.abs(Math.sin(d*7.13));if(d>8&&seed<0.24)continue;
    const minutes=d<=8?15+Math.floor(seed*55):8+Math.floor(seed*60);
    const type=['learn','quiz','chat','voice'][d%4];
    mk('study_activity',{type,title:{learn:'Studied a lesson',quiz:'Completed a quiz',chat:'Chatted with the assistant',voice:'Listened to a lesson'}[type],minutes,day:dayKey(daysAgoISO(d)),meta:{},created_at:daysAgoISO(d,9+d%9)});}
  ATT.forEach(([tid,score,ago])=>mk('study_activity',{type:'quiz',title:'Scored '+score+'% on '+LIB_BY_ID[tid].name,minutes:4,day:dayKey(daysAgoISO(ago)),meta:{topic_id:tid},created_at:daysAgoISO(ago,11)}));
  // mistakes from weak areas
  const MK=[['calc-chain','What is d/dx (2x+1)\u00b3?','3(2x+1)\u00b2','6(2x+1)\u00b2','Inner derivative',9],['calc-integrals','\u222b x\u00b2 dx = ?','x\u00b3 + C','x\u00b3/3 + C','Power rule',15],['ds-linked','Accessing the k-th node costs\u2026','O(1)','O(k)','No random access',11],['py-loops','What does range(2,10,3) yield?','2, 5, 8, 11','2, 5, 8','range()',24],['calc-chain','d/dx sin(x\u00b2) = ?','cos(x\u00b2)','2x\u00b7cos(x\u00b2)','Chain with trig',5],['ds-bigo','Two sequential O(n) loops total?','O(n\u00b2)','O(n)','Sequential phases',33]];
  MK.forEach(([tid,q,given,correct,concept,ago])=>mk('mistakes',{source:'quiz',topic_id:tid,topic_name:LIB_BY_ID[tid].name,subject_id:subjIds[LIB_BY_ID[tid].subj],question:q,given_answer:given,correct_answer:correct,concept,resolved:false,created_at:daysAgoISO(ago)}));
  // sample document
  const doc=mk('documents',{name:'big-o-study-notes.md',kind:'md',size_bytes:DEMO_DOC_PAGES.reduce((a,p)=>a+p.text.length,0),page_count:3,storage_path:null,created_at:daysAgoISO(20)});
  chunkPages(DEMO_DOC_PAGES).forEach(c=>mk('document_chunks',{document_id:doc.id,page:c.page,ord:c.ord,content:c.content,created_at:daysAgoISO(20)}));
  // saved chat
  const conv=mk('chat_conversations',{title:'Chain rule, but simpler',level:0,document_id:null,created_at:daysAgoISO(4)});
  const chain=LIB_BY_ID['calc-chain'];
  [['user','I keep forgetting the inner derivative in the chain rule. Why do we multiply by it?',null],
   ['assistant',chain.levels[0]+'\n\nKey points:\n\u2022 '+chain.points.map(p=>p.h).join('\n\u2022 ')+'\n\nExample — '+chain.example.title+':\n'+chain.example.steps.join('\n'),'local'],
   ['user','Can you show it with (3x+1)^4?',''],
   ['assistant','Of course — peel it in layers:\n'+chain.example.steps.join('\n')+'\n\nThe \u00d73 is the inner derivative: the inside changes 3\u00d7 as fast as x, so the whole composite does too. '+chain.example.note,'local']
  ].forEach(([role,content,source],i)=>mk('chat_messages',{conversation_id:conv.id,role,content,source,citations:[],created_at:daysAgoISO(4,16+i)}));
  // mind map
  const mmNodes=layoutRadial(genMapNodes(LIB_BY_ID['ds-bigo'],2),110);
  mk('mind_maps',{name:'Big-O overview',topic_id:'ds-bigo',nodes:mmNodes,settings:{depth:2,spacing:110,size:160,palette:'Nebula',grid:true},created_at:daysAgoISO(8)});
  mk('saved_views',{page:'deadlines',name:'High priority',config:{q:'',status:'all',priority:'high',subject:'all',sort:'due'},created_at:daysAgoISO(10)});
  return rows;
}
async function createDemoSession(){
  const email='demo-'+uuid().slice(0,8)+'@demo.taleemnest.app';const id=uuid();
  await DB.userPut({email,id,salt:'demo',hash:'demo',created_at:nowISO(),demo:true});
  const rows=buildDemoRows(id);
  await DB.putRows(TABLES.flatMap(t=>rows[t].map(r=>({...r,_k:t+':'+r.id,_t:t,_e:'local'}))));
  await DB.kvSet('session',{uid:id,email,engine:'local'});
  await store.init();Bus.post('*');
  return{uid:id,email};
}

export { DEMO_DOC_PAGES, buildDemoRows, createDemoSession };
