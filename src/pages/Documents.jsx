import React, { useRef, useState } from 'react';
import { chunkPages } from '../engines/learning.js';
import { extractFile } from '../lib/files.js';
import { PALETTE, cls, dayKey, fmtDate, hexA } from '../lib/utils.js';
import { store } from '../store/store.js';
import { Icon } from '../ui/Icon.jsx';
import { Btn, Chip, Drawer, Empty, PageHead, Seg, useApp, useRows } from '../ui/primitives.jsx';

/* ================= DOCUMENTS PAGE ================= */
function DocumentsPage(){
  const{nav,toast}=useApp();
  const docs=useRows('documents'),chunks=useRows('document_chunks');
  const[uploading,setUploading]=useState(null);const[progress,setProgress]=useState(0);const[err,setErr]=useState('');const[status,setStatus]=useState('');
  const[viewer,setViewer]=useState(null);const[tab,setTab]=useState('pages');const[dragOver,setDragOver]=useState(false);
  const fileRef=useRef(null);
  const handleFiles=async(files)=>{
    const file=files[0];if(!file)return;setErr('');setUploading(file.name);setProgress(0.05);
    try{
      const{pages,kind,ocrPages,unreadablePages}=await extractFile(file,p=>setProgress(0.05+p*0.8),setStatus);
      const doc=store.insert('documents',{name:file.name,kind,size_bytes:file.size,page_count:pages.length,storage_path:null});
      const cs=chunkPages(pages);
      store.insertMany('document_chunks',cs.map(c=>({document_id:doc.id,page:c.page,ord:c.ord,content:c.content})));
      store.insert('study_activity',{type:'document',title:'Uploaded '+file.name+' ('+pages.length+' pages)',minutes:0,day:dayKey(new Date()),meta:{}});
      setProgress(1);toast('“'+file.name+'” processed — '+cs.length+' chunks across '+pages.length+' pages.'+(ocrPages?' Read '+ocrPages+' picture page(s) as text.':''),'success');
      if(unreadablePages)setErr(unreadablePages+' of '+pages.length+' pages are pictures the app could not read as text. The AI cannot see pictures, so type or paste that text into a .txt file, or upload a clearer scan.');
      if(store.engine==='cloud'&&store.sb){try{await store.sb.storage.from('documents').upload(store.uid+'/'+doc.id+'/'+file.name,file);}catch(_){}}
    }catch(e){setErr(e.message||'Could not process this file.');}
    finally{setUploading(null);setStatus('');setProgress(0);if(fileRef.current)fileRef.current.value='';}
  };
  const delDoc=(d)=>{const cs=chunks.filter(c=>c.document_id===d.id);
    store.removeRows('document_chunks',cs.map(c=>c.id));store.removeRows('documents',[d.id]);if(viewer?.id===d.id)setViewer(null);
    toast('Document deleted.','info',{label:'Undo',fn:()=>store.restore([{t:'documents',rows:[d]},{t:'document_chunks',rows:cs}])});};
  const docChunks=(id)=>chunks.filter(c=>c.document_id===id).sort((a,b)=>a.page-b.page||a.ord-b.ord);
  const pagesOf=(id)=>{const cs=docChunks(id);const byPage={};cs.forEach(c=>{(byPage[c.page]=byPage[c.page]||[]).push(c.content);});
    return Object.entries(byPage).map(([p,arr])=>({page:parseInt(p),text:arr.join(' ')}));};
  return <div>
    <PageHead title="My Documents" sub="PDF · TXT · MD, max 10 MB — chunked with page numbers for grounded answers"/>
    <div onDragOver={e=>{e.preventDefault();setDragOver(true);}} onDragLeave={()=>setDragOver(false)} onDrop={e=>{e.preventDefault();setDragOver(false);handleFiles(e.dataTransfer.files);}}
      className={cls('card p-8 mb-5 text-center border-2 border-dashed transition-all',dragOver?'border-violet bg-violet/5':'border-line2')}>
      <input ref={fileRef} type="file" accept=".pdf,.txt,.md" className="hidden" onChange={e=>handleFiles(e.target.files)}/>
      {uploading?<div className="max-w-sm mx-auto">
        <Icon name="loader" size={26} className="spin text-violet mx-auto mb-3"/>
        <div className="text-sm font-semibold mb-2">Extracting {uploading}…</div>
        <div className="h-2 rounded-full bg-surface2 overflow-hidden"><div className="h-full rounded-full transition-all duration-300" style={{width:(progress*100)+'%',background:'linear-gradient(90deg,#0D8576,#F4A62A)'}}/></div>
        <div className="text-[11px] text-mut mt-2">{status||(Math.round(progress*100)+'% · text stays in your workspace')}</div></div>
      :<><Icon name="upload" size={28} className="text-violet mx-auto mb-3"/>
        <h3 className="font-display font-semibold mb-1">Drop a file here, or browse</h3>
        <p className="text-xs text-mut mb-4">Text is extracted per page on-device, split into ~900-char chunks, and cited by page when the assistant answers.</p>
        <Btn variant="p" icon="upload" onClick={()=>fileRef.current?.click()}>Choose file</Btn>
        {err&&<div className="flex items-center justify-center gap-1.5 text-xs mt-3" style={{color:'var(--coral-t)'}}><Icon name="warn" size={13}/>{err}</div>}</>}
    </div>
    {docs.length===0?<div className="card"><Empty icon="file" title="Your library is empty" body="Upload lecture notes or a chapter, then ask the assistant questions grounded in it — with honest page citations." /></div>
    :<div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
      {docs.slice().sort((a,b)=>b.created_at.localeCompare(a.created_at)).map(d=>{const cs=docChunks(d.id);
        return <div key={d.id} className="card card-h p-4 cursor-pointer" onClick={()=>{setViewer(d);setTab('pages');}}>
          <div className="flex items-start gap-3 mb-3">
            <span className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0" style={{background:hexA(PALETTE[d.kind==='pdf'?'coral':d.kind==='md'?'cyan':'sky'],0.15),color:PALETTE[d.kind==='pdf'?'coral':d.kind==='md'?'cyan':'sky']}}><Icon name="file" size={18}/></span>
            <div className="min-w-0 flex-1"><div className="font-semibold text-sm truncate">{d.name}</div>
              <div className="text-[11px] text-mut">{d.kind.toUpperCase()} · {(d.size_bytes/1024).toFixed(0)} KB · {fmtDate(d.created_at)}</div></div>
            <button className="text-mut hover:text-coral p-1" aria-label="Delete document" onClick={e=>{e.stopPropagation();delDoc(d);}}><Icon name="trash" size={14}/></button></div>
          <div className="flex items-center gap-2 mb-3"><Chip color="violet">{d.page_count} pages</Chip><Chip color="cyan">{cs.length} chunks</Chip></div>
          <Btn size="sm" variant="s" icon="chat" className="w-full" onClick={e=>{e.stopPropagation();nav('/app/assistant',{docId:d.id});}}>Ask about this document</Btn>
        </div>;})}
    </div>}
    <Drawer open={!!viewer} onClose={()=>setViewer(null)} title={viewer?viewer.name:''} width="max-w-xl">
      {viewer&&<div>
        <Seg options={[{value:'pages',label:'Pages',icon:'file'},{value:'chunks',label:'Chunks',icon:'layers'}]} value={tab} onChange={setTab}/>
        <div className="mt-4 space-y-3">
          {tab==='pages'?pagesOf(viewer.id).map(p=><div key={p.page} className="rounded-xl border border-line bg-surface2 p-4">
            <Chip color="violet" className="mb-2">Page {p.page}</Chip>
            <p className="text-xs leading-relaxed text-mut whitespace-pre-wrap">{p.text}</p></div>)
          :docChunks(viewer.id).map(c=><div key={c.id} className="rounded-xl border border-line bg-surface2 p-4">
            <div className="flex items-center justify-between mb-2"><Chip color="cyan">p.{c.page} · chunk {c.ord+1}</Chip><span className="text-[10px] font-mono text-mut">{c.content.length} chars</span></div>
            <p className="text-xs leading-relaxed text-mut">{c.content}</p></div>)}
        </div>
        <Btn variant="p" icon="chat" className="w-full mt-4" onClick={()=>{setViewer(null);nav('/app/assistant',{docId:viewer.id});}}>Ask about this document</Btn>
      </div>}
    </Drawer>
  </div>;
}

export { DocumentsPage };
