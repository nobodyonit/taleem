import { store } from '../store/store.js';
import { AI } from '../ai/assistant.js';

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
  'no-questions':'There are no questions yet.',
  'not-open-yet':'This test has not opened yet.',
  'already-done':'You have already handed in this test.',
  'closed':'This test is closed.',
  'time-over':'Your time for this test is over.',
  'not-started':'You have not started this test.',
  'messaging-off':'The school has switched messaging off.',
  'too-many-messages':'You are sending too many messages. Please wait a little.',
  'invalid':'Please check what you entered.',
  'overpaid':'That is more than what is still due on this fee.',
  'has-payments':'This fee already has payments. Void them first, or leave the fee in place.',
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
  async addTopic(classId,subjectId,f,position){return ok(await sb().from('class_topics').insert({class_id:classId,subject_id:subjectId,title:f.title.trim(),content:f.content||'',resource_url:(f.resource_url||'').trim(),resources:f.resources||[],position:position||0}).select('*').single());},
  async updateTopic(id,f){return ok(await sb().from('class_topics').update({title:f.title.trim(),content:f.content||'',resource_url:(f.resource_url||'').trim(),resources:f.resources||[]}).eq('id',id).select('*').single());},
  async deleteTopic(id){ok(await sb().from('class_topics').delete().eq('id',id));},

  /* ---- topic progress (a student marks a topic as learned) ---- */
  async progress(classId){return ok(await sb().from('topic_progress').select('topic_id,student_id,done_at').eq('class_id',classId))||[];},
  async markDone(classId,topicId){const{error}=await sb().from('topic_progress').insert({class_id:classId,topic_id:topicId});if(error&&error.code!=='23505')throw fail(error);},
  async unmarkDone(topicId){ok(await sb().from('topic_progress').delete().eq('topic_id',topicId).eq('student_id',store.uid));},

  /* ---- topic quizzes (the topic's teacher writes questions; 70% or more counts as learned) ---- */
  async questions(topicId){return (ok(await sb().from('topic_questions').select('*').eq('topic_id',topicId))||[]).sort(by('position'));},
  async questionCounts(classId){const rows=ok(await sb().from('topic_questions').select('topic_id').eq('class_id',classId))||[];const m={};rows.forEach(r=>{m[r.topic_id]=(m[r.topic_id]||0)+1;});return m;},
  async saveQuestion(classId,topicId,q,position){
    const row={question:q.question.trim(),options:q.options.map(o=>o.trim()),answer:q.answer,explanation:(q.explanation||'').trim()};
    if(q.id)return ok(await sb().from('topic_questions').update(row).eq('id',q.id).select('*').single());
    return ok(await sb().from('topic_questions').insert({...row,class_id:classId,topic_id:topicId,position:position||0}).select('*').single());},
  async deleteQuestion(id){ok(await sb().from('topic_questions').delete().eq('id',id));},
  async quiz(topicId){return ok(await sb().rpc('topic_quiz',{p_topic:topicId}))||[];},
  async submitQuiz(topicId,answers){return ok(await sb().rpc('submit_topic_quiz',{p_topic:topicId,p_answers:answers}));},
  async recordAiQuiz(topicId,correct,total){return ok(await sb().rpc('record_ai_quiz',{p_topic:topicId,p_correct:correct,p_total:total}));},
  // The student's own AI writes a quiz from the lesson (their own key; the school can switch the AI off).
  async aiQuiz(topic,count=5){
    const text=(topic.title+'\n\n'+(topic.content||'')).trim();
    const parts=[];for(let i=0;i<text.length&&parts.length<14;i+=2000)parts.push({page:parts.length+1,content:text.slice(i,i+2000)});
    const res=await AI.call('/api/ai/chat',{mode:'quiz',count,messages:[{role:'user',content:'Write the quiz now.'}],context_chunks:parts});
    return res.questions||[];},
  async quizAttempts(classId){return ok(await sb().from('topic_quiz_attempts').select('topic_id,student_id,score,correct,total,source,created_at').eq('class_id',classId).order('created_at',{ascending:false}))||[];},

  /* ---- special tests (open at a set time, time limit, one attempt) ---- */
  async tests(classId){return ok(await sb().from('tests').select('*').eq('class_id',classId).order('opens_at',{ascending:true}))||[];},
  async saveTest(classId,f){
    const row={title:f.title.trim(),instructions:(f.instructions||'').trim(),opens_at:new Date(f.opens_at).toISOString(),closes_at:new Date(f.closes_at).toISOString(),duration_min:f.duration_min};
    if(f.id)return ok(await sb().from('tests').update(row).eq('id',f.id).select('*').single());
    return ok(await sb().from('tests').insert({...row,class_id:classId,subject_id:f.subject_id}).select('*').single());},
  async deleteTest(id){ok(await sb().from('tests').delete().eq('id',id));},
  async testQuestions(testId){return (ok(await sb().from('test_questions').select('*').eq('test_id',testId))||[]).sort(by('position'));},
  async saveTestQuestion(testId,q,position){
    const row={question:q.question.trim(),options:q.options.map(o=>o.trim()),answer:q.answer};
    if(q.id)return ok(await sb().from('test_questions').update(row).eq('id',q.id).select('*').single());
    return ok(await sb().from('test_questions').insert({...row,test_id:testId,position:position||0}).select('*').single());},
  async deleteTestQuestion(id){ok(await sb().from('test_questions').delete().eq('id',id));},
  async testQuestionCounts(ids){const rows=ok(await sb().from('test_questions').select('test_id').in('test_id',ids))||[];const m={};rows.forEach(r=>{m[r.test_id]=(m[r.test_id]||0)+1;});return m;},
  async testAttempts(classId){return ok(await sb().from('test_attempts').select('test_id,student_id,started_at,submitted_at,correct,total').eq('class_id',classId))||[];},
  async startTest(testId){return ok(await sb().rpc('start_test',{p_test:testId}));},
  async submitTest(testId,answers){return ok(await sb().rpc('submit_test',{p_test:testId,p_answers:answers}));},


  /* ---- timetable ---- */
  async timetable(classId){return ok(await sb().from('timetable_slots').select('*').eq('class_id',classId).order('day').order('start_min'))||[];},
  async allSlots(){return ok(await sb().from('timetable_slots').select('*').order('day').order('start_min'))||[];},
  async saveSlot(classId,f){
    const row={subject_id:f.subject_id||null,title:(f.title||'').trim(),day:f.day,start_min:f.start_min,end_min:f.end_min,room:(f.room||'').trim()};
    if(f.id)return ok(await sb().from('timetable_slots').update(row).eq('id',f.id).select('*').single());
    return ok(await sb().from('timetable_slots').insert({...row,class_id:classId}).select('*').single());},
  async deleteSlot(id){ok(await sb().from('timetable_slots').delete().eq('id',id));},

  /* ---- assignments (a task, or a topic quiz, with a due date) ---- */
  async assignments(classId){return ok(await sb().from('assignments').select('*').eq('class_id',classId).order('due_at'))||[];},
  async allAssignments(){return ok(await sb().from('assignments').select('*').order('due_at'))||[];},
  async saveAssignment(classId,f){
    const row={title:f.title.trim(),details:(f.details||'').trim(),link:(f.link||'').trim(),due_at:new Date(f.due_at).toISOString()};
    if(f.id)return ok(await sb().from('assignments').update(row).eq('id',f.id).select('*').single());
    return ok(await sb().from('assignments').insert({...row,class_id:classId,subject_id:f.subject_id,kind:f.kind||'task',topic_id:f.kind==='quiz'?f.topic_id:null}).select('*').single());},
  async deleteAssignment(id){ok(await sb().from('assignments').delete().eq('id',id));},
  async doneRows(classId){let q=sb().from('assignment_done').select('assignment_id,class_id,student_id,note,done_at');if(classId)q=q.eq('class_id',classId);return ok(await q)||[];},
  async tickAssignment(assignmentId,note){ok(await sb().from('assignment_done').insert({assignment_id:assignmentId,note:(note||'').trim()}));},
  async untickAssignment(assignmentId){ok(await sb().from('assignment_done').delete().eq('assignment_id',assignmentId).eq('student_id',store.uid));},
  async myQuizBest(){const rows=ok(await sb().from('topic_quiz_attempts').select('topic_id,score').eq('student_id',store.uid))||[];const m={};rows.forEach(r=>{m[r.topic_id]=Math.max(m[r.topic_id]||0,r.score);});return m;},
  async myLearned(){const rows=ok(await sb().from('topic_progress').select('topic_id').eq('student_id',store.uid))||[];return new Set(rows.map(r=>r.topic_id));},

  /* ---- private messages ---- */
  async threads(orgId){return ok(await sb().rpc('message_threads',{p_org:orgId||null}))||[];},
  async contacts(){return ok(await sb().rpc('message_contacts'))||[];},
  async thread(t){return ok(await sb().from('messages').select('id,sender_id,body,created_at,read_at').eq('class_id',t.class_id).eq('student_id',t.student_id).eq('party_id',t.party_id).eq('teacher_id',t.teacher_id).order('created_at',{ascending:true}).limit(300))||[];},
  async send(t,body){return ok(await sb().rpc('send_message',{p_class:t.class_id,p_student:t.student_id,p_party:t.party_id,p_teacher:t.teacher_id,p_body:body}));},
  async markRead(t){ok(await sb().rpc('mark_thread_read',{p_class:t.class_id,p_student:t.student_id,p_party:t.party_id,p_teacher:t.teacher_id}));},
  async unreadCount(){const th=ok(await sb().rpc('message_threads',{p_org:null}))||[];return th.reduce((a,x)=>a+(x.unread||0),0);},
  async setMessaging(orgId,on){ok(await sb().from('organizations').update({messaging_on:!!on}).eq('id',orgId));},

  /* ---- fees (records only; no money moves through the app) ---- */
  async orgFees(orgId){return ok(await sb().rpc('org_fees',{p_org:orgId}))||[];},
  async myFees(){return ok(await sb().rpc('my_fees'))||[];},
  async childFees(childId){return ok(await sb().rpc('child_fees',{p_child:childId}))||[];},
  async createFees(orgId,classId,title,amount,due){return ok(await sb().rpc('create_fees',{p_org:orgId,p_class:classId||null,p_title:title,p_amount:amount,p_due:due}));},
  async createFeeList(orgId,title,due,items){return ok(await sb().rpc('create_fee_list',{p_org:orgId,p_title:title,p_due:due,p_items:items}));},
  async recordPayment(feeId,amount,method,note,paidOn){return ok(await sb().rpc('record_payment',{p_fee:feeId,p_amount:amount,p_method:method,p_note:note||'',p_paid_on:paidOn||null}));},
  async voidPayment(id,reason){ok(await sb().rpc('void_payment',{p_payment:id,p_reason:reason||''}));},
  async deleteFee(id){ok(await sb().rpc('delete_fee',{p_fee:id}));},

  /* ---- the school's view of family codes ---- */
  async familyCodes(orgId){return ok(await sb().rpc('org_family_codes',{p_org:orgId}))||[];},
  async resetFamilyCode(orgId,studentId){return ok(await sb().rpc('org_reset_family_code',{p_org:orgId,p_student:studentId}));},
  async unlinkParent(orgId,studentId,parentId){return ok(await sb().rpc('org_unlink_parent',{p_org:orgId,p_student:studentId,p_parent:parentId}));},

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
