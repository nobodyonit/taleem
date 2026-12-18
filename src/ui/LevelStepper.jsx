import React from 'react';
import { clampLevel, levelOf } from '../lib/levels.js';
import { Btn, Field } from './primitives.jsx';

/* "Which class?" for school students, "Which year?" for intermediate, "Which semester?" for university. */
function LevelStepper({degree,value,onChange,size='xl'}){
  const l=levelOf(degree);const v=clampLevel(degree,value);
  const label=l.word==='Class'?'Which class are you in?':l.word==='Year'?'Which year are you in?':l.word==='Semester'?'Which semester are you in?':'Class, year or semester';
  return <Field label={label}><div className="flex items-center gap-3" data-testid="level-stepper">
    <Btn type="button" variant="s" icon="minus" onClick={()=>onChange(clampLevel(degree,v-1))} disabled={v<=l.min} aria-label={'Decrease '+l.word.toLowerCase()}/>
    <span className={size==='xl'?'font-display font-bold text-xl min-w-[4.5rem] text-center':'font-display font-bold text-lg min-w-[4.5rem] text-center'} data-testid="level-value">{l.word==='Class / semester'?'':l.word+' '}{v}</span>
    <Btn type="button" variant="s" icon="plus" onClick={()=>onChange(clampLevel(degree,v+1))} disabled={v>=l.max} aria-label={'Increase '+l.word.toLowerCase()}/></div></Field>;
}
export { LevelStepper };
