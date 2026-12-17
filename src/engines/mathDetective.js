import React from 'react';
import { fmtNum } from '../lib/utils.js';

/* ================= MATH DETECTIVE ENGINE ================= */
function mathNormalize(s){return s.replace(/\u2212/g,'-').replace(/\u00d7/g,'*').replace(/\u00f7/g,'/').replace(/\u00b2/g,'^2').replace(/\u00b3/g,'^3').replace(/\u2074/g,'^4').replace(/\u2075/g,'^5').replace(/\u2077/g,'^7').replace(/\u221a/g,'sqrt');}
function tokenizeMath(src){
  const s=mathNormalize(src).replace(/\s+/g,''); const toks=[]; let i=0;
  while(i<s.length){
    const rest=s.slice(i); let m;
    if((m=rest.match(/^sqrt/))){toks.push('sqrt');i+=4;}
    else if((m=rest.match(/^\d+\.?\d*|^\.\d+/))){toks.push({num:parseFloat(m[0])});i+=m[0].length;}
    else if(rest[0]==='x'||rest[0]==='X'){toks.push('x');i++;}
    else if('+-*/^()'.includes(rest[0])){toks.push(rest[0]);i++;}
    else throw new Error('Unexpected character "'+rest[0]+'"');
  }
  return toks;
}
function parseMath(toks){
  let p=0; const peek=()=>toks[p]; const eat=(t)=>{if(toks[p]!==t)throw new Error('Expected '+t);p++;};
  function primary(){
    const t=peek();
    if(t&&t.num!==undefined){p++;return{type:'num',v:t.num};}
    if(t==='x'){p++;return{type:'x'};}
    if(t==='('){p++;const e=expr();eat(')');return e;}
    if(t==='sqrt'){p++;const arg=primary();return{type:'sqrt',arg};}
    throw new Error('Unexpected token in expression');
  }
  function power(){const b=primary();if(peek()==='^'){p++;const e=unary();return{type:'pow',b,e};}return b;}
  function unary(){if(peek()==='-'){p++;return{type:'neg',a:unary()};}if(peek()==='+'){p++;return unary();}return power();}
  function term(){let a=unary();while(true){const t=peek();
    if(t==='*'||t==='/'){p++;a={type:t==='*'?'mul':'div',a,b:unary()};}
    else if(t==='x'||t==='('||t==='sqrt'||(t&&t.num!==undefined)){a={type:'mul',a,b:unary()};}
    else break;}return a;}
  function expr(){let a=term();while(peek()==='+'||peek()==='-'){const op=toks[p];p++;a={type:op==='+'?'add':'sub',a,b:term()};}return a;}
  const ast=expr(); if(p<toks.length)throw new Error('Trailing tokens'); return ast;
}
function evalAst(n,x){
  switch(n.type){case'num':return n.v;case'x':return x;case'add':return evalAst(n.a,x)+evalAst(n.b,x);case'sub':return evalAst(n.a,x)-evalAst(n.b,x);
  case'mul':return evalAst(n.a,x)*evalAst(n.b,x);case'div':return evalAst(n.a,x)/evalAst(n.b,x);case'pow':return Math.pow(evalAst(n.b,x),evalAst(n.e,x));
  case'neg':return -evalAst(n.a,x);case'sqrt':return Math.sqrt(evalAst(n.arg,x));}
}
function parseEquationLine(line){
  let s=line.replace(/^step\s*\d+\s*[:.)-]?\s*/i,'').replace(/[\u2192]|=>/g,'|');
  if(s.includes('|'))s=s.split('|').pop();
  s=s.replace(/[.;]\s*$/,'').trim(); if(!s)return null;
  const parts=s.split('=');
  try{
    if(parts.length===2){const L=parseMath(tokenizeMath(parts[0])),R=parseMath(tokenizeMath(parts[1]));
      return{kind:'eq',raw:s,L,R,f:(x)=>evalAst(L,x)-evalAst(R,x),lhs:(x)=>evalAst(L,x),lhsSrc:mathNormalize(parts[0]).replace(/\s+/g,'')};}
    if(parts.length===1){const A=parseMath(tokenizeMath(s));return{kind:'expr',raw:s,f:(x)=>evalAst(A,x)};}
    return{kind:'multi',raw:s};
  }catch(e){return{kind:'unparsed',raw:s,err:e.message};}
}
function analyzeMath(text){
  const lines=text.split('\n').map(l=>l.trim()).filter(Boolean);
  if(lines.length<2)return{error:'Paste at least two lines: the original equation and your steps.'};
  const parsed=lines.map(parseEquationLine);
  const first=parsed.find(p=>p&&p.kind==='eq');
  const steps=[]; let root=null,mode=null,expected=null,wrongIdx=-1;
  if(first){
    const f0=first.f(0),f1=first.f(1); const a=f1-f0;
    if(Math.abs(a)>1e-9){root=-f0/a; if(Math.abs(first.f(root))<1e-6){mode='linear';}}
  }
  if(mode!=='linear'){const firstExpr=parsed.find(p=>p&&p.kind==='expr');
    if(firstExpr&&!/x/i.test(firstExpr.raw)){mode='numeric';expected=firstExpr.f(0);}
    else if(!first)return{error:'The local engine reads linear equations in x (like 2(x\u22123)=10) or numeric simplification chains. Ask the AI Study Assistant for general algebra.'};
    else return{error:'Could not read a solvable linear equation from the first steps. Check the syntax, or ask the AI Study Assistant for deeper analysis.'};}
  parsed.forEach((p,i)=>{
    let status='ok',detail='';
    if(!p){status='skip';}
    else if(p.kind==='unparsed'){status='skip';detail='Not machine-readable — skipped by the local checker.';}
    else if(p.kind==='multi'){status='skip';detail='Multiple equals signs — skipped.';}
    else if(mode==='linear'){
      if(p.kind==='eq'){const v=p.f(root); if(Math.abs(v)>1e-6*Math.max(1,Math.abs(p.lhs(root)))){status='wrong';detail='Fails when the verified solution x = '+fmtNum(root)+' is substituted (left \u2212 right = '+fmtNum(v)+').';}else detail='Holds for x = '+fmtNum(root)+'.';}
      else{status='note';detail='Expression line — not an equation; not checked against x.';}
    }else{
      if(p.kind==='expr'){const v=p.f(0); if(expected===null){expected=v;detail='Starting value '+fmtNum(v)+'.';}
        else if(Math.abs(v-expected)>1e-6){status='wrong';detail='Evaluates to '+fmtNum(v)+' but the chain requires '+fmtNum(expected)+'.';}
        else detail='= '+fmtNum(v)+' \u2713';}
      else{status='note';detail='Equation inside a numeric chain — skipped.';}
    }
    if(status==='wrong'&&wrongIdx<0)wrongIdx=i;
    steps.push({line:i+1,raw:lines[i],status,detail});
  });
  if(wrongIdx<0){
    return{ok:true,mode,root,steps,summary:mode==='linear'?'Every step is consistent with x = '+fmtNum(root)+'. Verified by substitution.':'Every simplification checks out numerically.'};
  }
  const w=parsed[wrongIdx],prev=parsed[wrongIdx-1];
  let concept='Equation balance',hint='Substitute the verified solution into this step — both sides should match. Which operation broke the balance?',why='This is the first step that no longer holds for the true solution.';
  const prevRaw=prev?prev.raw:'',wRaw=w.raw;
  if(/\(/.test(prevRaw)&&!/\(/.test(wRaw)){concept='Distribution';hint='Multiply the outside number by EVERY term inside the brackets before moving on.';why='The bracket was expanded incorrectly (or skipped) — a\u00b7(b+c) must become a\u00b7b + a\u00b7c.';}
  else if(/[-\u2212]\s*\d/.test(prevRaw)&&/=\s*.*[-\u2212]\s*\d/.test(wRaw)){concept='Transposition sign';hint='When a term crosses the equals sign, its sign flips. What happens to a negative constant when it moves across?';why='A term was moved across the equals sign without flipping its sign, breaking the balance.';}
  else if(/\//.test(wRaw)){concept='Dividing both sides';hint='Divide EVERY term on both sides by the same number — not just one term.';why='The division step changed the balance — every term must be divided equally.';}
  const corrected=[];
  if(mode==='linear'&&w.kind==='eq'){
    const v=w.lhs(root); const b0=w.lhs(0),a2=w.lhs(1)-b0;
    corrected.push(w.lhsSrc+' = '+fmtNum(v));
    if(Math.abs(b0)<1e-9&&Math.abs(a2)>1e-9&&Math.abs(a2-1)>1e-9)corrected.push('x = '+fmtNum(v/a2));
    else if(Math.abs(a2-1)<1e-9&&Math.abs(b0)<1e-9)corrected.push('x = '+fmtNum(v));
  }else if(mode==='numeric'&&w.kind==='expr'){corrected.push(w.raw.split('=')[0]+' = '+fmtNum(expected));}
  return{ok:false,mode,root,steps,wrongLine:steps[wrongIdx].line,concept,hint,why,corrected,summary:'First wrong step found at line '+steps[wrongIdx].line+'.'};
}
function genPractice(){
  const a=2+Math.floor(Math.random()*5),r=2+Math.floor(Math.random()*8),b=(Math.random()<0.5?-1:1)*(1+Math.floor(Math.random()*8));
  const c=a*(r+b); const sgn=b<0?'\u2212':'+';const ab=Math.abs(b);
  return{problem:a+'(x '+sgn+' '+ab+') = '+c,answer:r,steps:[a+'(x '+sgn+' '+ab+') = '+c,a+'x '+(a*b<0?'\u2212':'+')+' '+Math.abs(a*b)+' = '+c,a+'x = '+fmtNum(c-a*b),'x = '+r]};
}

export { analyzeMath, evalAst, genPractice, mathNormalize, parseEquationLine, parseMath, tokenizeMath };
