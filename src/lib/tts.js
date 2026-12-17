import { clamp } from './utils.js';

/* ================= TTS MANAGER ================= */
const TTS=(()=>{
  const supported='speechSynthesis' in window;
  let s={status:'idle',idx:-1,sentences:[],text:'',rate:1,pitch:1,voiceURI:''};
  let listeners=new Set(),token=0,voices=[];
  const emit=()=>listeners.forEach(fn=>fn({...s}));
  function refreshVoices(){if(supported){voices=speechSynthesis.getVoices();listeners.forEach(fn=>fn({...s}));}}
  if(supported){refreshVoices();speechSynthesis.onvoiceschanged=refreshVoices;}
  function speakIdx(i){
    if(!supported)return;
    if(i>=s.sentences.length){s.status='idle';s.idx=-1;emit();return;}
    const my=token; s.idx=i;s.status='playing';emit();
    const u=new SpeechSynthesisUtterance(s.sentences[i]);
    u.rate=s.rate;u.pitch=s.pitch;
    const v=voices.find(v=>v.voiceURI===s.voiceURI);if(v)u.voice=v;
    u.onend=()=>{if(my===token&&s.status==='playing')speakIdx(i+1);};
    u.onerror=()=>{if(my===token&&s.status==='playing')speakIdx(i+1);};
    speechSynthesis.speak(u);
  }
  return{
    supported,
    get:()=>({...s,voices}),
    sub:(fn)=>{listeners.add(fn);fn({...s,voices});return()=>listeners.delete(fn);},
    load:(text)=>{token++;if(supported)speechSynthesis.cancel();
      s.text=text;s.sentences=(text.match(/[^.!?\n]+[.!?]*/g)||[text]).map(x=>x.trim()).filter(Boolean);s.idx=-1;s.status='idle';emit();},
    play:(from=0)=>{if(!supported||!s.sentences.length)return;token++;speechSynthesis.cancel();speakIdx(clamp(from,0,s.sentences.length-1));},
    pause:()=>{if(!supported)return;if(s.status==='playing'){speechSynthesis.pause();s.status='paused';emit();}},
    resume:()=>{if(!supported)return;if(s.status==='paused'){speechSynthesis.resume();s.status='playing';emit();}},
    stop:()=>{token++;if(supported)speechSynthesis.cancel();s.status='idle';s.idx=-1;emit();},
    set:(patch)=>{Object.assign(s,patch);if(s.status==='playing'&&('rate'in patch||'pitch'in patch||'voiceURI'in patch)){const i=s.idx;token++;speechSynthesis.cancel();speakIdx(i);}else emit();},
  };
})();

export { TTS };
