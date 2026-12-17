/* ================= INDEXEDDB VAULT ================= */
const DB = (()=>{ let dbp=null;
  function open(){ if(dbp)return dbp; dbp=new Promise((res,rej)=>{ const rq=indexedDB.open('taleemnest',1);
    rq.onupgradeneeded=(e)=>{const db=e.target.result;const rows=db.createObjectStore('rows',{keyPath:'_k'});rows.createIndex('by_t','_t');db.createObjectStore('kv');db.createObjectStore('users',{keyPath:'email'});};
    rq.onsuccess=()=>res(rq.result); rq.onerror=()=>rej(rq.error);}); return dbp;}
  const tx=async(store,mode,fn)=>{const db=await open();return new Promise((res,rej)=>{const t=db.transaction(store,mode);const out=fn(t.objectStore(store));t.oncomplete=()=>res(out&&out.result!==undefined?out.result:out);t.onerror=()=>rej(t.error);t.onabort=()=>rej(t.error);});};
  return {
    open,
    kvGet:async k=>{const db=await open();return new Promise((res,rej)=>{const r=db.transaction('kv').objectStore('kv').get(k);r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error);});},
    kvSet:async(k,v)=>tx('kv','readwrite',s=>s.put(v,k)),
    kvDel:async k=>tx('kv','readwrite',s=>s.delete(k)),
    putRows:async rows=>{if(!rows.length)return;return tx('rows','readwrite',s=>{rows.forEach(r=>s.put(r));});},
    delKeys:async keys=>{if(!keys.length)return;return tx('rows','readwrite',s=>{keys.forEach(k=>s.delete(k));});},
    byTable:async(t)=>{const db=await open();return new Promise((res,rej)=>{const r=db.transaction('rows').objectStore('rows').index('by_t').getAll(t);r.onsuccess=()=>res(r.result||[]);r.onerror=()=>rej(r.error);});},
    allRows:async()=>{const db=await open();return new Promise((res,rej)=>{const r=db.transaction('rows').objectStore('rows').getAll();r.onsuccess=()=>res(r.result||[]);r.onerror=()=>rej(r.error);});},
    userGet:async email=>{const db=await open();return new Promise((res,rej)=>{const r=db.transaction('users').objectStore('users').get(email);r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error);});},
    userPut:async u=>tx('users','readwrite',s=>s.put(u)),
    userDel:async email=>tx('users','readwrite',s=>s.delete(email)),
  };
})();

export { DB };
