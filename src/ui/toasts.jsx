import React from 'react';
import * as ReactDOM from 'react-dom';
import { PALETTE, hexA } from '../lib/utils.js';
import { Icon } from './Icon.jsx';

/* ================= TOASTS ================= */
function ToastHost({toasts,dismiss}){
  return ReactDOM.createPortal(<div className="fixed z-[80] bottom-24 md:bottom-5 right-3 left-3 sm:left-auto sm:right-5 flex flex-col gap-2 items-end pointer-events-none">
    {toasts.map(t=><div key={t.id} className="toast-in pointer-events-auto card px-4 py-3 flex items-center gap-3 max-w-sm w-full sm:w-auto" style={{borderColor:hexA(PALETTE[t.type==='error'?'coral':t.type==='warn'?'amber':t.type==='info'?'sky':'mint'],0.45)}}>
      <Icon name={t.type==='error'?'warn':t.type==='warn'?'warn':t.type==='info'?'info':'checkCircle'} size={17} style={{color:PALETTE[t.type==='error'?'coral':t.type==='warn'?'amber':t.type==='info'?'sky':'mint']}}/>
      <span className="text-sm flex-1">{t.msg}</span>
      {t.action&&<button className="text-xs font-bold text-violet hover:underline shrink-0 flex items-center gap-1" onClick={()=>{t.action.fn();dismiss(t.id);}}><Icon name="undo" size={12}/>{t.action.label}</button>}
      <button className="text-mut hover:text-ink shrink-0" onClick={()=>dismiss(t.id)} aria-label="Dismiss"><Icon name="x" size={13}/></button>
    </div>)}</div>,document.body);
}

export { ToastHost };
