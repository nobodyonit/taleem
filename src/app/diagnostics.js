import { DEMO_DOC_PAGES } from '../data/demo.js';
import { LIB_BY_ID } from '../data/library.js';
import { JS_EXAMPLE, MATH_EXAMPLE, analyzeCode } from '../engines/codeDetective.js';
import { calcMastery, chunkPages, gradeShort, pickQuizQuestions, retrieve } from '../engines/learning.js';
import { analyzeMath, genPractice } from '../engines/mathDetective.js';
import { genMapNodes, layoutRadial } from '../engines/mindmap.js';
import { Bus } from '../lib/bus.js';
import { DB } from '../lib/db.js';
import { TTS } from '../lib/tts.js';
import { buildCSV, nowISO, uuid } from '../lib/utils.js';
import { TABLES, store } from '../store/store.js';

/* ================= DIAGNOSTICS (real in-app test suite) ================= */
async function runDiagnostics(onProgress){
  const results=[];
  const check=async(name,fn)=>{const t0=performance.now();
    try{const detail=await fn();results.push({name,pass:true,detail:detail||'ok',ms:Math.round(performance.now()-t0)});}
    catch(e){results.push({name,pass:false,detail:e.message||String(e),ms:Math.round(performance.now()-t0)});}
    onProgress&&onProgress(results.slice());};
  const assert=(cond,msg)=>{if(!cond)throw new Error(msg);};
  await check('Mastery: [90,70,50] → 76 Moderate',()=>{const m=calcMastery([{score:90},{score:70},{score:50}]);assert(m.score===76,'got '+m.score);assert(m.band==='moderate','band '+m.band);return '0.5·90+0.3·70+0.2·50 = 76';});
  await check('Mastery: single attempt renormalizes',()=>{const m=calcMastery([{score:60}]);assert(m.score===60,'got '+m.score);return '60 → 60';});
  await check('Band boundaries 80/55/54',()=>{assert(calcMastery([{score:80}]).band==='strong','80');assert(calcMastery([{score:55}]).band==='moderate','55');assert(calcMastery([{score:54}]).band==='weak','54');return 'exact';});
  await check('Not studied = none band',()=>{assert(calcMastery([]).band==='none','band');return '0 attempts → none';});
  await check('Chunker ~900 chars, pages preserved',()=>{const cs=chunkPages(DEMO_DOC_PAGES);assert(cs.length>=3,'chunks '+cs.length);assert(cs.every(c=>c.content.length<=1100),'oversize');assert(new Set(cs.map(c=>c.page)).size===3,'pages');return cs.length+' chunks / 3 pages';});
  await check('Retrieval finds Big-O passage',()=>{const cs=chunkPages(DEMO_DOC_PAGES);const hits=retrieve('what is big o notation',cs);assert(hits.length>0,'no hits');assert(/Big-O/i.test(hits[0].chunk.content),'wrong chunk');return 'top hit p.'+hits[0].chunk.page;});
  await check('Retrieval refuses unrelated query',()=>{const cs=chunkPages(DEMO_DOC_PAGES);const hits=retrieve('eigenvalue eigenvector characteristic',cs);assert(hits.length===0,'should refuse');return 'honest refusal';});
  await check('Short-answer grader: synonyms & empty',()=>{const q=LIB_BY_ID['py-variables'].qs.find(x=>x.t==='sa');assert(gradeShort(q,'the identity of the object, like its address').correct,'synonyms');assert(!gradeShort(q,'').correct,'empty');return 'accepts ideas, rejects empty';});
  await check('MCQ shuffle preserves correct answer',()=>{for(let i=0;i<20;i++){const qs=pickQuizQuestions(LIB_BY_ID['ds-bigo'],5);qs.forEach(q=>{if(q.t==='mcq'){const orig=LIB_BY_ID['ds-bigo'].qs[+q.qid.split('-q').pop()];assert(q.o[q.a]===orig.o[orig.a],'answer drift');}});}return '20 shuffles verified';});
  await check('Quiz picks 5 unique questions',()=>{const qs=pickQuizQuestions(LIB_BY_ID['py-loops'],5);assert(qs.length===5,'count');assert(new Set(qs.map(q=>q.qid)).size===5,'dupes');return '5 unique';});
  await check('Math parser solves 2(x−3)=10 → x=8',()=>{const r=analyzeMath('2(x \u2212 3) = 10\n2x = 16\nx = 8');assert(r.ok,'flagged clean chain');assert(Math.abs(r.root-8)<1e-9,'root '+r.root);return 'root 8, all steps verified';});
  await check('Detective flags FIRST wrong step (line 3)',()=>{const r=analyzeMath(MATH_EXAMPLE);assert(!r.ok,'missed error');assert(r.wrongLine===3,'line '+r.wrongLine);assert(r.corrected.some(s=>s.includes('8')),'fix');return 'line 3 · '+r.concept;});
  await check('Python detector: colon + print + range',()=>{const r=analyzeCode('def f(x)\n    print x\n    for i in range(len(x)+1):\n        pass','python');const lines=r.findings.map(f=>f.line);assert(lines.includes(1),'colon');assert(lines.includes(2),'print');assert(lines.includes(3),'range+1');return r.findings.length+' findings, correct lines';});
  await check('JS detector: <= length + assignment in if',()=>{const r=analyzeCode(JS_EXAMPLE,'js');const lines=r.findings.map(f=>f.line);assert(lines.includes(3),'<=');assert(lines.includes(6),'assign');return 'lines 3 & 6 flagged';});
  await check('Practice generator answer verifies',()=>{for(let i=0;i<10;i++){const p=genPractice();const r=analyzeMath(p.problem+'\nx = '+p.answer);assert(r.ok&&Math.abs(r.root-p.answer)<1e-9,'bad problem');}return '10 generated problems solve';});
  let tempSubject=null,tempDeadline=null;
  await check('Store CRUD roundtrip',()=>{tempSubject=store.insert('subjects',{name:'__diag__',color:'violet',icon:'book',position:999,lib:null,topics:[]});
    assert(store.list('subjects').some(s=>s.id===tempSubject.id),'insert');
    store.update('subjects',tempSubject.id,{name:'__diag2__'});
    assert(store.list('subjects').find(s=>s.id===tempSubject.id).name==='__diag2__','update');return 'insert + update visible';});
  await check('Cascade snapshot + undo restore',()=>{tempDeadline=store.insert('deadlines',{title:'__diag_due__',subject_id:tempSubject.id,due_at:nowISO(),priority:'low',status:'todo',position:999});
    const groups=[{t:'subjects',rows:[tempSubject]},{t:'deadlines',rows:[tempDeadline]}];
    store.removeRows('deadlines',[tempDeadline.id]);store.removeRows('subjects',[tempSubject.id]);
    assert(!store.list('subjects').some(s=>s.id===tempSubject.id),'delete');
    store.restore(groups);
    assert(store.list('subjects').some(s=>s.id===tempSubject.id),'restore subject');
    assert(store.list('deadlines').some(d=>d.id===tempDeadline.id),'restore deadline');return 'delete → undo restores both';});
  await check('Cleanup temp rows',()=>{store.removeRows('deadlines',[tempDeadline.id]);store.removeRows('subjects',[tempSubject.id]);
    assert(!store.list('subjects').some(s=>s.name.startsWith('__diag')),'leftover');return 'clean';});
  await check('Row isolation: other user invisible',async()=>{const fake={id:uuid(),user_id:'other-user-diag',name:'__intruder__',_k:'subjects:'+uuid(),_t:'subjects',_e:'local',color:'violet',icon:'book',position:0,topics:[]};
    await DB.putRows([fake]);const rows=await DB.byTable('subjects');
    const visible=rows.filter(r=>r.user_id===store.uid).map(r=>r.id);
    assert(!visible.includes(fake.id),'leak');assert(!store.list('subjects').some(s=>s.id===fake.id),'cache leak');
    await DB.delKeys([fake._k]);return 'user_id filter holds';});
  await check('Cross-tab channel available',()=>{assert(Bus.available||'localStorage' in window,'no channel');return Bus.available?'BroadcastChannel + storage ping':'storage ping fallback';});
  await check('IndexedDB kv read/write',async()=>{await DB.kvSet('__diag','x'+Date.now());const v=await DB.kvGet('__diag');assert(String(v).startsWith('x'),'kv');await DB.kvDel('__diag');return 'roundtrip ok';});
  await check('CSV builder escapes correctly',()=>{const csv=buildCSV(['a','b'],[['x,y','say "hi"']]);assert(csv.includes('"x,y"'),'comma');assert(csv.includes('"say ""hi"""'),'quotes');return 'RFC-style escaping';});
  await check('JSON export parses',()=>{const dump=JSON.stringify(TABLES.map(t=>({t,rows:store.list(t)})));const back=JSON.parse(dump);assert(back.length===TABLES.length,'tables');return TABLES.length+' tables serialized';});
  await check('Mind map generator integrity',()=>{const ns=genMapNodes(LIB_BY_ID['calc-chain'],3);assert(ns[0].parent===null,'root');
    ns.slice(1).forEach(n=>assert(ns.some(p=>p.id===n.parent),'orphan '+n.id));
    assert(ns.filter(n=>n.depth===1).length===4,'branches');return ns.length+' nodes, no orphans';});
  await check('Radial layout finite positions',()=>{const ns=layoutRadial(genMapNodes(LIB_BY_ID['ds-bigo'],2),110);ns.forEach(n=>assert(isFinite(n.x)&&isFinite(n.y),'NaN pos'));return ns.length+' positioned';});
  await check('Voice capabilities report',()=>{const sr=!!(window.SpeechRecognition||window.webkitSpeechRecognition);return 'TTS: '+(TTS.supported?'supported':'unsupported')+' · STT: '+(sr?'supported':'unsupported (message shown)');});
  await check('WebAudio available for chimes',()=>{assert(!!(window.AudioContext||window.webkitAudioContext),'no WebAudio');return 'chimes ready (gesture-gated)';});
  return results;
}

export { runDiagnostics };
