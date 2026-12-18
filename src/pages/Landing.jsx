import React, { useEffect, useRef, useState } from 'react';
import { Logo } from '../app/Shell.jsx';
import { createDemoSession } from '../data/demo.js';
import { PALETTE, cls, hexA } from '../lib/utils.js';
import { Icon } from '../ui/Icon.jsx';
import { Btn, Chip, useApp } from '../ui/primitives.jsx';

/* ================= LANDING PAGE — Taleem Nest ================= */
const DOORS=[
  {role:'student',icon:'cap',color:'cyan',title:'I’m a student',body:'Join your class with a code. Your teachers’ subjects and topics appear by themselves, and an AI helper explains anything you’re stuck on.',cta:'Start learning'},
  {role:'teacher',icon:'library',color:'violet',title:'I’m a teacher',body:'Make a class, publish lessons topic by topic, choose which students get a subject, and take attendance in a few taps. No AI key needed.',cta:'Start teaching'},
  {role:'school',icon:'shield',color:'magenta',title:'I’m a school',body:'Create your school, share one code for teachers and one for students, approve who joins, and see attendance across every class.',cta:'Set up my school'},
  {role:'parent',icon:'user',color:'amber',title:'I’m a parent',body:'Follow your child with a code they give you. See their attendance and which topics they have finished, without calling the school.',cta:'Follow my child'},
];
const STEPS=[
  {n:'1',title:'The school opens its nest',body:'Sign up as a school. You get a teacher code and a student code, and you decide whether new people need your approval.'},
  {n:'2',title:'Teachers and students join',body:'They sign up with any email (no official school email needed) and enter the code. Or they use the app on their own, without a school.'},
  {n:'3',title:'Teach, learn, keep track',body:'Teachers publish topics for their own subjects. Students learn with the AI helper. Attendance and progress are recorded as you go.'},
];
const PRIVACY=[
  {icon:'lock',title:'Each teacher sees only their subject',body:'A Maths teacher sees students’ Maths progress and Maths attendance — never English or Science.'},
  {icon:'bars',title:'The school sees summaries',body:'Counts and attendance percentages per class. Not students’ individual topic progress.'},
  {icon:'user',title:'Students see only their own marks',body:'Nobody sees a classmate’s attendance or progress. The database itself enforces this.'},
  {icon:'shield',title:'Parents follow only their own child',body:'A parent needs the child’s family code, sees attendance and finished topics only, and the child can remove them any time.'},
];
const FAQ=[
  {q:'Do we need an official school email like @edu.pk?',a:'No. Students, teachers and schools can sign up with any email address. People join a school with its code, and the school can require approval before anyone gets in.'},
  {q:'Can a teacher or student use it without a school?',a:'Yes. A teacher can make independent classes (tuition, coaching) and students join with the class code. Joining a school is optional and can be done any time from Settings.'},
  {q:'How do students get into a class?',a:'Three ways: the class code from the teacher, the class teacher picking them from the school’s student list, or the teacher adding them by email.'},
  {q:'Can a parent see how their child is doing?',a:'Yes. The child shares an 8-character family code from Settings. The parent signs up as a Parent, types the code, and sees attendance and which topics are finished. Parents cannot change anything and cannot see notes or AI chats. The child can remove a parent at any time.'},
  {q:'Who pays for the AI?',a:'Students add their own free Gemini key (or Groq, OpenAI, Anthropic, or any compatible service). Teachers and schools never need a key. A school can turn the AI helper off for its students.'},
  {q:'Can one class have several teachers?',a:'Yes. A class has one class teacher who takes the daily attendance, and every subject can have its own teacher who looks after that subject’s topics, progress and attendance.'},
];

function DoorCard({d,onPick}){
  const c=PALETTE[d.color];
  return <button type="button" onClick={()=>onPick(d.role)} data-testid={'door-'+d.role}
    className="card card-h p-6 text-left flex flex-col gap-3 focus-ring group" style={{borderColor:hexA(c,0.28)}}>
    <span className="w-12 h-12 rounded-2xl flex items-center justify-center" style={{background:hexA(c,0.16),color:c}}><Icon name={d.icon} size={22}/></span>
    <span className="font-display font-semibold text-lg">{d.title}</span>
    <span className="text-sm text-mut leading-relaxed flex-1">{d.body}</span>
    <span className="inline-flex items-center gap-1.5 text-sm font-semibold" style={{color:c}}>{d.cta}<Icon name="arrowR" size={14} className="transition-transform group-hover:translate-x-1"/></span>
  </button>;
}

