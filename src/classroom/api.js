import { store } from '../store/store.js';

/* ================= CLASSROOM DATA (teachers, students, classes, subjects, topics, attendance) =================
   Everything here talks straight to Supabase. The database's Row Level Security decides who may see or change
   what, so a student can only ever read their own classes and attendance, and a teacher only their own classes. */
const sb=()=>{if(!store.sb)throw Object.assign(new Error('offline'),{detail:'Sign in online to use classes.'});return store.sb;};
const nice={
  'invalid-school-code':'That school code is not right, or the school has switched it off.',
  'code-is-for-teacher':'This is the school’s teacher code. Students need the student code.',
  'code-is-for-student':'This is the school’s student code. Teachers need the teacher code.',
  'school-accounts-cannot-join':'School accounts run a school; they cannot join another school.',
  'already-in-a-school':'You are already in a school. Leave it in Settings first.',
  'only-school-accounts':'Only school accounts can create a school.',
  'already-has-school':'This account already has a school.',
  'not-your-school':'That is not your school.',
  'teacher-not-in-school':'That teacher is not an approved teacher of this school.',
  'school-only':'This class is only for students of its school. Join the school first (Settings → My school).',
  'school-pending':'Your school has not approved you yet. You can join once they do.',
  'school-code':'That is a school code, not a class code. Enter it under Settings → My school.',
  'not-active-in-school':'That person is waiting for approval or paused in this school.',
  'not-in-school':'That person is not in this school.',
  'no-student-with-that-email':'No student account uses that email. Ask them to sign up as a student first.',
  'no-teacher-with-that-email':'No teacher account uses that email. Ask them to sign up as a teacher first.',
  'already-class-teacher':'They are already the class teacher.',
  'use-email-for-independent-class':'Add students by email for classes outside a school.',
  'only-class-teacher-assigns-subjects':'Only the class teacher can choose who teaches a subject.',
  'subject-teacher-not-in-class':'Add that teacher to the class first (Teachers tab).',
  'only-school-can-change-class-teacher':'Only the school can change the class teacher.',
  'suspended':'Your place in this school is paused. Please contact the school.',
  'invalid-code':'That class code is not right. Check it with your teacher.',
  'only-students':'Only student accounts can join a class.',
  'not-your-class':'That is not your class.',
  'not-allowed':'You do not have access to this.',
  'only-parents':'Only parent accounts can follow a child.',
  'invalid-family-code':'That family code is not right. Ask your child for the current code (Settings → Family code).',
  'already-following':'You already follow this child.',
  'too-many-children':'You can follow up to 8 children.',
  'not-your-child':'You do not follow this child.',
};
function fail(error){
  const m=String((error&&error.message)||'');
  for(const k of Object.keys(nice))if(m.includes(k))return Object.assign(new Error(k),{detail:nice[k]});
  if(error&&error.code==='23505')return Object.assign(new Error('duplicate'),{detail:'That already exists.'});
  if(error&&error.code==='42501')return Object.assign(new Error('denied'),{detail:'You are not allowed to do that.'});
  if(/Failed to fetch|NetworkError|Load failed/i.test(m))return Object.assign(new Error('offline'),{detail:'Could not reach the server. Check your connection.'});
  if(/relation .* does not exist|schema cache|Could not find the (table|function)/i.test(m))return Object.assign(new Error('setup'),{detail:'The database is not set up yet. Run supabase/schema.sql in Supabase.'});
  return Object.assign(new Error(m||'error'),{detail:m||'Something went wrong.'});
}
const ok=({data,error})=>{if(error)throw fail(error);return data;};
const by=(k)=>(a,b)=>(a[k]||0)-(b[k]||0)||String(a.created_at||'').localeCompare(String(b.created_at||''));

