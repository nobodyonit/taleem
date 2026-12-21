import React from 'react';

/* ================= CODE DETECTIVE ENGINE ================= */
const CSTYLE=(lang)=>lang==='js'||lang==='cpp'||lang==='java';
function stripStringsComments(code,lang){
  const lines=code.split('\n');let inBlock=false,inTriple=false;
  return lines.map(line=>{
    let out='',i=0;
    while(i<line.length){
      const two=line.slice(i,i+2),three=line.slice(i,i+3);
      if(lang==='python'&&three==='"""'||lang==='python'&&three==="'''"){inTriple=!inTriple;i+=3;continue;}
      if(inTriple){i++;continue;}
      if((CSTYLE(lang)||lang==='sql')&&inBlock){if(two==='*/'){inBlock=false;i+=2;}else i++;continue;}
      if((CSTYLE(lang)||lang==='sql')&&two==='/*'){inBlock=true;i+=2;continue;}
      if(CSTYLE(lang)&&two==='//')break;
      if(lang==='sql'&&two==='--')break;
      if(lang==='python'&&line[i]==='#')break;
      if(line[i]==='"'||line[i]==="'"||(line[i]==='`'&&lang!=='sql'&&lang!=='cpp'&&lang!=='java')){const q=line[i];i++;while(i<line.length&&line[i]!==q){if(line[i]==='\\')i++;i++;}i++;out+=' ';continue;}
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

  // ---------- C++ / Java ----------
  const CTRL=/^(if|for|while|else|do|switch|try|catch|finally|class|struct|enum|namespace|template|public|private|protected|case|default|return\s*;?$|@|#)/;
  const intNames=new Set();
  if(lang==='cpp'||lang==='java')clean.forEach(l=>{const m=l.match(/\b(?:int|long|short)\s+([A-Za-z_]\w*(?:\s*(?:=[^,;]*)?,\s*[A-Za-z_]\w*)*)/g);(m||[]).forEach(d=>d.replace(/^(?:int|long|short)\s+/,'').split(',').forEach(v=>{const n=v.trim().match(/^[A-Za-z_]\w*/);if(n)intNames.add(n[0]);}));});
  const arrSizes={};
  if(lang==='cpp'||lang==='java')clean.forEach((l,i)=>{let m;const re1=/\b\w+\s+(\w+)\s*\[\s*(\d+)\s*\]\s*(=|;)/g;while((m=re1.exec(l)))arrSizes[m[1]]=+m[2];const re2=/\b(\w+)\s*=\s*new\s+\w+\s*\[\s*(\d+)\s*\]/g;while((m=re2.exec(l)))arrSizes[m[1]]=+m[2];});
  const pdStart=[];{let pd=0;clean.forEach((l,i)=>{pdStart[i]=pd;for(const ch of l){if(ch==='('||ch==='[')pd++;else if(ch===')'||ch===']')pd=Math.max(0,pd-1);}});}
  function cLine(l,line,t,startDepth,idx){
    if(!t)return;
    // missing semicolon
    if(pdStart[idx]===0&&!CTRL.test(t)&&!/[;{}:,(]$/.test(t)&&!/^[)}\]]/.test(t)&&!/[+\-*/%&|^=<>?!.]$/.test(t)&&!/^(import|package)\b/.test(t)){
      let nx=idx+1;while(nx<clean.length&&!clean[nx].trim())nx++;
      const nt=nx<clean.length?clean[nx].trim():'';
      const isFnHeader=/\)\s*(const|override|noexcept|final)?\s*$/.test(t)&&/^\{/.test(nt);
      const contLine=/^[.+\-*/%&|^=<>?:,)\]]/.test(nt);
      if(!isFnHeader&&!contLine)add(line,'error','Missing semicolon',(lang==='cpp'?'C++':'Java')+' statements end with ";". This line does not, so the compiler reports an error on this line or the next.','Statement termination','Add ";" at the end of the line.','Compile a 5-line program, remove one ";", and read the exact compiler message.');
    }
    // assignment inside a condition
    if(/\b(if|while)\s*\(/.test(l)){const cond=l.slice(l.indexOf('('));if(/[^=!<>]=[^=]/.test(cond)&&!/[<>!=]=/.test(cond.replace(/[^=!<>]=[^=]/,'')))
      add(line,'error','Assignment in condition','"=" assigns a value; "==" compares. if (x = 5) always assigns 5 and is true — the check never does what you meant.','Comparison vs assignment','Use == to compare.','Trace if (x = 0) vs if (x == 0) for x = 5.');}
    // off-by-one
    if(/<=\s*\w+(\.\w+)*\.(size|length)\s*\(\s*\)/.test(l)||(/<=\s*\w+\.length\b(?!\s*\()/.test(l)&&lang==='java'))
      add(line,'error','Off-by-one: i <= size','Valid indices run 0…size−1. With <= the last pass reads one past the end'+(lang==='cpp'?' (undefined behaviour in C++).':' (ArrayIndexOutOfBoundsException).'),'Zero-based indexing','Use i < size.','Fix the loop; then rewrite it as a range-based for / for-each loop.');
    { const lm=l.match(/\bfor\s*\([^;]*;\s*\w+\s*<=\s*(\d+)\s*;/);if(lm&&Object.values(arrSizes).includes(+lm[1]))add(line,'error','Off-by-one: loop runs to '+lm[1]+' on a size-'+lm[1]+' array','The array has indices 0…'+(+lm[1]-1)+'. With <= '+lm[1]+' the last pass touches index '+lm[1]+', one past the end.','Zero-based indexing','Use i < '+lm[1]+'.','Fix the loop; then loop with a range-based for / for-each.'); }
    // access beyond a fixed-size array
    Object.keys(arrSizes).forEach(n=>{const re=new RegExp('\\b'+n+'\\s*\\[\\s*(\\d+)\\s*\\]','g');let m;while((m=re.exec(l))){if(+m[1]>=arrSizes[n]&&!new RegExp('\\b\\w+\\s+'+n+'\\s*\\[').test(l)&&!new RegExp('=\\s*new\\s+\\w+\\s*\\[\\s*'+m[1]).test(l))add(line,'error','Index '+m[1]+' is outside '+n+'['+arrSizes[n]+']','An array of size '+arrSizes[n]+' has indices 0…'+(arrSizes[n]-1)+'. Index '+m[1]+' is past the end.','Array bounds','Use an index below '+arrSizes[n]+' (or make the array bigger).','Declare int a[3] and list which of a[0]..a[3] are valid.');}});
    // empty body after control statement
    if(/^(for|while|if)\s*\(.*\)\s*;\s*$/.test(t))add(line,'warn','Empty statement after '+t.split(/[\s(]/)[0],'The ";" right after the ")" ends the statement, so the loop/if has an empty body. The block below it always runs once.','Statement vs block','Remove the ";" after the ")".','Predict the output of for (i=0;i<3;i++); cout<<i; then run it.');
    // integer division stored in a decimal
    const dm=t.match(/\b(?:double|float)\s+\w+\s*=\s*(\w+)\s*\/\s*(\w+)\s*;/);
    const isInt=(x)=>intNames.has(x)||/^\d+$/.test(x);
    if(dm&&isInt(dm[1])&&isInt(dm[2])&&(intNames.has(dm[1])||intNames.has(dm[2])))add(line,'warn','Integer division','Both '+dm[1]+' and '+dm[2]+' are whole numbers, so the division drops the decimals before it is stored in the double/float (7/2 gives 3, not 3.5).','Integer vs floating-point division','Cast one side: (double)'+dm[1]+' / '+dm[2]+'.','Print 7/2 and 7/2.0 and explain both results.');
    // Java: comparing strings with ==
    if(lang==='java'&&(/==\s*"/.test(raw[idx])||/"\s*(==|!=)/.test(raw[idx])))add(line,'error','Strings compared with ==','In Java, == compares object references, not text. Two equal strings can still give false.','Reference vs value equality','Use a.equals(b) (or "text".equals(a)).','Test new String("hi") == "hi" and .equals and explain the difference.');
    // Java main signature
    if(lang==='java'&&/public\s+static\s+void\s+main\s*\(/.test(l)&&!/String/.test(l))add(line,'error','main has the wrong signature','Java starts a program at public static void main(String[] args). Without String[] args the JVM cannot find the entry point.','Program entry point','Write public static void main(String[] args).','Write Hello World from memory with the exact main line.');
  }
  function cWhole(){
    const all=clean.join('\n');
    if(lang==='cpp'){
      const std=/using\s+namespace\s+std/.test(all);
      clean.forEach((l,i)=>{
        if(!std){const m=l.match(/(?<!std::)\b(cout|cin|endl|cerr|string|vector|map|set)\b(?!\s*[(=;]\s*$)/);
          if(m&&/(?<![\w:.])(cout|cin|endl|cerr)\b/.test(l)&&!/std::(cout|cin|endl|cerr)/.test(l.replace(/(?<!std::)\b(cout|cin|endl|cerr)\b/,'$&')))
            {if(/(?<!std::)\b(cout|cin|endl|cerr)\b/.test(l)&&!add._cppstd){add._cppstd=true;add(i+1,'error','"'+m[1]+'" needs std::','Without "using namespace std;", names such as cout, cin and endl live in std and must be written std::cout. The compiler says "was not declared in this scope".','Namespaces','Write std::cout, or add using namespace std; after the includes.','Compile hello world with and without using namespace std;.');}}}
      });
      delete add._cppstd;
      if(/\b(cout|cin|cerr|endl)\b/.test(all)&&!/#\s*include\s*<(iostream|bits\/stdc\+\+\.h)>/.test(all))add(1,'error','Missing #include <iostream>','cout / cin come from the <iostream> header. Without the include the program does not compile.','Header files','Add #include <iostream> at the top.','List the header for cout, vector, string, cmath.');
      if(/\bvector\s*</.test(all)&&!/#\s*include\s*<(vector|bits\/stdc\+\+\.h)>/.test(all))add(1,'error','Missing #include <vector>','vector is declared in <vector>.','Header files','Add #include <vector>.','Write a program that fills a vector and prints it.');
      const nw=(all.match(/\bnew\b/g)||[]).length,dl=(all.match(/\bdelete\b/g)||[]).length;
      if(nw>dl&&!/unique_ptr|shared_ptr|make_unique|make_shared/.test(all)){const ln=clean.findIndex(l=>/\bnew\b/.test(l))+1;add(ln,'warn','Possible memory leak','"new" allocates memory that stays until you "delete" it. There are '+nw+' new and '+dl+' delete in this code.','Manual memory management','Call delete / delete[] when done, or use std::unique_ptr or a vector.','Draw who owns each new on paper and where it is freed.');}
      if(/\bmain\s*\(/.test(all)===false&&/\b(cout|cin)\b/.test(all)===true&&clean.length>2){/* a fragment is fine */}
    }
    if(lang==='java'){
      const need=[['Scanner','java.util'],['ArrayList','java.util'],['List','java.util'],['HashMap','java.util'],['Map','java.util'],['Arrays','java.util'],['Random','java.util']];
      need.forEach(([cls,pkg])=>{const used=new RegExp('(?<![\\w.])'+cls+'\\b\\s*(<|\\w+\\s*=|\\()').test(all)||new RegExp('new\\s+'+cls+'\\b').test(all)||new RegExp('\\b'+cls+'\\.\\w+\\(').test(all)&&cls==='Arrays';
        if(used&&!new RegExp('import\\s+'+pkg.replace('.','\\.')+'\\.(\\*|'+cls+')\\s*;').test(clean.join('\n').replace(/\n/g,' '))&&!new RegExp('import\\s+'+pkg.replace('.','\\.')+'\\.\\*').test(raw.join('\n'))&&!new RegExp('import\\s+'+pkg.replace('.','\\.')+'\\.'+cls).test(raw.join('\n'))){const ln=clean.findIndex(l=>new RegExp('\\b'+cls+'\\b').test(l))+1;add(ln||1,'error','Missing import for '+cls,cls+' lives in '+pkg+'. Without "import '+pkg+'.'+cls+';" the compiler says "cannot find symbol".','Imports and packages','Add import '+pkg+'.'+cls+'; at the top of the file.','Write the import line for Scanner and ArrayList from memory.');}});
    }
  }
  // ---------- SQL ----------
  function sqlRules(){
    const text=clean.join('\n');const lineOf=(ix)=>text.slice(0,ix).split('\n').length;
    let pos=0;const stmts=[];text.split(';').forEach((part,k,arr)=>{const lead=part.length-part.trimStart().length;if(part.trim())stmts.push({sql:part,start:pos+lead,ended:k<arr.length-1});pos+=part.length+1;});
    if(stmts.length>1){const last=stmts[stmts.length-1];if(!last.ended)add(lineOf(last.start),'warn','Statement not ended with ";"','When a script has several statements, each one must end with ";" or the last one may not run.','Statement terminators','Add ";" at the end.','Write two statements and run them together.');}
    stmts.forEach(st=>{
      const q=st.sql.replace(/\s+/g,' ').trim();const U=q.toUpperCase();const ln=lineOf(st.start);const kw=(w)=>{const m=new RegExp('\\b'+w+'\\b','i').exec(st.sql);return m?lineOf(st.start+m.index):ln;};
      let m;
      if((m=/(=|<>|!=)\s*NULL\b/i.exec(q)))add(kw('NULL'),'error','Comparing to NULL with '+m[1].trim(),'NULL means "unknown", so = NULL and != NULL are never true. The query silently returns no rows.','Three-valued logic (NULL)','Use IS NULL or IS NOT NULL.','Run WHERE x = NULL and WHERE x IS NULL on a table that has a NULL and compare.');
      if(/^DELETE\b/.test(U)&&!/\bWHERE\b/.test(U))add(ln,'error','DELETE without WHERE','Without WHERE this deletes EVERY row in the table.','Safe data changes','Add WHERE with the condition for the rows to remove; test it with SELECT first.','Write the SELECT that shows which rows a DELETE would remove.');
      if(/^UPDATE\b/.test(U)&&!/\bWHERE\b/.test(U))add(ln,'error','UPDATE without WHERE','Without WHERE this changes EVERY row in the table.','Safe data changes','Add WHERE with the condition for the rows to change.','Update one student\'s marks without touching the others.');
      if(/^SELECT\b/.test(U)){
        const fromIx=U.search(/\bFROM\b/);const sel=fromIx>0?q.slice(6,fromIx):q.slice(6);
        const hasAgg=/\b(COUNT|SUM|AVG|MIN|MAX)\s*\(/i.test(sel);
        const items=sel.replace(/\([^()]*\)/g,'()').split(',').map(x=>x.trim()).filter(Boolean);
        const plain=items.filter(x=>!/\b(COUNT|SUM|AVG|MIN|MAX)\s*\(/i.test(x)&&!/^\*$/.test(x)&&!/\bOVER\b/i.test(x)&&!/^[\d'".]+$/.test(x));
        if(hasAgg&&plain.length&&!/\bGROUP\s+BY\b/.test(U))add(kw('SELECT'),'error','Column next to an aggregate needs GROUP BY','Mixing '+plain[0].split(/\s+/)[0]+' with COUNT/SUM/AVG/MIN/MAX requires GROUP BY on the plain columns; most databases reject it, and MySQL may return a random row.','Aggregation and grouping','Add GROUP BY '+plain.map(x=>x.split(/\s+AS\s+/i)[0]).join(', ')+'.','For a students table, write "how many students per class".');
        const wh=(()=>{const i=q.search(/\bWHERE\b/i);if(i<0)return'';const r=q.slice(i+5);const j=r.search(/\b(GROUP\s+BY|HAVING|ORDER\s+BY|LIMIT)\b/i);return(j<0?r:r.slice(0,j)).replace(/\(\s*SELECT\b[^()]*(\([^()]*\)[^()]*)*\)/gi,'(...)');})();
        if(/\b(COUNT|SUM|AVG|MIN|MAX)\s*\(/i.test(wh))add(kw('WHERE'),'error','Aggregate inside WHERE','WHERE filters rows BEFORE grouping, so it cannot use COUNT/SUM/AVG. SQL reports "aggregate functions are not allowed in WHERE".','WHERE vs HAVING','Move that condition into HAVING (after GROUP BY).','Write "classes with more than 30 students" using HAVING.');
        if(/\bHAVING\b/.test(U)&&!/\bGROUP\s+BY\b/.test(U)&&!hasAgg)add(kw('HAVING'),'warn','HAVING without GROUP BY','HAVING filters groups. With no GROUP BY (and no aggregate) it behaves like a WHERE and confuses readers.','WHERE vs HAVING','Use WHERE for plain row filters.','Rewrite the query using WHERE.');
        const order=['SELECT','FROM','WHERE','GROUP BY','HAVING','ORDER BY','LIMIT'];let lastIx=-1,lastKw='';
        for(const k of order){const re=new RegExp('(?<![\\w])'+k.replace(' ','\\s+')+'(?![\\w])','i');const mm=re.exec(q);if(!mm)continue;if(mm.index<lastIx){add(kw(k.split(' ')[0]),'error','Clauses in the wrong order',k+' must come after '+lastKw+'. SQL requires SELECT, FROM, WHERE, GROUP BY, HAVING, ORDER BY, LIMIT in that order.','Clause order','Reorder the clauses.','Write all seven clauses in order from memory.');break;}lastIx=mm.index;lastKw=k;}
        if(/\bJOIN\b/i.test(q)){const joins=q.split(/\bJOIN\b/i).slice(1);joins.forEach((seg,i)=>{const pre=q.split(/\bJOIN\b/i)[i].trim().split(' ').slice(-1)[0].toUpperCase();const head=seg.split(/\b(INNER|LEFT|RIGHT|FULL|CROSS|NATURAL|WHERE|GROUP|ORDER|HAVING|LIMIT)\b/i)[0];if(pre==='CROSS'||pre==='NATURAL')return;if(!/\b(ON|USING)\b/i.test(seg.split(/\b(WHERE|GROUP|ORDER|HAVING|LIMIT)\b/i)[0].split(/\bJOIN\b/i)[0]))add(kw('JOIN'),'error','JOIN without ON','A JOIN needs a condition (ON a.id = b.a_id). Without it every row pairs with every row — a huge, wrong result (or a syntax error).','Joins','Add ON table1.key = table2.key.','Join students to classes on class_id.');});}
        else if(/\bFROM\s+\w+(\s+\w+)?\s*,\s*\w+/i.test(q)&&!/\bWHERE\b/i.test(q))add(kw('FROM'),'warn','Tables listed with a comma and no WHERE','Listing two tables in FROM without a WHERE pairs every row with every row (a cartesian product).','Joins','Use JOIN ... ON, or add a WHERE linking the tables.','Count the rows of 3×4 tables joined with no condition.');
        if(/\bLIKE\s+'[^%_]*'/i.test(st.sql))add(kw('LIKE'),'warn','LIKE without a wildcard','LIKE with no % or _ behaves exactly like =. You probably meant a pattern such as \'%ali%\'.','Pattern matching','Add % where any text may appear.','Write the query for names that start with A.');
        if(/^\s*SELECT\s+\*/i.test(st.sql))add(kw('SELECT'),'warn','SELECT *','SELECT * returns every column, which is slow and breaks code when the table changes.','Explicit column lists','List only the columns you need.','Rewrite a SELECT * query with three named columns.');
      }
    });
  }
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
    }else if(lang==='js'){
      if(/<=\s*\w+(\.\w+)*\.length\b/.test(l))add(line,'error','Off-by-one: i <= arr.length','Valid indices are 0…length−1. The final iteration reads arr[length] → undefined, poisoning sums with NaN.','Zero-based indexing','Use i < arr.length (or for…of).','Fix the loop, then rewrite it with reduce().');
      if(/\b(if|while)\s*\(/.test(l)&&/[^=!<>]=[^=]/.test(l.slice(l.indexOf('(')))&&!/[<>]=/.test(l))
        add(line,'error','Assignment in condition','"=" assigns and returns the value — the condition tests the assigned value, not a comparison. The block almost never behaves as intended.','Truthiness & assignment','Use === (or !==) to compare.','Trace if (x = 0) vs if (x === 0) for x = 5.');
      if(/[^=!<>]==[^=]/.test(l)||/[^=!<>]!=[^=]/.test(l))add(line,'warn','Loose equality','== coerces types ("5" == 5 is true) — a classic source of silent bugs.','Type coercion','Prefer === and !== unless coercion is deliberate.','List three pairs where == and === disagree.');
      const cm=t.match(/^const\s+(\w+)\s*=/);if(cm){const name=cm[1];clean.slice(idx+1).forEach((l2,j)=>{if(new RegExp('^\\s*'+name+'\\s*=[^=]').test(l2))add(idx+2+j,'error','Reassigning const "'+name+'"','const bindings cannot be reassigned — TypeError at runtime.','Bindings & mutability','Use let if the value must change.','Declare three values, choose const vs let deliberately.');});}
    }else if(lang==='cpp'||lang==='java'){
      cLine(l,line,t,startDepth,idx);
    }
  });
  if(lang==='cpp'||lang==='java')cWhole();
  if(lang==='sql')sqlRules();
  findings.sort((a,b)=>a.line-b.line);
  const SCOPES={python:'Local static rules: syntax, brackets, indexing, assignment-vs-comparison, defaults, indentation.',js:'Local static rules: syntax, brackets, indexing, assignment-vs-comparison, const, coercion.',cpp:'Local static rules: brackets, missing semicolons, assignment-vs-comparison, off-by-one, array bounds, missing std:: / includes, integer division, leaks.',java:'Local static rules: brackets, missing semicolons, assignment-vs-comparison, off-by-one, array bounds, missing imports, String ==, integer division.',sql:'Local static rules: brackets, = NULL, missing WHERE on UPDATE/DELETE, aggregates without GROUP BY, WHERE vs HAVING, JOIN without ON, clause order.'};
  return{findings,lines:raw.length,scope:SCOPES[lang]||SCOPES.python,lang};
}
const MATH_EXAMPLE='Solve 2(x \u2212 3) = 10\n2x \u2212 6 = 10\n2x = 10 \u2212 6\n2x = 4\nx = 2';
const PY_EXAMPLE='def average(nums):\n    total = 0\n    for i in range(len(nums) + 1):\n        total += nums[i]\n    return total / len(nums)\n\nprint average([2, 4, 6])';
const JS_EXAMPLE='const scores = [88, 92, 79];\nlet total = 0;\nfor (let i = 0; i <= scores.length; i++) {\n  total += scores[i];\n}\nif (total = 0) {\n  console.log("No scores");\n}\nconsole.log(total / scores.length);';

const CPP_EXAMPLE='#include <iostream>\nusing namespace std;\n\nint main() {\n    int marks[3] = {80, 90, 70};\n    int total = 0;\n    for (int i = 0; i <= 3; i++) {\n        total += marks[i]\n    }\n    double avg = total / 3;\n    if (avg = 80) cout << "Pass" << endl;\n    return 0;\n}';
const JAVA_EXAMPLE='public class Main {\n    public static void main(String[] args) {\n        Scanner sc = new Scanner(System.in);\n        String name = sc.next();\n        int[] marks = new int[3];\n        marks[3] = 50;\n        if (name == "Ali") {\n            System.out.println("Hi Ali")\n        }\n    }\n}';
const SQL_EXAMPLE="SELECT class, COUNT(*)\nFROM students\nWHERE marks = NULL;\n\nDELETE FROM students;\n\nSELECT name FROM students s JOIN classes c WHERE COUNT(s.id) > 3;";
export { CPP_EXAMPLE, JAVA_EXAMPLE, SQL_EXAMPLE, JS_EXAMPLE, MATH_EXAMPLE, PY_EXAMPLE, analyzeCode, stripStringsComments };
