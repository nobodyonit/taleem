/* ================= SOUND ENGINE (WebAudio chimes, ON by default) ================= */
const Sound=(()=>{let ctx=null,master=null;let enabled=true,volume=0.7;
  function ensure(){if(!ctx){const AC=window.AudioContext||window.webkitAudioContext;if(!AC)return false;ctx=new AC();master=ctx.createGain();master.gain.value=volume;master.connect(ctx.destination);}if(ctx.state==='suspended')ctx.resume();return true;}
  function tone(f,t0,dur,type='sine',g=0.16){const o=ctx.createOscillator(),gn=ctx.createGain();o.type=type;o.frequency.value=f;o.connect(gn);gn.connect(master);
    gn.gain.setValueAtTime(0.0001,t0);gn.gain.exponentialRampToValueAtTime(g,t0+0.02);gn.gain.exponentialRampToValueAtTime(0.0001,t0+dur);o.start(t0);o.stop(t0+dur+0.05);}
  return{
    configure:(on,vol)=>{enabled=on;volume=vol;if(master)master.gain.value=vol;},
    play:(kind)=>{if(!enabled||!ensure())return;const t=ctx.currentTime+0.01;
      if(kind==='correct'){tone(659,t,0.14);tone(880,t+0.09,0.2);}
      else if(kind==='wrong'){tone(220,t,0.18,'triangle',0.1);}
      else if(kind==='complete'){[523,659,784,1047].forEach((f,i)=>tone(f,t+i*0.11,0.24));}
      else if(kind==='done'){tone(587,t,0.15,'triangle');tone(880,t+0.1,0.25,'triangle',0.12);}
      else if(kind==='tick'){tone(1200,t,0.05,'sine',0.05);}}
  };
})();

export { Sound };
