/* Class / year / semester depends on what the student studies: Class 9, Year 1, Semester 3. */
const PROGRAMMES=['School (Grades 1–10)','Intermediate (FA / FSc / ICS / I.Com)','O / A Levels','BS / University','Other'];
const LEVELS={
  'School (Grades 1–10)':{word:'Class',min:1,max:10,start:1},
  'Intermediate (FA / FSc / ICS / I.Com)':{word:'Year',min:1,max:2,start:1},
  'O / A Levels':{word:'Class',min:9,max:13,start:9},
  'BS / University':{word:'Semester',min:1,max:12,start:1},
};
const FALLBACK={word:'Class / semester',min:1,max:12,start:1};
const levelOf=(degree)=>LEVELS[degree]||(/^(BS|BBA|MS|BE|BSc|MSc)/i.test(degree||'')?LEVELS['BS / University']:FALLBACK);
const levelText=(degree,n)=>{if(!n)return '';const l=levelOf(degree);return (l.word==='Class / semester'?'Level':l.word)+' '+n;};
const clampLevel=(degree,n)=>{const l=levelOf(degree);return Math.min(l.max,Math.max(l.min,parseInt(n)||l.start));};
export { LEVELS, PROGRAMMES, clampLevel, levelOf, levelText };
