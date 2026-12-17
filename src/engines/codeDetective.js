import React from 'react';

/* ================= CODE DETECTIVE ENGINE ================= */
function stripStringsComments(code,lang){
  const lines=code.split('\n');let inBlock=false,inTriple=false;
  return lines.map(line=>{
    let out='',i=0;
    while(i<line.length){
      const two=line.slice(i,i+2),three=line.slice(i,i+3);
      if(lang==='python'&&three==='"""'||lang==='python'&&three==="'''"){inTriple=!inTriple;i+=3;continue;}
      if(inTriple){i++;continue;}
      if(lang==='js'&&inBlock){if(two==='*/'){inBlock=false;i+=2;}else i++;continue;}
      if(lang==='js'&&two==='/*'){inBlock=true;i+=2;continue;}
      if(lang==='js'&&two==='//')break;
      if(lang==='python'&&line[i]==='#')break;
      if(line[i]==='"'||line[i]==="'"||line[i]==='`'){const q=line[i];i++;while(i<line.length&&line[i]!==q){if(line[i]==='\\')i++;i++;}i++;out+=' ';continue;}
      out+=line[i];i++;
    }
    return out;
  });
}
function analyzeCode(code,lang){
  if(!code.trim())return{error:'Paste some code first.'};
  const raw=code.split('\n'); const clean=stripStringsComments(code,lang);
  const findings=[]; const add=(line,sev,title,why,concept,fix,practice)=>findings.push({line,sev,title,why,concept,fix,practice});
  // bracket balance
  const stack=[];const pairs={')':'(',']':'[','}':'{'};
  clean.forEach((l,idx)=>{for(const ch of l){if('([{'.includes(ch))stack.push({ch,line:idx+1});else if(')]}'.includes(ch)){const top=stack.pop();if(!top||top.ch!==pairs[ch])add(idx+1,'error','Mismatched bracket','"'+ch+'" closes nothing that was open here.','Syntax / parsing','Match every opener with its closer; indent nested blocks to see pairs.','Write a function that checks whether a string of brackets is balanced using a stack.');}}});
  stack.forEach(s=>add(s.line,'error','Unclosed "'+s.ch+'"','This opener is never closed before the file ends.','Syntax / parsing','Add the matching "'+Object.keys(pairs).find(k=>pairs[k]===s.ch)+'".','Balance-check a snippet with 3 kinds of brackets.'));
  let depth=0;
  clean.forEach((l,idx)=>{
    const line=idx+1; const t=l.trim(); const startDepth=depth;
    for(const ch of l){if('([{'.includes(ch))depth++;else if(')]}'.includes(ch))depth--;}
    if(lang==='python'){
      if(startDepth===0&&/^(if|elif|else|for|while|def|class|try|except|finally|with)\b/.test(t)&&t&&!t.endsWith(':')&&!t.endsWith('\\')&&!t.endsWith(',')&&!/#/.test(l)){
        add(line,'error','Missing colon','Python compound statements must end with ":" — this '+t.split(/[\s(]/)[0]+' header does not.','Python block syntax','Append ":" to the header line.','Rewrite three headers (if / for / def) from memory with correct colons.');
      }
      if(/^\s*print\s+[^(=]/.test(l))add(line,'error','Python 2 print statement','print is a function in Python 3 — print x raises SyntaxError.','Functions vs statements','Use print(...) with parentheses.','Convert five py2 print statements to py3 calls.');
      if(/range\(\s*len\([^)]*\)\s*\+\s*1\s*\)/.test(l))add(line,'error','Off-by-one: range(len(x)+1)','Indices run 0…len−1. The +1 makes the last iteration index one past the end → IndexError.','Zero-based indexing','Use range(len(x)) — or better, iterate the items directly.','Fix and run a sum loop; then rewrite it with enumerate().');
      if(/def\s+\w+\([^)]*=\s*(\[\]|\{\})/.test(l))add(line,'warn','Mutable default argument','The default list/dict is created once and shared by every call — state leaks between calls.','Evaluation time of defaults','Default to None and create the container inside the function.','Predict, then test, two calls to def f(x, bag=[]).');
      if(/^(if|elif|while)\b/.test(t)&&/[^=!<>+\-*/%]=[^=]/.test(t.replace(/:=/g,''))&&!/==/.test(t.split('=')[0]+'='))
        add(line,'warn','Assignment inside condition?','A single "=" assigns; Python conditions need "==". (If you meant walrus, use ":=".)','Comparison vs assignment','Use == for equality tests.','Spot the difference: if x = 5 vs if x == 5.');
      if(/^\t+ /.test(l)||/^ +\t/.test(l))add(line,'warn','Mixed tabs and spaces','Python 3 forbids inconsistent indentation — TabError at runtime.','Indentation','Pick 4 spaces per level; configure your editor.','Re-indent a 10-line snippet consistently.');
    }else{
      if(/<=\s*\w+(\.\w+)*\.length\b/.test(l))add(line,'error','Off-by-one: i <= arr.length','Valid indices are 0…length−1. The final iteration reads arr[length] → undefined, poisoning sums with NaN.','Zero-based indexing','Use i < arr.length (or for…of).','Fix the loop, then rewrite it with reduce().');
      if(/\b(if|while)\s*\(/.test(l)&&/[^=!<>]=[^=]/.test(l.slice(l.indexOf('(')))&&!/[<>]=/.test(l))
        add(line,'error','Assignment in condition','"=" assigns and returns the value — the condition tests the assigned value, not a comparison. The block almost never behaves as intended.','Truthiness & assignment','Use === (or !==) to compare.','Trace if (x = 0) vs if (x === 0) for x = 5.');
      if(/[^=!<>]==[^=]/.test(l)||/[^=!<>]!=[^=]/.test(l))add(line,'warn','Loose equality','== coerces types ("5" == 5 is true) — a classic source of silent bugs.','Type coercion','Prefer === and !== unless coercion is deliberate.','List three pairs where == and === disagree.');
      const cm=t.match(/^const\s+(\w+)\s*=/);if(cm){const name=cm[1];clean.slice(idx+1).forEach((l2,j)=>{if(new RegExp('^\\s*'+name+'\\s*=[^=]').test(l2))add(idx+2+j,'error','Reassigning const "'+name+'"','const bindings cannot be reassigned — TypeError at runtime.','Bindings & mutability','Use let if the value must change.','Declare three values, choose const vs let deliberately.');});}
    }
  });
  findings.sort((a,b)=>a.line-b.line);
  return{findings,lines:raw.length,scope:'Local static rules: syntax, brackets, indexing, assignment-vs-comparison, defaults, coercion.'};
}
const MATH_EXAMPLE='Solve 2(x \u2212 3) = 10\n2x \u2212 6 = 10\n2x = 10 \u2212 6\n2x = 4\nx = 2';
const PY_EXAMPLE='def average(nums):\n    total = 0\n    for i in range(len(nums) + 1):\n        total += nums[i]\n    return total / len(nums)\n\nprint average([2, 4, 6])';
const JS_EXAMPLE='const scores = [88, 92, 79];\nlet total = 0;\nfor (let i = 0; i <= scores.length; i++) {\n  total += scores[i];\n}\nif (total = 0) {\n  console.log("No scores");\n}\nconsole.log(total / scores.length);';

export { JS_EXAMPLE, MATH_EXAMPLE, PY_EXAMPLE, analyzeCode, stripStringsComments };
