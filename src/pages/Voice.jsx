import React, { useEffect, useRef, useState } from 'react';
import { LIB, LIB_BY_ID } from '../data/library.js';
import { TTS } from '../lib/tts.js';
import { PALETTE, cls, hexA } from '../lib/utils.js';
import { Icon } from '../ui/Icon.jsx';
import { Btn, Field, PageHead, Slider, useApp } from '../ui/primitives.jsx';

/* ================= VOICE PAGE ================= */
function VoicePage(){
  const{nav,toast,settings,updateSettings}=useApp();
  const[tts,setTts]=useState(TTS.get());
  useEffect(()=>TTS.sub(setTts),[]);
  const[source,setSource]=useState('calc-chain');const[custom,setCustom]=useState('');
  const SR=window.SpeechRecognition||window.webkitSpeechRecognition;
  const[listening,setListening]=useState(false);const[transcript,setTranscript]=useState('');const[interim,setInterim]=useState('');const[micErr,setMicErr]=useState('');
  const recRef=useRef(null);const activeRef=useRef(false);
  useEffect(()=>()=>{activeRef.current=false;try{recRef.current&&recRef.current.stop();}catch(_){}},[]);
  const text=source==='custom'?custom:(LIB_BY_ID[source]?LIB_BY_ID[source].levels[1]+'\n\nKey points: '+LIB_BY_ID[source].points.map(p=>p.h+'. '+p.d).join(' '):'');
  const loadAndPlay=()=>{TTS.load(text);TTS.set({rate:settings.tts_rate,pitch:settings.tts_pitch});TTS.play();};
  const startMic=()=>{
    if(!SR){setMicErr('Speech recognition is not supported in this browser. Chrome or Edge support it; text-to-speech above still works everywhere.');return;}
    setMicErr('');const rec=new SR();rec.continuous=true;rec.interimResults=true;rec.lang='en-US';
    rec.onresult=(e)=>{let fin='',inter='';for(let i=e.resultIndex;i<e.results.length;i++){const r=e.results[i];if(r.isFinal)fin+=r[0].transcript+' ';else inter+=r[0].transcript;}
      if(fin)setTranscript(t=>(t+' '+fin).trim());setInterim(inter);};
    rec.onerror=(e)=>{if(e.error==='not-allowed')setMicErr('Microphone permission denied. Allow mic access and try again.');else if(e.error!=='aborted'&&e.error!=='no-speech')setMicErr('Recognition error: '+e.error);
      if(e.error==='not-allowed'){activeRef.current=false;setListening(false);}};
    rec.onend=()=>{if(activeRef.current){try{rec.start();}catch(_){}}else setListening(false);};
    recRef.current=rec;activeRef.current=true;setListening(true);try{rec.start();}catch(_){}
  };
  const stopMic=()=>{activeRef.current=false;setListening(false);try{recRef.current&&recRef.current.stop();}catch(_){}};
  const sentences=tts.sentences;
  return <div>
    <PageHead title="Voice Learning" sub="Listen with sentence highlighting, or speak your questions"/>
    <div className="grid lg:grid-cols-2 gap-4">
      <div className="card p-5">
        <h3 className="font-display font-semibold flex items-center gap-2 mb-4"><Icon name="headphones" size={17} className="text-cyan"/>Text to speech</h3>
        {!TTS.supported?<div className="rounded-xl border p-4 text-sm flex gap-2" style={{borderColor:hexA(PALETTE.coral,0.4),color:'var(--coral-t)'}}><Icon name="warn" size={16} className="shrink-0"/>This browser doesn't support speech synthesis. Try Chrome, Edge or Safari.</div>
        :<>
          <div className="flex gap-2 mb-4 flex-wrap">
            <select className="inp !w-auto flex-1 min-w-[180px]" value={source} onChange={e=>{setSource(e.target.value);TTS.stop();}} aria-label="Lesson source">
              {LIB.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}<option value="custom">Custom text…</option></select>
          </div>
          {source==='custom'&&<textarea className="inp min-h-[90px] mb-3" placeholder="Paste any text to listen to…" value={custom} onChange={e=>setCustom(e.target.value)}/>}
          <div className="flex items-center gap-2 mb-4">
            {tts.status!=='playing'?<Btn variant="p" icon="play" onClick={()=>{if(tts.text!==text||!sentences.length)loadAndPlay();else if(tts.status==='paused')TTS.resume();else TTS.play(Math.max(0,tts.idx));}} disabled={!text.trim()}>Play</Btn>
            :<Btn variant="s" icon="pause" onClick={TTS.pause}>Pause</Btn>}
            <Btn variant="s" icon="stop" onClick={TTS.stop} disabled={tts.status==='idle'}>Stop</Btn>
            <span className="text-[11px] text-mut ml-auto font-mono">{tts.status==='idle'?'ready':tts.status==='paused'?'paused':'speaking '+(tts.idx+1)+'/'+sentences.length}</span></div>
          <div className="space-y-3 mb-4">
            <Slider label="Rate" value={settings.tts_rate} min={0.5} max={2} step={0.1} onChange={v=>{updateSettings({tts_rate:v});TTS.set({rate:v});}} fmt={v=>v.toFixed(1)+'×'}/>
            <Slider label="Pitch" value={settings.tts_pitch} min={0.5} max={2} step={0.1} onChange={v=>{updateSettings({tts_pitch:v});TTS.set({pitch:v});}} fmt={v=>v.toFixed(1)}/>
            <Field label="Voice"><select className="inp" value={tts.voiceURI||''} onChange={e=>TTS.set({voiceURI:e.target.value})}>
              <option value="">System default</option>{(tts.voices||[]).map(v=><option key={v.voiceURI} value={v.voiceURI}>{v.name} ({v.lang})</option>)}</select></Field>
          </div>
          <div className="rounded-xl border border-line bg-surface2 p-4 max-h-56 overflow-y-auto text-sm leading-relaxed">
            {sentences.length===0?<span className="text-mut">Press Play to load the lesson — the current sentence highlights here.</span>
            :sentences.map((s,i)=><span key={i} className={cls(i===tts.idx&&'sentence-on')} ref={el=>{if(el&&i===tts.idx)el.scrollIntoView({block:'nearest',behavior:'smooth'});}}>{s} </span>)}
          </div>
        </>}
      </div>
      <div className="card p-5">
        <h3 className="font-display font-semibold flex items-center gap-2 mb-4"><Icon name="mic" size={17} className="text-magenta"/>Speak to the assistant</h3>
        {!SR?<div className="rounded-xl border p-4 text-sm flex gap-2 mb-4" style={{borderColor:hexA(PALETTE.amber,0.4),color:'var(--amber-t)'}}><Icon name="warn" size={16} className="shrink-0"/>Speech recognition isn't supported in this browser (Chrome/Edge support it). You can still type questions in the assistant.</div>:null}
        <div className="flex flex-col items-center py-6">
          <button onClick={listening?stopMic:startMic} aria-label={listening?'Stop microphone':'Start microphone'}
            className={cls('w-20 h-20 rounded-full flex items-center justify-center transition-all focus-ring',listening?'bg-coral text-white mic-live':'bg-violet text-white hover:scale-105 shadow-glow')}>
            <Icon name={listening?'stop':'mic'} size={30}/></button>
          <span className="text-xs text-mut mt-3">{listening?'Listening… tap to stop':'Tap the mic and ask a question aloud'}</span>
          {micErr&&<p className="text-xs mt-2 text-center max-w-xs" style={{color:'var(--coral-t)'}}>{micErr}</p>}
        </div>
        <div className="rounded-xl border border-line bg-surface2 p-4 min-h-[100px] text-sm mb-3">
          {transcript||interim?<>{transcript&&<span>{transcript} </span>}<span className="text-mut italic">{interim}</span></>
          :<span className="text-mut">Your live transcript appears here…</span>}
        </div>
        <div className="flex gap-2">
          <Btn variant="g" icon="send" className="flex-1" disabled={!transcript.trim()} onClick={()=>{stopMic();nav('/app/assistant',{ask:transcript.trim()});setTranscript('');}}>Ask assistant</Btn>
          <Btn variant="s" icon="x" disabled={!transcript&&!interim} onClick={()=>{setTranscript('');setInterim('');}}>Clear</Btn></div>
      </div>
    </div>
  </div>;
}

export { VoicePage };