function HeroPreview(){
  return <div className="relative max-w-md mx-auto lg:mx-0 w-full">
    <div className="card p-5 floaty">
      <div className="flex items-center justify-between mb-4"><div><div className="text-[11px] text-mut">City School · Grade 9-A</div><div className="font-display font-semibold">Physics</div></div><Chip color="cyan">Mr Ali</Chip></div>
      {[['Newton’s first law',true],['Friction and motion',true],['Work and energy',false]].map(([t,d])=>
        <div key={t} className="flex items-center gap-2.5 px-3 py-2.5 rounded-xl bg-surface2 border border-line mb-2 text-sm">
          <Icon name={d?'checkCircle':'bookOpen'} size={15} className={d?'text-mint':'text-mut'}/><span className="flex-1">{t}</span>{!d&&<Chip color="magenta" className="!text-[10px]">New</Chip>}</div>)}
      <div className="mt-3 rounded-xl p-3 text-xs" style={{background:hexA(PALETTE.violet,0.12),border:'1px solid '+hexA(PALETTE.violet,0.3)}}>
        <div className="font-semibold mb-1 flex items-center gap-1.5"><Icon name="wand" size={12}/>AI helper</div>
        <span className="text-mut">Energy is the ability to do work. When you push a box 2 m with 10 N, you do 20 J of work…</span></div>
    </div>
    <div className="card p-4 absolute -bottom-10 -left-6 w-52 hidden sm:block" style={{animation:'floaty 7s ease-in-out infinite',animationDelay:'-2s'}}>
      <div className="text-[11px] text-mut mb-1.5">Today’s attendance</div>
      <div className="flex gap-1.5"><Chip color="mint">28 P</Chip><Chip color="coral">2 A</Chip><Chip color="amber">1 L</Chip></div>
    </div>
  </div>;
}

