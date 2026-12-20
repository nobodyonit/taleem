import { store } from '../store/store.js';
import { fail, ok } from '../classroom/api.js';

/* ================= SCHOOLS (organizations) =================
   A school account owns one school. Teachers and students join it with the school's teacher or student code.
   The database decides who may see what; these helpers only call it. */
const sb=()=>{if(!store.sb)throw Object.assign(new Error('offline'),{detail:'Sign in online to use schools.'});return store.sb;};
const KINDS=[['school','School'],['college','College'],['university','University'],['academy','Academy / coaching'],['other','Other']];
const kindLabel=(k)=>(KINDS.find(x=>x[0]===k)||KINDS[4])[1];

const School={
  async mine(){if(!store.sb)return[];return ok(await sb().rpc('my_orgs'))||[];},
  async peek(code){const c=store.client;const v=String(code||'').trim();if(!c||v.length<6)return null;
    const{data,error}=await c.rpc('peek_org_code',{p_code:v});if(error)return null;return data||null;},
  async create(f){return ok(await sb().rpc('create_org',{p_name:String(f.name||'').trim(),p_kind:f.kind||'school',p_city:String(f.city||'').trim()}));},
  async join(code,roll,grade){return ok(await sb().rpc('join_org',{p_code:String(code||'').trim(),p_roll:String(roll||'').trim(),p_grade:String(grade||'').trim()}));},
  async leave(orgId){ok(await sb().from('org_members').delete().eq('org_id',orgId).eq('user_id',store.uid));},
  async people(orgId){return ok(await sb().rpc('org_people',{p_org:orgId}))||[];},
  async setMember(orgId,userId,patch){ok(await sb().from('org_members').update(patch).eq('org_id',orgId).eq('user_id',userId));},
  async removeMember(orgId,userId){ok(await sb().from('org_members').delete().eq('org_id',orgId).eq('user_id',userId));},
  async invites(orgId){return ok(await sb().from('org_invites').select('*').eq('org_id',orgId).order('created_at',{ascending:false}))||[];},
  async addInvites(orgId,rows){if(!rows.length)return;ok(await sb().from('org_invites').upsert(rows.map(r=>({...r,org_id:orgId})),{onConflict:'org_id,email'}));},
  async removeInvite(orgId,email){ok(await sb().from('org_invites').delete().eq('org_id',orgId).eq('email',email));},
  async news(orgIds){const ids=(Array.isArray(orgIds)?orgIds:[orgIds]).filter(Boolean);if(!ids.length)return[];
    return ok(await sb().from('org_announcements').select('*').in('org_id',ids).order('created_at',{ascending:false}).limit(30))||[];},
  async post(orgId,f){return ok(await sb().from('org_announcements').insert({org_id:orgId,audience:f.audience||'all',title:String(f.title||'').trim(),body:String(f.body||'').trim()}).select('*').single());},
  async deleteNews(id){ok(await sb().from('org_announcements').delete().eq('id',id));},
  async overview(orgId){return ok(await sb().rpc('org_overview',{p_org:orgId}));},
  async update(orgId,patch){ok(await sb().from('organizations').update(patch).eq('id',orgId));},
  async regenerate(orgId,which){return ok(await sb().rpc('regenerate_org_code',{p_org:orgId,p_which:which}));},
  async remove(orgId){ok(await sb().from('organizations').delete().eq('id',orgId));},
};

/* "Name, email, roll number, grade" per line (commas or tabs). Returns {rows, bad:[line numbers]} */
function parsePeopleList(text,role){
  const rows=[],bad=[],seen=new Set();
  String(text||'').split(/\r?\n/).forEach((line,i)=>{
    const t=line.trim();if(!t)return;
    const parts=t.split(/\t|,|;/).map(x=>x.trim().replace(/^"+|"+$/g,'').trim());
    const ei=parts.findIndex(x=>/^\S+@\S+\.\S+$/.test(x));
    if(ei<0){if(i===0&&/e-?mail/i.test(t))return;bad.push(i+1);return;}
    const email=parts[ei].toLowerCase();if(seen.has(email))return;seen.add(email);
    const rest=parts.filter((_,j)=>j!==ei);
    rows.push({email,role,name:(rest[0]||'').slice(0,80),roll_number:(rest[1]||'').slice(0,30),grade:(rest[2]||'').slice(0,40)});
  });
  return{rows,bad};
}

export { KINDS, School, fail, kindLabel, parsePeopleList };
