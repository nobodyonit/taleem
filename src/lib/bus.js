import { uuid } from './utils.js';

/* ================= CROSS-TAB BUS ================= */
const TAB_ID=uuid();
const Bus=(()=>{ let handler=null; const seen=new Set();
  const bc=('BroadcastChannel' in window)?new BroadcastChannel('ll-sync'):null;
  function deliver(msg){ if(!msg||msg.src===TAB_ID||seen.has(msg.n))return; seen.add(msg.n); if(seen.size>80)seen.delete(seen.values().next().value); handler&&handler(msg); }
  if(bc)bc.onmessage=e=>deliver(e.data);
  window.addEventListener('storage',e=>{if(e.key==='ll-ping'&&e.newValue){try{deliver(JSON.parse(e.newValue));}catch(_){}}});
  return { post:(t)=>{const msg={t,src:TAB_ID,n:uuid()};try{bc&&bc.postMessage(msg);}catch(_){}; try{localStorage.setItem('ll-ping',JSON.stringify(msg));}catch(_){}},
    on:(fn)=>{handler=fn;}, available:!!bc };
})();

export { Bus, TAB_ID };
