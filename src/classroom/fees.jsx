import React, { useEffect, useMemo, useState } from 'react';
import { Classroom } from './api.js';
import { ListSkel, LoadError, useAsync } from './ui.jsx';
import { School } from '../school/api.js';
import { buildCSV, cls, download } from '../lib/utils.js';
import { Icon } from '../ui/Icon.jsx';
import { Btn, Chip, Empty, Field, IBtn, Modal, PageHead, SearchBox, useApp } from '../ui/primitives.jsx';

/* ================= FEES (records only) and FAMILY CODES FOR THE SCHOOL =================
   The school records what is due and what was paid. No money moves through Taleem Nest: there are no online payments. */
const money=(n)=>Number(n||0).toLocaleString();
const today=()=>{const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');};
const statusOf=(f)=>{const left=f.amount-f.paid;if(left<=0)return'paid';if(f.due_date<today())return'late';return f.paid>0?'part':'due';};
const STATUS={paid:['mint','Paid'],late:['coral','Late'],part:['amber','Part paid'],due:['sky','Due']};
const METHODS=[['cash','Cash'],['bank','Bank transfer'],['online','Online (outside the app)'],['other','Other']];
const esc=(x)=>String(x==null?'':x).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

function printReceipt(org,fee,p){
  const w=window.open('','_blank','width=520,height=640');if(!w)return false;
  w.document.write('<!doctype html><title>Receipt '+esc(p.receipt_no)+'</title><body style="font-family:system-ui,sans-serif;max-width:420px;margin:24px auto;color:#111"><h2 style="margin:0">'+esc(org?org.name:'School')+'</h2><p style="color:#555;margin:2px 0 18px">Fee receipt</p>'
    +'<table style="width:100%;font-size:14px;border-collapse:collapse">'+[['Receipt no.',p.receipt_no],['Date',p.paid_on],['Student',fee.student_name+(fee.roll_number?' (roll '+fee.roll_number+')':'')],['Class',fee.class_name||'—'],['For',fee.title],['Amount received',money(p.amount)],['Method',p.method],['Fee total',money(fee.amount)],['Paid so far',money(fee.paid)],['Balance',money(fee.amount-fee.paid)]]
      .map(r=>'<tr><td style="padding:5px 0;color:#555">'+esc(r[0])+'</td><td style="padding:5px 0;text-align:right;font-weight:600">'+esc(r[1])+'</td></tr>').join('')+'</table>'
    +'<p style="color:#777;font-size:12px;margin-top:22px">This receipt is a record kept by the school in Taleem Nest.</p><script>window.onload=function(){window.print()}<\/script></body>');
  w.document.close();return true;}

function FeeModal({open,onClose,org,classes,onSaved}){
  const{toast}=useApp();
  const[f,setF]=useState({class_id:'',title:'',amount:'',due:''});const[err,setErr]=useState('');const[busy,setBusy]=useState(false);
  const[rows,setRows]=useState(null);const[loadErr,setLoadErr]=useState('');
  // the students of the chosen class (or of the whole school), each with an include box and their own amount
  useEffect(()=>{if(!open)return;let off=false;setRows(null);setLoadErr('');
    (async()=>{try{
      let list;
      if(f.class_id){const m=await Classroom.members(f.class_id);list=m.map(x=>({id:x.student_id,name:x.name,roll:x.roll_number||''}));}
      else{const p=await School.people(org.id);list=p.filter(x=>x.role==='student'&&x.status==='active').map(x=>({id:x.user_id,name:x.name,roll:x.roll_number||''})).sort((a,b)=>a.name.localeCompare(b.name));}
      if(!off)setRows(list.map(x=>({...x,on:true,amount:''})));
    }catch(e){if(!off)setLoadErr(e.detail||e.message);}})();
    return()=>{off=true;};},[open,f.class_id,org.id]);
  const setRow=(id,patch)=>setRows(rs=>rs.map(r=>r.id===id?{...r,...patch}:r));
  const applyAll=()=>{const a=f.amount.trim();if(!(parseInt(a,10)>=1)){setErr('Type the amount first, then press Apply to everyone.');return;}setErr('');setRows(rs=>rs.map(r=>r.on?{...r,amount:a}:r));};
  const chosen=(rows||[]).filter(r=>r.on);
  const save=async()=>{
    if(!f.title.trim()){setErr('What is the fee for? (e.g. December tuition)');return;}
    if(!/^\d{4}-\d{2}-\d{2}$/.test(f.due)){setErr('Pick a due date.');return;}
    if(!chosen.length){setErr('Tick at least one student.');return;}
    const bad=chosen.find(r=>{const n=parseInt(r.amount,10);return!(n>=1&&n<=10000000);});
    if(bad){setErr('Enter an amount for '+bad.name+' (or untick them).');return;}
    setBusy(true);setErr('');
    try{const n=await Classroom.createFeeList(org.id,f.title.trim(),f.due,chosen.map(r=>({student_id:r.id,class_id:f.class_id||null,amount:parseInt(r.amount,10)})));
      toast(n+' fee'+(n===1?'':'s')+' created.','success');setF({class_id:'',title:'',amount:'',due:''});onSaved();onClose();}
    catch(e){setErr(e.detail||e.message);}setBusy(false);};
  return <Modal open={open} onClose={onClose} width="max-w-xl" title="New fee" footer={<><Btn variant="ghost" onClick={onClose}>Cancel</Btn><Btn variant="p" icon="check" loading={busy} onClick={save}>Create {chosen.length||''} fee{chosen.length===1?'':'s'}</Btn></>}>
    <div className="space-y-4" data-testid="fee-form">
      <Field label="Charge to"><select className="inp" value={f.class_id} onChange={e=>setF(x=>({...x,class_id:e.target.value}))} aria-label="Charge to"><option value="">Students of the whole school</option>{classes.map(c=><option key={c.id} value={c.id}>{c.name}{c.section?' · '+c.section:''}</option>)}</select></Field>
      <div className="grid grid-cols-2 gap-3"><Field label="Title"><input className="inp" maxLength={100} value={f.title} onChange={e=>setF(x=>({...x,title:e.target.value}))} aria-label="Fee title" placeholder="e.g. December tuition"/></Field>
        <Field label="Due date"><input type="date" className="inp" value={f.due} onChange={e=>setF(x=>({...x,due:e.target.value}))} aria-label="Fee due date"/></Field></div>
      <div className="rounded-xl border border-line p-3 space-y-2">
        <div className="flex flex-wrap items-end gap-2"><div className="flex-1 min-w-[140px]"><label className="text-xs font-semibold text-mut" htmlFor="fee-all">Same amount for everyone</label><input id="fee-all" type="number" min={1} className="inp mt-1" value={f.amount} onChange={e=>setF(x=>({...x,amount:e.target.value}))} aria-label="Fee amount" placeholder="e.g. 5000"/></div>
          <Btn variant="ghost" onClick={applyAll}>Apply to everyone</Btn></div>
        <p className="text-[11px] text-mut">Every student can have a different amount: change it in the list below (a discount, a scholarship, a sibling).</p>
        {rows===null&&!loadErr?<p className="text-xs text-mut">Loading students…</p>:loadErr?<p className="text-xs text-coral">{loadErr}</p>:!rows.length?<p className="text-xs text-mut">There are no active students here yet.</p>
        :<><div className="flex items-center justify-between text-[11px] text-mut"><span>{chosen.length} of {rows.length} students ticked</span>
            <span className="flex gap-3"><button type="button" className="text-violet hover:underline" onClick={()=>setRows(rs=>rs.map(r=>({...r,on:true})))}>Tick all</button><button type="button" className="text-violet hover:underline" onClick={()=>setRows(rs=>rs.map(r=>({...r,on:false})))}>Untick all</button></span></div>
          <div className="space-y-1.5 max-h-64 overflow-y-auto pr-1" data-testid="fee-students">{rows.map(r=><div key={r.id} className={cls('flex items-center gap-2 rounded-lg border px-2.5 py-1.5',r.on?'border-line bg-surface2':'border-line opacity-50')} data-testid="fee-student">
            <input type="checkbox" checked={r.on} onChange={e=>setRow(r.id,{on:e.target.checked})} aria-label={'Charge '+r.name}/>
            <span className="text-sm flex-1 truncate">{r.name}{r.roll&&<span className="text-[11px] text-mut"> · roll {r.roll}</span>}</span>
            <input type="number" min={1} className="inp !w-28 !py-1 !text-sm" value={r.amount} disabled={!r.on} onChange={e=>setRow(r.id,{amount:e.target.value})} aria-label={'Amount for '+r.name} placeholder="Amount"/></div>)}</div></>}
      </div>
      <p className="text-[11px] text-mut">This makes one fee record per ticked student. It does not collect money: you record each payment when you receive it.</p>
      {err&&<p className="text-xs text-coral" role="alert">{err}</p>}</div></Modal>;
}

function PayModal({fee,org,onClose,onSaved}){
  const{toast}=useApp();const left=fee.amount-fee.paid;
  const[f,setF]=useState({amount:String(left>0?left:''),method:'cash',note:'',paid_on:today()});const[err,setErr]=useState('');const[busy,setBusy]=useState(false);
  const[voiding,setVoiding]=useState(null);const[reason,setReason]=useState('');
  const save=async()=>{const amt=parseInt(f.amount,10);
    if(!(amt>=1)){setErr('Enter the amount received.');return;}if(amt>left){setErr('That is more than the balance ('+money(left)+').');return;}
    setBusy(true);setErr('');try{const r=await Classroom.recordPayment(fee.id,amt,f.method,f.note,f.paid_on);toast('Payment saved. Receipt '+r.receipt_no+'.','success');onSaved();}catch(e){setErr(e.detail||e.message);}setBusy(false);};
  const doVoid=async()=>{try{await Classroom.voidPayment(voiding.id,reason);toast('Payment voided.','info');setVoiding(null);setReason('');onSaved();}catch(e){toast(e.detail||e.message,'error');}};
  return <Modal open onClose={onClose} width="max-w-lg" title={fee.title+' · '+fee.student_name} footer={<Btn variant="ghost" onClick={onClose}>Close</Btn>}>
    <div className="space-y-4" data-testid="pay-modal">
      <div className="grid grid-cols-3 gap-2 text-center">{[['Fee',fee.amount],['Paid',fee.paid],['Balance',left]].map(([l,v])=><div key={l} className="rounded-xl bg-surface2 border border-line py-2"><div className="text-[10px] text-mut uppercase">{l}</div><div className="font-display font-bold" data-testid={'pay-'+l.toLowerCase()}>{money(v)}</div></div>)}</div>
      {fee.payments.length>0&&<div className="space-y-1.5" data-testid="payment-list">{fee.payments.map(p=><div key={p.id} className={cls('flex items-center gap-2 rounded-xl border border-line px-3 py-2 text-sm',p.voided&&'opacity-50')}>
        <div className="flex-1 min-w-0"><div className={cls('font-semibold',p.voided&&'line-through')}>{money(p.amount)} <span className="text-[11px] text-mut font-normal">· {p.paid_on} · {p.method}</span></div><div className="text-[11px] text-mut">{p.receipt_no}{p.voided?' · voided'+(p.void_reason?': '+p.void_reason:''):''}</div></div>
        {!p.voided&&<><Btn size="sm" variant="ghost" icon="file" onClick={()=>{if(!printReceipt(org,fee,p))toast('Allow pop-ups to print the receipt.','error');}}>Receipt</Btn><IBtn icon="trash" label={'Void payment '+p.receipt_no} size={14} onClick={()=>setVoiding(p)}/></>}</div>)}</div>}
      {voiding&&<div className="rounded-xl border border-line p-3 space-y-2"><div className="text-sm font-semibold">Void {voiding.receipt_no}?</div><input className="inp" maxLength={200} value={reason} onChange={e=>setReason(e.target.value)} placeholder="Reason (e.g. entered twice)" aria-label="Void reason"/><div className="flex gap-2"><Btn size="sm" variant="danger" onClick={doVoid}>Void payment</Btn><Btn size="sm" variant="ghost" onClick={()=>setVoiding(null)}>Keep it</Btn></div></div>}
      {left>0&&<div className="space-y-3 border-t border-line pt-3"><h4 className="font-display font-semibold text-sm">Record a payment</h4>
        <div className="grid grid-cols-2 gap-3"><Field label="Amount received"><input type="number" min={1} max={left} className="inp" value={f.amount} onChange={e=>setF(x=>({...x,amount:e.target.value}))} aria-label="Amount received"/></Field>
          <Field label="Date"><input type="date" className="inp" value={f.paid_on} onChange={e=>setF(x=>({...x,paid_on:e.target.value}))} aria-label="Payment date"/></Field></div>
        <div className="grid grid-cols-2 gap-3"><Field label="Method"><select className="inp" value={f.method} onChange={e=>setF(x=>({...x,method:e.target.value}))} aria-label="Payment method">{METHODS.map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></Field>
          <Field label="Note (optional)"><input className="inp" maxLength={200} value={f.note} onChange={e=>setF(x=>({...x,note:e.target.value}))} aria-label="Payment note"/></Field></div>
        {err&&<p className="text-xs text-coral" role="alert">{err}</p>}
        <Btn variant="p" icon="check" loading={busy} onClick={save}>Save payment</Btn></div>}
    </div></Modal>;
}

function SchoolFeesInner({org}){
  const{toast}=useApp();
  const{data,loading,error,reload}=useAsync(async()=>{const[fees,ov]=await Promise.all([Classroom.orgFees(org.id),School.overview(org.id)]);return{fees,classes:ov.classes||[]};},[org.id]);
  const[q,setQ]=useState('');const[st,setSt]=useState('all');const[cid,setCid]=useState('all');const[modal,setModal]=useState(false);const[pay,setPay]=useState(null);
  const fees=data?data.fees:[];
  const rows=useMemo(()=>fees.filter(f=>(st==='all'||statusOf(f)===st)&&(cid==='all'||f.class_id===cid)&&(!q.trim()||(f.student_name+' '+f.title+' '+f.roll_number).toLowerCase().includes(q.trim().toLowerCase()))),[fees,q,st,cid]);
  const tot=useMemo(()=>({due:fees.reduce((a,f)=>a+f.amount,0),paid:fees.reduce((a,f)=>a+f.paid,0),late:fees.filter(f=>statusOf(f)==='late').reduce((a,f)=>a+(f.amount-f.paid),0)}),[fees]);
  const remove=async(f)=>{try{await Classroom.deleteFee(f.id);toast('Fee removed.','info');reload(true);}catch(e){toast(e.detail||e.message,'error');}};
  const csv=()=>download('fees.csv',buildCSV([['Student','Roll','Class','Fee','Due date','Amount','Paid','Balance','Status'],...rows.map(f=>[f.student_name,f.roll_number,f.class_name||'',f.title,f.due_date,f.amount,f.paid,f.amount-f.paid,STATUS[statusOf(f)][1]])]),'text/csv');
  const openPay=pay?fees.find(f=>f.id===pay):null;
  return <div data-testid="fees-page">
    <PageHead title="Fees" sub="Record what each student owes and what was paid. This is a ledger: no money moves through the app." actions={<><Btn variant="ghost" icon="download" onClick={csv} disabled={!rows.length}>Download CSV</Btn><Btn variant="p" icon="plus" onClick={()=>setModal(true)} data-testid="new-fee">New fee</Btn></>}/>
    {loading&&!data?<ListSkel/>:error?<LoadError error={error} onRetry={reload}/>:<>
      <div className="grid grid-cols-3 gap-3 mb-4">{[['Billed',tot.due,'violet'],['Collected',tot.paid,'mint'],['Late balance',tot.late,'coral']].map(([l,v])=><div key={l} className="card p-4"><div className="text-xs text-mut">{l}</div><div className="font-display font-bold text-xl" data-testid={'tot-'+l.split(' ')[0].toLowerCase()}>{money(v)}</div></div>)}</div>
      <div className="flex flex-wrap items-center gap-2 mb-3"><SearchBox value={q} onChange={setQ} placeholder="Search student or fee…" className="w-full sm:w-60"/>
        <select className="inp !w-auto !py-2 !text-xs" value={st} onChange={e=>setSt(e.target.value)} aria-label="Filter by status"><option value="all">All statuses</option><option value="due">Due</option><option value="part">Part paid</option><option value="late">Late</option><option value="paid">Paid</option></select>
        <select className="inp !w-auto !py-2 !text-xs" value={cid} onChange={e=>setCid(e.target.value)} aria-label="Filter by class"><option value="all">All classes</option>{data.classes.map(c=><option key={c.id} value={c.id}>{c.name}{c.section?' · '+c.section:''}</option>)}</select></div>
      {!fees.length?<div className="card"><Empty icon="percent" title="No fees yet" body="Create a fee for a class or the whole school. Each student and their parents then see what is due." cta="New fee" onCta={()=>setModal(true)}/></div>
      :!rows.length?<div className="card"><Empty small icon="search" title="No matches" body="Try another filter."/></div>
      :<div className="card overflow-x-auto"><table className="w-full text-sm" data-testid="fee-table"><thead><tr className="text-left text-[11px] text-mut uppercase"><th className="p-3">Student</th><th className="p-3">Fee</th><th className="p-3">Due</th><th className="p-3 text-right">Amount</th><th className="p-3 text-right">Paid</th><th className="p-3">Status</th><th className="p-3"/></tr></thead>
        <tbody>{rows.map(f=>{const s=statusOf(f);return <tr key={f.id} className="border-t border-line" data-testid="fee-row">
          <td className="p-3"><div className="font-medium">{f.student_name}</div><div className="text-[11px] text-mut">{f.class_name||''}{f.roll_number?' · roll '+f.roll_number:''}</div></td><td className="p-3">{f.title}</td><td className="p-3 whitespace-nowrap">{f.due_date}</td>
          <td className="p-3 text-right">{money(f.amount)}</td><td className="p-3 text-right">{money(f.paid)}</td><td className="p-3"><Chip color={STATUS[s][0]}>{STATUS[s][1]}</Chip></td>
          <td className="p-3 whitespace-nowrap text-right"><Btn size="sm" variant="ghost" icon="pencil" onClick={()=>setPay(f.id)} aria-label={'Payments for '+f.student_name+' '+f.title}>{f.paid>=f.amount?'View':'Payment'}</Btn>{f.payments.length===0&&<IBtn icon="trash" label={'Delete fee for '+f.student_name} size={14} onClick={()=>remove(f)}/>}</td></tr>;})}</tbody></table></div>}
    </>}
    <FeeModal open={modal} onClose={()=>setModal(false)} org={org} classes={data?data.classes:[]} onSaved={()=>reload(true)}/>
    {openPay&&<PayModal fee={openPay} org={org} onClose={()=>setPay(null)} onSaved={()=>reload(true)}/>}
  </div>;
}
function SchoolFeesPage(){const{orgs}=useApp();const org=(orgs||[]).find(o=>o.my_role==='admin');return org?<SchoolFeesInner org={org}/>:<div className="card"><Empty icon="shield" title="Set up your school first" body="Fees belong to a school."/></div>;}

/* ---------- what a student or parent sees ---------- */
function FeeList({fees,empty}){
  if(!fees.length)return empty?<p className="text-sm text-mut">{empty}</p>:null;
  return <div className="space-y-2" data-testid="fee-list">{fees.map(f=>{const s=statusOf(f);return <div key={f.id} className="rounded-xl bg-surface2 border border-line px-3 py-2.5" data-testid="my-fee">
    <div className="flex items-center gap-2"><div className="min-w-0 flex-1"><div className="text-sm font-semibold truncate">{f.title}</div><div className="text-[11px] text-mut">due {f.due_date} · paid {money(f.paid)} of {money(f.amount)}</div></div><Chip color={STATUS[s][0]}>{STATUS[s][1]}</Chip></div>
    {f.payments.filter(p=>!p.voided).length>0&&<div className="text-[10px] text-mut mt-1">Receipts: {f.payments.filter(p=>!p.voided).map(p=>p.receipt_no+' ('+money(p.amount)+')').join(', ')}</div>}</div>;})}</div>;
}
function ChildFeesCard({childId}){
  const{data,loading,error}=useAsync(()=>Classroom.childFees(childId),[childId]);
  if(loading||error||!data||!data.length)return null;
  return <div className="card p-5 mb-4" data-testid="child-fees"><h3 className="font-display font-semibold flex items-center gap-2 mb-3"><Icon name="percent" size={16} className="text-amber"/>Fees</h3><FeeList fees={data}/></div>;
}

/* ---------- family codes (the school's view) ---------- */
function SchoolFamilyInner({org}){
  const{toast}=useApp();const{data,loading,error,reload}=useAsync(()=>Classroom.familyCodes(org.id),[org.id]);const[q,setQ]=useState('');const[sure,setSure]=useState(null);const[busy,setBusy]=useState(false);
  const rows=(data||[]).filter(r=>!q.trim()||(r.name+' '+(r.roll_number||'')).toLowerCase().includes(q.trim().toLowerCase()));
  const reset=async()=>{setBusy(true);try{await Classroom.resetFamilyCode(org.id,sure.student_id);toast('New family code made. Parents who already follow the child keep their access.','success');setSure(null);reload(true);}catch(e){toast(e.detail||e.message,'error');}setBusy(false);};
  const unlink=async(r,p)=>{try{await Classroom.unlinkParent(org.id,r.student_id,p.id);toast(p.name+' no longer follows '+r.name+'.','info');reload(true);}catch(e){toast(e.detail||e.message,'error');}};
  const copy=(c)=>{try{navigator.clipboard&&navigator.clipboard.writeText(c);}catch(_){}toast('Code '+c+' copied.','success');};
  return <div data-testid="family-codes">
    <PageHead title="Family codes" sub="Each student has a code their parent types to follow their attendance and progress. Give it only to the student’s own family."/>
    <SearchBox value={q} onChange={setQ} placeholder="Search student or roll number…" className="w-full sm:w-64 mb-3"/>
    {loading&&!data?<ListSkel/>:error?<LoadError error={error} onRetry={reload}/>:!rows.length?<div className="card"><Empty icon="user" title="No students" body="Active students of your school appear here with their family codes."/></div>
    :<div className="card overflow-x-auto"><table className="w-full text-sm"><thead><tr className="text-left text-[11px] text-mut uppercase"><th className="p-3">Student</th><th className="p-3">Code</th><th className="p-3">Parents following</th><th className="p-3"/></tr></thead>
      <tbody>{rows.map(r=><tr key={r.student_id} className="border-t border-line align-top" data-testid="family-row"><td className="p-3"><div className="font-medium">{r.name}</div><div className="text-[11px] text-mut">{[r.roll_number&&'roll '+r.roll_number,r.grade].filter(Boolean).join(' · ')}</div></td>
        <td className="p-3"><button className="font-mono tracking-widest text-sm px-2 py-1 rounded-lg border border-line2 bg-surface2 focus-ring" onClick={()=>copy(r.code)} title="Copy code" data-testid="family-code">{r.code}</button></td>
        <td className="p-3">{!r.parents.length?<span className="text-[11px] text-mut">Nobody yet</span>:<div className="space-y-1">{r.parents.map(p=><div key={p.id} className="flex items-center gap-1 text-xs"><span>{p.name}{p.relation?' ('+p.relation+')':''}</span><IBtn icon="x" label={'Stop '+p.name+' following '+r.name} size={12} onClick={()=>unlink(r,p)}/></div>)}</div>}</td>
        <td className="p-3 text-right"><Btn size="sm" variant="ghost" icon="refresh" onClick={()=>setSure(r)}>New code</Btn></td></tr>)}</tbody></table></div>}
    <Modal open={!!sure} onClose={()=>setSure(null)} title="Make a new family code?" footer={<><Btn variant="ghost" onClick={()=>setSure(null)}>Cancel</Btn><Btn variant="p" icon="refresh" loading={busy} onClick={reset}>Make new code</Btn></>}>
      <p className="text-sm text-mut">{sure&&sure.name}’s old code stops working for new parents. Parents already following keep access; you can stop any of them from the list. Students can also replace their own code.</p></Modal>
  </div>;
}
function SchoolFamilyPage(){const{orgs}=useApp();const org=(orgs||[]).find(o=>o.my_role==='admin');return org?<SchoolFamilyInner org={org}/>:<div className="card"><Empty icon="shield" title="Set up your school first" body="Family codes belong to a school."/></div>;}

export { ChildFeesCard, FeeList, SchoolFamilyPage, SchoolFeesPage };
