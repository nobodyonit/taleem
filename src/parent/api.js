import { store } from '../store/store.js';
import { fail, ok } from '../classroom/api.js';

/* ================= PARENTS =================
   A student has one private family code. A parent account types it to follow that child.
   Parents never read the tables: the database hands them one summary per child (attendance, topic ticks, class and teacher names). */
const sb=()=>{if(!store.sb)throw Object.assign(new Error('offline'),{detail:'Sign in online to use the parent view.'});return store.sb;};
const RELATIONS=['Mother','Father','Guardian','Other'];

// "percent present", leave counts as excused (same rule the teacher pages use)
const pctOf=(a)=>{if(!a)return null;const c=(a.present||0)+(a.absent||0);return c?Math.round((a.present||0)/c*1000)/10:null;};

const Parent={
  async children(){return ok(await sb().rpc('my_children'))||[];},
  async overview(id){return ok(await sb().rpc('child_overview',{p_student:id}));},
  async link(code,relation){return ok(await sb().rpc('link_child',{p_code:String(code||'').trim(),p_relation:relation||''}));},
  async unlink(id){ok(await sb().rpc('unlink_child',{p_student:id}));},
  // student side
  async myCode(){return ok(await sb().rpc('my_family_code'));},
  async newCode(){return ok(await sb().rpc('regenerate_family_code'));},
  async removeParent(id){ok(await sb().rpc('unlink_parent',{p_parent:id}));},
};
export { Parent, RELATIONS, pctOf };