const Classroom={
  /* ---- classes ---- */
  // Classes I teach (class teacher or co-teacher) or study in, with student counts and my part in each.
  async classes(){return ok(await sb().rpc('my_classes'))||[];},
  async staff(classId){return ok(await sb().rpc('class_staff',{p_class:classId}))||[];},
  async getClass(id){
    const r=ok(await sb().from('classes').select('*').eq('id',id).maybeSingle());
    if(!r)throw Object.assign(new Error('not-found'),{detail:'This class was not found. It may have been removed, or you are no longer in it.'});
    const staff=await this.staff(id);const t=staff.find(x=>x.part==='class-teacher');
    const my_part=r.teacher_id&&r.teacher_id===store.uid?'class-teacher':staff.some(x=>x.teacher_id===store.uid)?'co-teacher':store.role==='school'?'admin':'student';
    return{...r,staff,teacher_name:t?t.name:'',my_part};
  },
  async createClass(f,opts={}){
    const row={name:f.name.trim(),section:(f.section||'').trim(),academic_year:(f.academic_year||'').trim(),description:(f.description||'').trim()};
    if(opts.orgId){row.org_id=opts.orgId;row.teacher_id=opts.teacherId===undefined?store.uid:(opts.teacherId||null);}
    for(let i=0;i<3;i++){
      const{data,error}=await sb().from('classes').insert(row).select('*').single();
      if(!error)return data;
      if(error.code!=='23505')throw fail(error);   // join code collision: try again
    }
    throw Object.assign(new Error('retry'),{detail:'Could not create the class. Try again.'});
  },
  async setClassTeacher(classId,teacherId){ok(await sb().from('classes').update({teacher_id:teacherId||null}).eq('id',classId));},
  /* adding people directly (class teacher or the school) */
  async addStudents(classId,ids){return ok(await sb().rpc('add_students',{p_class:classId,p_ids:ids}));},
  async addByEmail(classId,email,as='student',roll=''){return ok(await sb().rpc('add_person_by_email',{p_class:classId,p_email:String(email||'').trim(),p_as:as,p_roll:String(roll||'').trim()}));},
  async addCoteacher(classId,teacherId){return ok(await sb().rpc('add_coteacher',{p_class:classId,p_teacher:teacherId}));},
  async removeCoteacher(classId,teacherId){ok(await sb().from('class_teachers').delete().eq('class_id',classId).eq('teacher_id',teacherId));},
  async setSubjectTeacher(subjectId,teacherId){ok(await sb().from('class_subjects').update({teacher_id:teacherId||null}).eq('id',subjectId));},
  async updateClass(id,patch){return ok(await sb().from('classes').update(patch).eq('id',id).select('*').single());},
  async deleteClass(id){ok(await sb().from('classes').delete().eq('id',id));},
  async regenerateCode(id){return ok(await sb().rpc('regenerate_join_code',{p_class:id}));},
  async join(code,roll){return ok(await sb().rpc('join_class',{p_code:String(code||'').trim(),p_roll:String(roll||'').trim()}));},
  async leave(classId){ok(await sb().from('class_members').delete().eq('class_id',classId).eq('student_id',store.uid));},

  /* ---- people ---- */
  async names(ids){
    const u=[...new Set((ids||[]).filter(Boolean))];if(!u.length)return{};
    const rows=ok(await sb().from('accounts').select('id,display_name').in('id',u));
    return Object.fromEntries((rows||[]).map(r=>[r.id,r.display_name||'Student']));
  },
  async members(classId){
    const rows=ok(await sb().from('class_members').select('student_id,roll_number,joined_at').eq('class_id',classId).order('joined_at',{ascending:true}));
    const names=await this.names((rows||[]).map(r=>r.student_id));
    return (rows||[]).map(r=>({...r,name:names[r.student_id]||'Student'})).sort((a,b)=>(a.roll_number||'￿').localeCompare(b.roll_number||'￿',undefined,{numeric:true})||a.name.localeCompare(b.name));
  },
  async removeMember(classId,studentId){ok(await sb().from('class_members').delete().eq('class_id',classId).eq('student_id',studentId));},
  async setRoll(classId,studentId,roll){ok(await sb().from('class_members').update({roll_number:String(roll||'').trim().slice(0,30)}).eq('class_id',classId).eq('student_id',studentId));},

  /* ---- subjects and topics ---- */
  async subjects(classId){return (ok(await sb().from('class_subjects').select('*').eq('class_id',classId))||[]).sort(by('position'));},
  async topics(classId){return (ok(await sb().from('class_topics').select('*').eq('class_id',classId))||[]).sort(by('position'));},
  async addSubject(classId,f,position){const row={class_id:classId,name:f.name.trim(),description:(f.description||'').trim(),color:f.color||'violet',position:position||0};
    if(f.teacher_id!==undefined)row.teacher_id=f.teacher_id||null;
    return ok(await sb().from('class_subjects').insert(row).select('*').single());},
  async updateSubject(id,f){return ok(await sb().from('class_subjects').update({name:f.name.trim(),description:(f.description||'').trim(),color:f.color||'violet'}).eq('id',id).select('*').single());},
  /* who a subject is for: audience 'all' (whole class) or 'selected' (only the students the teacher picks) */
  async subjectStudents(classId){return ok(await sb().from('subject_students').select('subject_id,student_id').eq('class_id',classId))||[];},
  async setAudience(subjectId,classId,audience,studentIds){
    ok(await sb().from('class_subjects').update({audience:audience==='selected'?'selected':'all'}).eq('id',subjectId));
    const want=new Set(audience==='selected'?studentIds:[]);
    const have=ok(await sb().from('subject_students').select('student_id').eq('subject_id',subjectId))||[];
    const haveIds=new Set(have.map(r=>r.student_id));
    const drop=[...haveIds].filter(x=>!want.has(x)),add=[...want].filter(x=>!haveIds.has(x));
    if(drop.length)ok(await sb().from('subject_students').delete().eq('subject_id',subjectId).in('student_id',drop));
    if(add.length)ok(await sb().from('subject_students').insert(add.map(student_id=>({subject_id:subjectId,class_id:classId,student_id}))));
  },
  async deleteSubject(id){ok(await sb().from('class_subjects').delete().eq('id',id));},
  async addTopic(classId,subjectId,f,position){return ok(await sb().from('class_topics').insert({class_id:classId,subject_id:subjectId,title:f.title.trim(),content:f.content||'',resource_url:(f.resource_url||'').trim(),position:position||0}).select('*').single());},
  async updateTopic(id,f){return ok(await sb().from('class_topics').update({title:f.title.trim(),content:f.content||'',resource_url:(f.resource_url||'').trim()}).eq('id',id).select('*').single());},
  async deleteTopic(id){ok(await sb().from('class_topics').delete().eq('id',id));},

  /* ---- topic progress (a student marks a topic as learned) ---- */
  async progress(classId){return ok(await sb().from('topic_progress').select('topic_id,student_id,done_at').eq('class_id',classId))||[];},
  async markDone(classId,topicId){const{error}=await sb().from('topic_progress').insert({class_id:classId,topic_id:topicId});if(error&&error.code!=='23505')throw fail(error);},
  async unmarkDone(topicId){ok(await sb().from('topic_progress').delete().eq('topic_id',topicId).eq('student_id',store.uid));},

  /* ---- attendance ---- */
  async sessions(classId){return ok(await sb().from('attendance_sessions').select('id,class_id,subject_id,session_date,note').eq('class_id',classId).order('session_date',{ascending:false}))||[];},
  async records(classId){return ok(await sb().from('attendance_records').select('session_id,student_id,status').eq('class_id',classId))||[];},
  // Saves one day's attendance (creates the session if needed, then every student's mark).
  async saveAttendance(classId,date,subjectId,marks,note){
    let q=sb().from('attendance_sessions').select('id').eq('class_id',classId).eq('session_date',date);
    q=subjectId?q.eq('subject_id',subjectId):q.is('subject_id',null);
    let s=ok(await q.maybeSingle());
    if(!s)s=ok(await sb().from('attendance_sessions').insert({class_id:classId,subject_id:subjectId||null,session_date:date,note:note||''}).select('id').single());
    else if(note!==undefined)ok(await sb().from('attendance_sessions').update({note:note||''}).eq('id',s.id));
    const rows=Object.entries(marks).filter(([,st])=>st).map(([student_id,status])=>({session_id:s.id,class_id:classId,student_id,status}));
    if(rows.length)ok(await sb().from('attendance_records').upsert(rows,{onConflict:'session_id,student_id'}));
    return s.id;
  },
  async deleteSession(id){ok(await sb().from('attendance_sessions').delete().eq('id',id));},

  /* ---- live updates: students see new subjects and topics without reloading ---- */
  watch(classId,fn){
    let ch=null;
    try{
      ch=sb().channel('class-'+classId+'-'+Math.random().toString(36).slice(2,8))
        .on('postgres_changes',{event:'*',schema:'public',table:'class_subjects',filter:'class_id=eq.'+classId},fn)
        .on('postgres_changes',{event:'*',schema:'public',table:'class_topics',filter:'class_id=eq.'+classId},fn)
        .subscribe();
    }catch(_){}
    return()=>{try{ch&&sb().removeChannel(ch);}catch(_){}};
  },
};

/* percent present, counting leave as excused (not counted against the student) */
function attendanceStats(statuses){
  let p=0,a=0,l=0;statuses.forEach(s=>{if(s==='present')p++;else if(s==='absent')a++;else if(s==='leave')l++;});
  const counted=p+a;return{present:p,absent:a,leave:l,total:p+a+l,pct:counted?Math.round(p/counted*1000)/10:null};
}
export { Classroom, attendanceStats, fail, ok };