function LandingPage(){
  const{nav,session,afterAuth,toast}=useApp();
  const[scrolled,setScrolled]=useState(false);const[faqOpen,setFaqOpen]=useState(0);const[demoBusy,setDemoBusy]=useState(false);
  const rootRef=useRef(null);
  useEffect(()=>{
    const scroller=rootRef.current;const onScroll=()=>setScrolled(scroller.scrollTop>40);
    scroller.addEventListener('scroll',onScroll,{passive:true});
    const io=new IntersectionObserver(es=>es.forEach(e=>{if(e.isIntersecting)e.target.classList.add('in');}),{root:scroller,threshold:0.15});
    scroller.querySelectorAll('.reveal').forEach(el=>io.observe(el));
    return()=>{scroller.removeEventListener('scroll',onScroll);io.disconnect();};
  },[]);
  const jump=(id)=>{const el=rootRef.current.querySelector('#'+id);el&&el.scrollIntoView({behavior:'smooth'});};
  const pick=(role)=>nav('/register',{role});
  const demo=async()=>{setDemoBusy(true);try{const sess=await createDemoSession();afterAuth(sess);toast('Student demo ready — explore freely.','success');}catch(ex){toast('Demo failed: '+ex.message,'error');}setDemoBusy(false);};
  return <div ref={rootRef} className="landing h-full overflow-y-auto overflow-x-hidden">
    <nav className={cls('fixed top-0 left-0 right-0 z-50 transition-all duration-300',scrolled?'border-b border-line':'')} style={{background:scrolled?'color-mix(in srgb, var(--bg) 88%, transparent)':'transparent',backdropFilter:scrolled?'blur(14px)':'none'}}>
      <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center gap-4">
        <button onClick={()=>rootRef.current.scrollTo({top:0,behavior:'smooth'})} className="focus-ring rounded-lg"><Logo light/></button>
        <div className="hidden md:flex items-center gap-6 ml-8 text-sm text-mut">
          {[['how','How it works'],['who','Who it’s for'],['privacy','Privacy'],['faq','FAQ']].map(([id,l])=>
            <button key={id} onClick={()=>jump(id)} className="navlink hover:text-ink transition-colors font-medium">{l}</button>)}</div>
        <div className="flex-1"/>
        {session?<Btn variant="p" size="sm" icon="dashboard" onClick={()=>nav('/app/dashboard')}>Open app</Btn>
        :<><button className="text-sm font-semibold text-mut hover:text-ink" onClick={()=>nav('/login')}>Sign in</button>
          <Btn variant="g" size="sm" icon="userPlus" onClick={()=>jump('who')}>Get started</Btn></>}
      </div>
    </nav>

    <header className="mesh grain relative pt-32 pb-24 overflow-hidden">
      <div className="blob w-[520px] h-[520px]" style={{background:hexA(PALETTE.violet,0.32),top:'-18%',left:'-12%'}}/>
      <div className="blob w-[420px] h-[420px]" style={{background:hexA(PALETTE.cyan,0.16),top:'25%',right:'-10%',animationDelay:'-7s'}}/>
      <div className="relative max-w-6xl mx-auto px-4 sm:px-6 grid lg:grid-cols-2 gap-12 items-center">
        <div className="text-center lg:text-left">
          <Chip color="cyan" className="mb-5"><Icon name="sparkles" size={11}/>Made for schools in Pakistan — works anywhere</Chip>
          <h1 className="font-display font-bold text-4xl sm:text-5xl lg:text-6xl leading-[1.08] tracking-tight mb-5">Every class, every student,<br/><span className="grad-text">one warm nest.</span></h1>
          <p className="text-base sm:text-lg text-mut max-w-xl mx-auto lg:mx-0 mb-8">Taleem Nest brings a school, its teachers and its students together: class and school codes, lessons topic by topic, attendance, and an AI study helper for every student.</p>
          <div className="flex flex-wrap gap-3 justify-center lg:justify-start">
            <Btn variant="g" size="lg" icon="arrowR" onClick={()=>jump('who')}>Choose how you’ll use it</Btn>
            <Btn variant="s" size="lg" icon="sparkles" loading={demoBusy} onClick={demo}>Try the student demo</Btn></div>
        </div>
        <HeroPreview/>
      </div>
    </header>

    <section id="who" className="reveal max-w-6xl mx-auto px-4 sm:px-6 py-20" style={{scrollMarginTop:72}}>
      <h2 className="font-display font-bold text-3xl sm:text-4xl text-center mb-3">Who are you?</h2>
      <p className="text-mut text-center mb-10">Pick one to create your account. You can always sign in later from the top bar.</p>
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-5">{DOORS.map(d=><DoorCard key={d.role} d={d} onPick={pick}/>)}</div>
    </section>

    <section id="how" className="reveal max-w-6xl mx-auto px-4 sm:px-6 py-16" style={{scrollMarginTop:72}}>
      <h2 className="font-display font-bold text-3xl sm:text-4xl text-center mb-10">How it works</h2>
      <div className="grid md:grid-cols-3 gap-5">{STEPS.map(s=><div key={s.n} className="card p-6">
        <span className="w-10 h-10 rounded-xl flex items-center justify-center font-display font-bold mb-4" style={{background:hexA(PALETTE.cyan,0.16),color:PALETTE.cyan}}>{s.n}</span>
        <h3 className="font-display font-semibold mb-2">{s.title}</h3><p className="text-sm text-mut leading-relaxed">{s.body}</p></div>)}</div>
      <div className="grid sm:grid-cols-3 gap-4 mt-8 text-sm">
        {[['key','Two school codes','One for teachers, one for students. Replace or switch them off any time.'],['userPlus','Add students your way','Class code, pick from the school list, or by email.'],['user','Several teachers per class','A class teacher plus a teacher for each subject.']].map(([i,t,b])=>
          <div key={t} className="flex gap-3 items-start p-4 rounded-2xl border border-line"><Icon name={i} size={18} className="text-violet mt-0.5 shrink-0"/><div><div className="font-semibold">{t}</div><div className="text-mut text-xs mt-0.5">{b}</div></div></div>)}</div>
    </section>

    <section id="privacy" className="reveal max-w-6xl mx-auto px-4 sm:px-6 py-16" style={{scrollMarginTop:72}}>
      <div className="card p-8 sm:p-10 mesh grain relative overflow-hidden">
        <h2 className="font-display font-bold text-3xl text-center mb-3 relative">Private by design</h2>
        <p className="text-mut text-center mb-8 relative">Everyone sees exactly what their job needs — no more.</p>
        <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-4 relative">{PRIVACY.map(p=><div key={p.title} className="rounded-2xl p-5 bg-surface border border-line">
          <Icon name={p.icon} size={20} className="text-cyan mb-3"/><div className="font-display font-semibold mb-1.5">{p.title}</div><p className="text-sm text-mut">{p.body}</p></div>)}</div>
      </div>
    </section>

    <section id="faq" className="reveal max-w-3xl mx-auto px-4 sm:px-6 py-20" style={{scrollMarginTop:72}}>
      <h2 className="font-display font-bold text-3xl sm:text-4xl text-center mb-10">Questions</h2>
      <div className="space-y-2.5">
        {FAQ.map((f,i)=><div key={i} className="card overflow-hidden">
          <button className="w-full flex items-center gap-3 px-5 py-4 text-left focus-ring" onClick={()=>setFaqOpen(faqOpen===i?-1:i)}>
            <span className="font-display font-semibold text-sm flex-1">{f.q}</span>
            <Icon name="chevD" size={16} className={cls('text-mut transition-transform duration-300',faqOpen===i&&'rotate-180')}/></button>
          <div className={cls('grid transition-all duration-300',faqOpen===i?'grid-rows-[1fr]':'grid-rows-[0fr]')}>
            <div className="overflow-hidden"><p className="px-5 pb-4 text-sm text-mut leading-relaxed">{f.a}</p></div></div>
        </div>)}
      </div>
    </section>

    <footer className="border-t border-line py-10">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 flex flex-wrap items-center gap-6 justify-between">
        <div><Logo/><p className="text-[11px] text-mut mt-2">Schools, teachers and students in one place.</p></div>
        <div className="flex gap-6 text-xs text-mut">
          <button className="hover:text-ink" onClick={()=>jump('how')}>How it works</button>
          <button className="hover:text-ink" onClick={()=>jump('faq')}>FAQ</button>
          <button className="hover:text-ink" onClick={()=>nav('/login')}>Sign in</button></div>
      </div>
    </footer>
  </div>;
}

export { LandingPage };
