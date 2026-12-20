-- =====================================================================
-- Taleem Nest · Supabase schema for the Vercel deployment
-- Paste this whole file into Supabase → SQL Editor → Run.
-- Safe to run more than once.
--
-- What it creates
--   user_records   every workspace row (chats, messages, subjects,
--                  deadlines, quizzes, documents, progress …) for every
--                  user, one row per app record, owner-only via RLS
--   user_ai_keys   each user's own AI keys (Gemini, OpenAI, Anthropic),
--                  several per user, AES-256-GCM encrypted by the Vercel
--                  API. No browser can read this table: RLS is on and
--                  there are NO policies, so only the server
--                  (service_role) can touch it.
--   chat_history   read-only view of a user's saved chats
--   storage        avatars (public read) and documents (owner only)
--   accounts       who is a STUDENT, a TEACHER or a SCHOOL (school admin)
--   organizations, org_members, org_invites, org_announcements
--                  schools: a teacher code and a student code, optional
--                  approval, a pre-approved list, school rules and news
--   classes, class_teachers, class_members, class_subjects, class_topics,
--   subject_students, topic_progress, attendance_sessions, attendance_records
--                  classes with a class teacher and co-teachers; every
--                  subject has its own teacher, who alone sees students'
--                  progress and attendance for that subject. Row Level
--                  Security on every table decides who can see what.
-- =====================================================================

-- ---------- 1. Workspace records ----------
create table if not exists public.user_records (
  user_id    uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  tbl        text        not null,
  id         text        not null,
  data       jsonb       not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, tbl, id),
  constraint user_records_tbl_chk check (tbl in (
    'profiles','user_settings','subjects','deadlines','documents','document_chunks',
    'quizzes','quiz_questions','quiz_attempts','quiz_answers','learning_progress',
    'mind_maps','chat_conversations','chat_messages','study_activity','mistakes','saved_views')),
  constraint user_records_id_chk   check (char_length(id) between 1 and 100),
  constraint user_records_size_chk check (pg_column_size(data) < 512000)
);

create index if not exists user_records_recent_idx
  on public.user_records (user_id, tbl, updated_at desc);

alter table public.user_records enable row level security;

drop policy if exists "records: owner can read"   on public.user_records;
drop policy if exists "records: owner can insert" on public.user_records;
drop policy if exists "records: owner can update" on public.user_records;
drop policy if exists "records: owner can delete" on public.user_records;

create policy "records: owner can read"   on public.user_records
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "records: owner can insert" on public.user_records
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "records: owner can update" on public.user_records
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "records: owner can delete" on public.user_records
  for delete to authenticated using ((select auth.uid()) = user_id);

revoke all on public.user_records from anon;
revoke truncate, trigger, references on public.user_records from authenticated;
grant select, insert, update, delete on public.user_records to authenticated;
grant select, insert, update, delete on public.user_records to service_role;

-- ---------- 2. Per-user AI keys (server-only) ----------
create table if not exists public.user_ai_keys (
  id            uuid        primary key default gen_random_uuid(),
  user_id       uuid        not null references auth.users (id) on delete cascade,
  provider      text        not null,
  base_url      text,
  label         text        not null,
  ciphertext    text        not null,
  iv            text        not null,
  tag           text        not null,
  key_hint      text        not null,
  fingerprint   text        not null,
  default_model text,
  is_default    boolean     not null default false,
  last_used_at  timestamptz,
  last_error    text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint user_ai_keys_provider_chk check (provider in ('gemini','openai','groq','custom','anthropic')),
  constraint user_ai_keys_url_chk      check (base_url is null or char_length(base_url) <= 300),
  constraint user_ai_keys_label_chk    check (char_length(label) between 1 and 60),
  constraint user_ai_keys_model_chk    check (default_model is null or char_length(default_model) <= 120),
  constraint user_ai_keys_fp_unique    unique (user_id, fingerprint)
);

-- Upgrade for projects created before Groq / custom keys were supported.
alter table public.user_ai_keys add column if not exists base_url text;
alter table public.user_ai_keys drop constraint if exists user_ai_keys_provider_chk;
alter table public.user_ai_keys add constraint user_ai_keys_provider_chk check (provider in ('gemini','openai','groq','custom','anthropic'));
alter table public.user_ai_keys drop constraint if exists user_ai_keys_url_chk;
alter table public.user_ai_keys add constraint user_ai_keys_url_chk check (base_url is null or char_length(base_url) <= 300);

create index if not exists user_ai_keys_user_idx on public.user_ai_keys (user_id, created_at);
-- At most one default key per user.
create unique index if not exists user_ai_keys_one_default on public.user_ai_keys (user_id) where is_default;

alter table public.user_ai_keys enable row level security;
-- Intentionally NO policies: anon and authenticated can never read or write.
revoke all on public.user_ai_keys from anon, authenticated;
-- The Vercel API (service_role) needs explicit grants: newer Supabase projects no longer add them automatically.
grant select, insert, update, delete on public.user_ai_keys to service_role;

-- (Optional) the older single-Gemini-key table from LearnYourself is no longer used.
-- To remove it, uncomment the next line:
-- drop table if exists public.user_gemini_keys;

-- ---------- 3. Saved chats, readable as a table ----------
create or replace view public.chat_history
with (security_invoker = true) as
select
  m.user_id,
  m.data ->> 'conversation_id' as conversation_id,
  c.data ->> 'title'           as conversation_title,
  m.data ->> 'role'            as role,
  m.data ->> 'content'         as content,
  m.data ->> 'source'          as source,
  m.created_at
from public.user_records m
left join public.user_records c
  on  c.user_id = m.user_id
  and c.tbl     = 'chat_conversations'
  and c.id      = m.data ->> 'conversation_id'
where m.tbl = 'chat_messages';

revoke all on public.chat_history from anon;
grant select on public.chat_history to authenticated;

-- ---------- 4. Realtime: push changes to the user's other devices ----------
do $$
begin
  alter publication supabase_realtime add table public.user_records;
exception
  when duplicate_object then null;
  when undefined_object then null;
end $$;

-- ---------- 5. Storage buckets ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 2097152, array['image/jpeg','image/png','image/webp','image/gif'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('documents', 'documents', false, 10485760, array['application/pdf','text/plain','text/markdown','text/x-markdown','application/octet-stream'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "avatars public read"   on storage.objects;
drop policy if exists "avatars owner write"   on storage.objects;
drop policy if exists "avatars owner update"  on storage.objects;
drop policy if exists "avatars owner delete"  on storage.objects;
drop policy if exists "documents owner read"   on storage.objects;
drop policy if exists "documents owner write"  on storage.objects;
drop policy if exists "documents owner update" on storage.objects;
drop policy if exists "documents owner delete" on storage.objects;

-- Public avatar URLs work without a select policy; this only lets owners list/overwrite their own files.
create policy "avatars public read"   on storage.objects for select to authenticated using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "avatars owner write"   on storage.objects for insert to authenticated with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "avatars owner update"  on storage.objects for update to authenticated using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "avatars owner delete"  on storage.objects for delete to authenticated using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "documents owner read"   on storage.objects for select to authenticated using (bucket_id = 'documents' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "documents owner write"  on storage.objects for insert to authenticated with check (bucket_id = 'documents' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "documents owner update" on storage.objects for update to authenticated using (bucket_id = 'documents' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "documents owner delete" on storage.objects for delete to authenticated using (bucket_id = 'documents' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- =====================================================================
-- 6. SCHOOLS, CLASSES, SUBJECTS, ATTENDANCE
--    Accounts are Student, Teacher, School (the school's admin) or Parent.
--    Any email address works; there is no school-domain check.
-- =====================================================================

-- ---------- 6.1 Accounts (role fixed at sign-up) ----------
create table if not exists public.accounts (
  id           uuid        primary key references auth.users (id) on delete cascade,
  role         text        not null check (role in ('teacher','student','school','parent')),
  display_name text        not null default '' check (char_length(display_name) <= 80),
  institution  text        not null default '' check (char_length(institution) <= 120),
  created_at   timestamptz not null default now()
);

-- Older databases were made before the Parent role existed: widen the check so they accept it too.
alter table public.accounts drop constraint if exists accounts_role_check;
alter table public.accounts add constraint accounts_role_check check (role in ('teacher','student','school','parent'));

create or replace function public.touch_updated_at() returns trigger
language plpgsql as $$ begin new.updated_at := now(); return new; end $$;

create or replace function public.role_from(p text) returns text
language sql immutable as $$ select case when p in ('teacher','school','parent') then p else 'student' end $$;

-- Makes the account row when someone signs up (role comes from the sign-up form).
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
begin
  insert into public.accounts (id, role, display_name, institution)
  values (new.id, public.role_from(meta ->> 'role'),
          left(coalesce(nullif(meta ->> 'name', ''), split_part(coalesce(new.email, ''), '@', 1)), 80),
          left(coalesce(meta ->> 'university', ''), 120))
  on conflict (id) do nothing;
  return new;
end $$;
drop trigger if exists on_auth_user_created_account on auth.users;
create trigger on_auth_user_created_account after insert on auth.users
  for each row execute function public.handle_new_user();

insert into public.accounts (id, role, display_name)
select u.id, 'student', left(split_part(coalesce(u.email, ''), '@', 1), 80) from auth.users u
on conflict (id) do nothing;

-- Safety net for the app if the trigger did not run.
create or replace function public.ensure_account(p_role text default 'student') returns text
language plpgsql security definer set search_path = public as $$
declare r text;
begin
  if auth.uid() is null then raise exception 'not-signed-in'; end if;
  insert into public.accounts (id, role) values (auth.uid(), public.role_from(p_role)) on conflict (id) do nothing;
  select role into r from public.accounts where id = auth.uid();
  return r;
end $$;

create or replace function public.my_role() returns text
language sql stable security definer set search_path = public as $$
  select role from public.accounts where id = auth.uid() $$;

-- Random codes. Class codes have 6 characters, school codes 8, so they never mix up.
create or replace function public.gen_code(n int) returns text
language plpgsql volatile as $$
declare c text := ''; i int; alphabet text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
begin
  for i in 1..n loop c := c || substr(alphabet, 1 + floor(random() * 32)::int, 1); end loop;
  return c;
end $$;

-- ---------- 6.2 Schools (organizations) ----------
create table if not exists public.organizations (
  id                      uuid        primary key default gen_random_uuid(),
  owner_id                uuid        not null unique references public.accounts (id) on delete cascade,
  name                    text        not null check (char_length(btrim(name)) between 2 and 120),
  kind                    text        not null default 'school' check (kind in ('school','college','university','academy','other')),
  city                    text        not null default '' check (char_length(city) <= 80),
  teacher_code            text        not null unique,
  student_code            text        not null unique,
  teacher_code_on         boolean     not null default true,
  student_code_on         boolean     not null default true,
  approve_teachers        boolean     not null default true,
  approve_students        boolean     not null default false,
  allow_ai                boolean     not null default true,
  teachers_create_classes boolean     not null default true,
  messaging_on            boolean     not null default true,
  outside_students        boolean     not null default false,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now()
);

-- added after the first release: older databases get the column here, before any function reads it
alter table public.organizations add column if not exists messaging_on boolean not null default true;

create or replace function public.gen_org_code() returns text
language plpgsql volatile security definer set search_path = public as $$
declare c text;
begin
  loop
    c := public.gen_code(8);
    exit when not exists (select 1 from public.organizations where teacher_code = c or student_code = c);
  end loop;
  return c;
end $$;

create table if not exists public.org_members (
  org_id      uuid        not null references public.organizations (id) on delete cascade,
  user_id     uuid        not null references public.accounts (id) on delete cascade,
  role        text        not null check (role in ('teacher','student')),
  status      text        not null default 'active' check (status in ('pending','active','suspended')),
  roll_number text        not null default '' check (char_length(roll_number) <= 30),
  grade       text        not null default '' check (char_length(grade) <= 40),
  joined_at   timestamptz not null default now(),
  primary key (org_id, user_id)
);
create unique index if not exists org_members_one_school_per_student on public.org_members (user_id) where role = 'student';
create index if not exists org_members_user_idx on public.org_members (user_id);

-- The school's pre-approved list: people on it are let in at once when they join with the school code.
create table if not exists public.org_invites (
  org_id      uuid        not null references public.organizations (id) on delete cascade,
  email       text        not null check (email = lower(btrim(email)) and char_length(email) between 3 and 254),
  role        text        not null check (role in ('teacher','student')),
  name        text        not null default '' check (char_length(name) <= 80),
  roll_number text        not null default '' check (char_length(roll_number) <= 30),
  grade       text        not null default '' check (char_length(grade) <= 40),
  created_at  timestamptz not null default now(),
  primary key (org_id, email)
);

create table if not exists public.org_announcements (
  id         uuid        primary key default gen_random_uuid(),
  org_id     uuid        not null references public.organizations (id) on delete cascade,
  audience   text        not null default 'all' check (audience in ('all','teachers','students')),
  title      text        not null check (char_length(btrim(title)) between 1 and 120),
  body       text        not null default '' check (char_length(body) <= 4000),
  created_by uuid        default auth.uid() references public.accounts (id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists org_announcements_org_idx on public.org_announcements (org_id, created_at desc);

create or replace function public.is_org_admin(oid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.organizations where id = oid and owner_id = auth.uid()) $$;

create or replace function public.org_active(oid uuid, uid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.org_members where org_id = oid and user_id = uid and status = 'active') $$;

create or replace function public.org_role_of(oid uuid, uid uuid) returns text
language sql stable security definer set search_path = public as $$
  select case when exists (select 1 from public.org_members where org_id = oid and user_id = uid and status = 'active') then
    (select role from public.org_members where org_id = oid and user_id = uid) end $$;

-- ---------- 6.3 Classes, class teacher and co-teachers, students ----------
create or replace function public.gen_join_code() returns text
language plpgsql volatile security definer set search_path = public as $$
declare c text;
begin
  loop
    c := public.gen_code(6);
    exit when not exists (select 1 from public.classes where join_code = c);
  end loop;
  return c;
end $$;

create table if not exists public.classes (
  id            uuid        primary key default gen_random_uuid(),
  org_id        uuid        references public.organizations (id) on delete cascade,
  teacher_id    uuid        references public.accounts (id) on delete set null,   -- the class teacher
  created_by    uuid        default auth.uid(),
  name          text        not null check (char_length(btrim(name)) between 1 and 80),
  section       text        not null default '' check (char_length(section) <= 40),
  academic_year text        not null default '' check (char_length(academic_year) <= 20),
  description   text        not null default '' check (char_length(description) <= 500),
  join_code     text        not null unique default public.gen_join_code(),
  status        text        not null default 'active' check (status in ('active','archived')),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index if not exists classes_teacher_idx on public.classes (teacher_id);
create index if not exists classes_org_idx on public.classes (org_id);

create table if not exists public.class_teachers (
  class_id   uuid        not null references public.classes (id) on delete cascade,
  teacher_id uuid        not null references public.accounts (id) on delete cascade,
  added_at   timestamptz not null default now(),
  primary key (class_id, teacher_id)
);
create index if not exists class_teachers_teacher_idx on public.class_teachers (teacher_id);

create table if not exists public.class_members (
  class_id    uuid        not null references public.classes (id) on delete cascade,
  student_id  uuid        not null references public.accounts (id) on delete cascade,
  roll_number text        not null default '' check (char_length(roll_number) <= 30),
  joined_at   timestamptz not null default now(),
  primary key (class_id, student_id)
);
create index if not exists class_members_student_idx on public.class_members (student_id);

-- Who may do what with a class. A suspended or pending school member loses access to that school's classes.
create or replace function public.class_ok_for(cid uuid, uid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select not exists (
    select 1 from public.classes c join public.org_members m on m.org_id = c.org_id and m.user_id = uid
    where c.id = cid and m.status <> 'active') $$;

create or replace function public.is_class_teacher(cid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.classes where id = cid and teacher_id = auth.uid()) and public.class_ok_for(cid, auth.uid()) $$;

create or replace function public.is_class_staff(cid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select (exists (select 1 from public.classes where id = cid and teacher_id = auth.uid())
       or exists (select 1 from public.class_teachers where class_id = cid and teacher_id = auth.uid()))
     and public.class_ok_for(cid, auth.uid()) $$;

create or replace function public.is_class_member(cid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.class_members where class_id = cid and student_id = auth.uid()) and public.class_ok_for(cid, auth.uid()) $$;

create or replace function public.is_class_admin(cid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.classes c join public.organizations o on o.id = c.org_id where c.id = cid and o.owner_id = auth.uid()) $$;

-- Keep classes consistent: an independent class always belongs to the teacher who made it;
-- a school class can only get an active teacher of that school; the school never changes.
create or replace function public.classes_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if pg_trigger_depth() > 1 then return new; end if;   -- clean-up done by our own triggers
  if tg_op = 'UPDATE' then
    if new.org_id is distinct from old.org_id then raise exception 'cannot-move-class'; end if;
    if new.teacher_id is distinct from old.teacher_id and not public.is_org_admin(new.org_id) then raise exception 'only-school-can-change-class-teacher'; end if;
  end if;
  if new.org_id is null then
    if tg_op = 'INSERT' then new.teacher_id := auth.uid(); end if;
  elsif new.teacher_id is not null and not exists (
      select 1 from public.org_members where org_id = new.org_id and user_id = new.teacher_id and role = 'teacher' and status = 'active') then
    raise exception 'teacher-not-in-school';
  end if;
  return new;
end $$;
drop trigger if exists classes_guard on public.classes;
create trigger classes_guard before insert or update on public.classes for each row execute function public.classes_guard();

-- When the class teacher changes, the old one stops teaching that class's subjects (unless they stay as a co-teacher).
create or replace function public.classes_after_teacher_change() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.teacher_id is not null and new.teacher_id is distinct from old.teacher_id
     and not exists (select 1 from public.class_teachers where class_id = new.id and teacher_id = old.teacher_id) then
    update public.class_subjects set teacher_id = null where class_id = new.id and teacher_id = old.teacher_id;
  end if;
  if new.teacher_id is not null then delete from public.class_teachers where class_id = new.id and teacher_id = new.teacher_id; end if;
  return new;
end $$;

-- Deleting a teacher account removes their independent classes.
create or replace function public.accounts_cleanup() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  delete from public.classes where teacher_id = old.id and org_id is null;
  return old;
end $$;
drop trigger if exists accounts_cleanup on public.accounts;
create trigger accounts_cleanup before delete on public.accounts for each row execute function public.accounts_cleanup();

-- Who you can see by name: yourself, people you share a class with, and people in your school.
create or replace function public.can_see_account(other uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select other = auth.uid()
  or exists (select 1 from public.classes c
             where public.is_class_staff(c.id)
               and (c.teacher_id = other
                    or exists (select 1 from public.class_teachers t where t.class_id = c.id and t.teacher_id = other)
                    or exists (select 1 from public.class_members m where m.class_id = c.id and m.student_id = other)))
  or exists (select 1 from public.classes c
             where public.is_class_member(c.id)
               and (c.teacher_id = other or exists (select 1 from public.class_teachers t where t.class_id = c.id and t.teacher_id = other)))
  or exists (select 1 from public.org_members me join public.org_members them on them.org_id = me.org_id
             where me.user_id = auth.uid() and me.role = 'teacher' and me.status = 'active' and them.user_id = other)
  or exists (select 1 from public.organizations o join public.org_members m on m.org_id = o.id
             where (o.owner_id = auth.uid() and m.user_id = other) or (m.user_id = auth.uid() and o.owner_id = other)) $$;

-- ---------- 6.4 Subjects (each has its own teacher), topics, who a subject is for, progress ----------
create table if not exists public.class_subjects (
  id          uuid        primary key default gen_random_uuid(),
  class_id    uuid        not null references public.classes (id) on delete cascade,
  teacher_id  uuid        references public.accounts (id) on delete set null,   -- the subject teacher
  name        text        not null check (char_length(btrim(name)) between 1 and 80),
  description text        not null default '' check (char_length(description) <= 500),
  color       text        not null default 'violet' check (char_length(color) <= 20),
  position    integer     not null default 0,
  audience    text        not null default 'all' check (audience in ('all','selected')),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (id, class_id)
);
create index if not exists class_subjects_class_idx on public.class_subjects (class_id, position);
create index if not exists class_subjects_teacher_idx on public.class_subjects (teacher_id);

create table if not exists public.class_topics (
  id           uuid        primary key default gen_random_uuid(),
  class_id     uuid        not null,
  subject_id   uuid        not null,
  title        text        not null check (char_length(btrim(title)) between 1 and 120),
  content      text        not null default '' check (char_length(content) <= 60000),
  resource_url text        not null default '' check (char_length(resource_url) <= 500),
  position     integer     not null default 0,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (id, class_id),
  foreign key (subject_id, class_id) references public.class_subjects (id, class_id) on delete cascade
);
create index if not exists class_topics_subject_idx on public.class_topics (subject_id, position);
create index if not exists class_topics_class_idx on public.class_topics (class_id);

create table if not exists public.subject_students (
  subject_id uuid        not null,
  class_id   uuid        not null,
  student_id uuid        not null,
  added_at   timestamptz not null default now(),
  primary key (subject_id, student_id),
  foreign key (subject_id, class_id) references public.class_subjects (id, class_id) on delete cascade,
  foreign key (class_id, student_id) references public.class_members (class_id, student_id) on delete cascade
);
create index if not exists subject_students_student_idx on public.subject_students (student_id, class_id);

create table if not exists public.topic_progress (
  topic_id   uuid        not null,
  class_id   uuid        not null,
  student_id uuid        not null default auth.uid() references public.accounts (id) on delete cascade,
  done_at    timestamptz not null default now(),
  primary key (topic_id, student_id),
  foreign key (topic_id, class_id) references public.class_topics (id, class_id) on delete cascade
);
create index if not exists topic_progress_class_idx on public.topic_progress (class_id);

-- The teacher of a subject: its subject teacher, or the class teacher while no subject teacher is set.
create or replace function public.teaches_subject(sid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.class_subjects s
    where s.id = sid
      and ((s.teacher_id = auth.uid() and public.is_class_staff(s.class_id))
        or (s.teacher_id is null and public.is_class_teacher(s.class_id)))) $$;

create or replace function public.teaches_topic(tid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.class_topics t where t.id = tid and public.teaches_subject(t.subject_id)) $$;

create or replace function public.can_see_subject(sid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.class_subjects s
    where s.id = sid and public.is_class_member(s.class_id)
      and (s.audience = 'all' or exists (select 1 from public.subject_students x where x.subject_id = s.id and x.student_id = auth.uid()))) $$;

create or replace function public.can_see_topic(tid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.class_topics t where t.id = tid and public.can_see_subject(t.subject_id)) $$;

-- A subject's teacher must teach in that class. Only the class teacher or the school may hand a subject to someone.
create or replace function public.class_subjects_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if pg_trigger_depth() > 1 then return new; end if;   -- clean-up done by our own triggers
  if tg_op = 'UPDATE' and new.class_id <> old.class_id then raise exception 'cannot-move-subject'; end if;
  if tg_op = 'INSERT' and new.teacher_id is null and public.my_role() = 'teacher' then new.teacher_id := auth.uid(); end if;
  if (tg_op = 'INSERT' or new.teacher_id is distinct from old.teacher_id) then
    if not (public.is_class_teacher(new.class_id) or public.is_class_admin(new.class_id)
            or (tg_op = 'INSERT' and new.teacher_id = auth.uid() and public.is_class_staff(new.class_id))) then
      raise exception 'only-class-teacher-assigns-subjects';
    end if;
    if new.teacher_id is not null and not exists (
        select 1 from public.classes c where c.id = new.class_id and c.teacher_id = new.teacher_id
        union all select 1 from public.class_teachers t where t.class_id = new.class_id and t.teacher_id = new.teacher_id) then
      raise exception 'subject-teacher-not-in-class';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists class_subjects_guard on public.class_subjects;
create trigger class_subjects_guard before insert or update on public.class_subjects for each row execute function public.class_subjects_guard();

-- A co-teacher who leaves a class stops teaching its subjects.
create or replace function public.class_teachers_cleanup() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.classes where id = old.class_id and teacher_id = old.teacher_id) then
    update public.class_subjects set teacher_id = null where class_id = old.class_id and teacher_id = old.teacher_id;
  end if;
  return old;
end $$;
drop trigger if exists class_teachers_cleanup on public.class_teachers;
create trigger class_teachers_cleanup after delete on public.class_teachers for each row execute function public.class_teachers_cleanup();

drop trigger if exists classes_after_teacher_change on public.classes;
create trigger classes_after_teacher_change after update of teacher_id on public.classes for each row execute function public.classes_after_teacher_change();

-- ---------- 6.5 Attendance (whole day = class teacher; a subject = that subject's teacher) ----------
create table if not exists public.attendance_sessions (
  id           uuid        primary key default gen_random_uuid(),
  class_id     uuid        not null references public.classes (id) on delete cascade,
  subject_id   uuid,
  session_date date        not null,
  note         text        not null default '' check (char_length(note) <= 200),
  created_by   uuid        default auth.uid(),
  created_at   timestamptz not null default now(),
  unique (id, class_id),
  foreign key (subject_id, class_id) references public.class_subjects (id, class_id) on delete cascade
);
create unique index if not exists attendance_sessions_unique
  on public.attendance_sessions (class_id, session_date, coalesce(subject_id, '00000000-0000-0000-0000-000000000000'::uuid));

create table if not exists public.attendance_records (
  session_id uuid not null,
  class_id   uuid not null,
  student_id uuid not null,
  status     text not null check (status in ('present','absent','leave')),
  primary key (session_id, student_id),
  foreign key (session_id, class_id) references public.attendance_sessions (id, class_id) on delete cascade,
  foreign key (class_id, student_id) references public.class_members (class_id, student_id) on delete cascade
);
create index if not exists attendance_records_student_idx on public.attendance_records (student_id, class_id);

create or replace function public.can_mark(cid uuid, sid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select case when sid is null then public.is_class_teacher(cid) else public.teaches_subject(sid) end $$;

create or replace function public.can_mark_session(sess uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.attendance_sessions s where s.id = sess and public.can_mark(s.class_id, s.subject_id)) $$;

drop trigger if exists classes_touch on public.classes;
create trigger classes_touch before update on public.classes for each row execute function public.touch_updated_at();
drop trigger if exists organizations_touch on public.organizations;
create trigger organizations_touch before update on public.organizations for each row execute function public.touch_updated_at();
drop trigger if exists class_subjects_touch on public.class_subjects;
create trigger class_subjects_touch before update on public.class_subjects for each row execute function public.touch_updated_at();
drop trigger if exists class_topics_touch on public.class_topics;
create trigger class_topics_touch before update on public.class_topics for each row execute function public.touch_updated_at();

-- ---------- 6.6 Leaving a school removes you from that school's classes ----------
create or replace function public.org_members_cleanup() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.role = 'student' then
    delete from public.class_members m using public.classes c where c.id = m.class_id and c.org_id = old.org_id and m.student_id = old.user_id;
  else
    delete from public.class_teachers t using public.classes c where c.id = t.class_id and c.org_id = old.org_id and t.teacher_id = old.user_id;
    update public.class_subjects s set teacher_id = null from public.classes c where c.id = s.class_id and c.org_id = old.org_id and s.teacher_id = old.user_id;
    update public.classes set teacher_id = null where org_id = old.org_id and teacher_id = old.user_id;
  end if;
  return old;
end $$;
drop trigger if exists org_members_cleanup on public.org_members;
create trigger org_members_cleanup after delete on public.org_members for each row execute function public.org_members_cleanup();

-- ---------- 6.7 Actions the app calls (RPC) ----------

-- Shows which school a code belongs to before you sign up (name only, never the codes).
create or replace function public.peek_org_code(p_code text) returns json
language sql stable security definer set search_path = public as $$
  select json_build_object('name', o.name, 'kind', o.kind, 'city', o.city,
                           'as', case when o.teacher_code = upper(btrim(p_code)) then 'teacher' else 'student' end)
  from public.organizations o
  where (o.teacher_code = upper(btrim(p_code)) and o.teacher_code_on)
     or (o.student_code = upper(btrim(p_code)) and o.student_code_on)
  limit 1 $$;

create or replace function public.create_org(p_name text, p_kind text default 'school', p_city text default '') returns uuid
language plpgsql security definer set search_path = public as $$
declare oid uuid;
begin
  if auth.uid() is null then raise exception 'not-signed-in'; end if;
  if public.my_role() <> 'school' then raise exception 'only-school-accounts'; end if;
  if exists (select 1 from public.organizations where owner_id = auth.uid()) then raise exception 'already-has-school'; end if;
  insert into public.organizations (owner_id, name, kind, city, teacher_code, student_code)
  values (auth.uid(), btrim(p_name), coalesce(nullif(p_kind, ''), 'school'), left(btrim(coalesce(p_city, '')), 80), public.gen_org_code(), public.gen_org_code())
  returning id into oid;
  update public.accounts set institution = left(btrim(p_name), 120) where id = auth.uid();
  return oid;
end $$;

create or replace function public.join_org(p_code text, p_roll text default '', p_grade text default '') returns json
language plpgsql security definer set search_path = public as $$
declare o public.organizations; as_role text; me text; st text; inv public.org_invites; em text; cur public.org_members;
begin
  if auth.uid() is null then raise exception 'not-signed-in'; end if;
  select * into o from public.organizations
   where (teacher_code = upper(btrim(p_code)) and teacher_code_on) or (student_code = upper(btrim(p_code)) and student_code_on) limit 1;
  if o.id is null then raise exception 'invalid-school-code'; end if;
  as_role := case when o.teacher_code = upper(btrim(p_code)) then 'teacher' else 'student' end;
  me := public.my_role();
  if me = 'school' then raise exception 'school-accounts-cannot-join'; end if;
  if me <> as_role then raise exception 'code-is-for-%', as_role; end if;
  select * into cur from public.org_members where org_id = o.id and user_id = auth.uid();
  if cur.user_id is not null then
    if cur.status = 'suspended' then raise exception 'suspended'; end if;
    return json_build_object('org_id', o.id, 'name', o.name, 'status', cur.status);
  end if;
  if as_role = 'student' and exists (select 1 from public.org_members where user_id = auth.uid() and role = 'student') then
    raise exception 'already-in-a-school';
  end if;
  select lower(email) into em from auth.users where id = auth.uid();
  select * into inv from public.org_invites where org_id = o.id and email = em and role = as_role;
  st := case when inv.email is not null then 'active'
             when as_role = 'teacher' and o.approve_teachers then 'pending'
             when as_role = 'student' and o.approve_students then 'pending'
             else 'active' end;
  insert into public.org_members (org_id, user_id, role, status, roll_number, grade)
  values (o.id, auth.uid(), as_role, st,
          left(coalesce(nullif(btrim(p_roll), ''), inv.roll_number, ''), 30),
          left(coalesce(nullif(btrim(p_grade), ''), inv.grade, ''), 40));
  if inv.email is not null then delete from public.org_invites where org_id = o.id and email = em; end if;
  return json_build_object('org_id', o.id, 'name', o.name, 'status', st);
end $$;

create or replace function public.regenerate_org_code(p_org uuid, p_which text) returns text
language plpgsql security definer set search_path = public as $$
declare c text := public.gen_org_code();
begin
  if not public.is_org_admin(p_org) then raise exception 'not-your-school'; end if;
  if p_which = 'teacher' then update public.organizations set teacher_code = c where id = p_org;
  elsif p_which = 'student' then update public.organizations set student_code = c where id = p_org;
  else raise exception 'bad-code-kind'; end if;
  return c;
end $$;

-- Every school I belong to (or run), with my place in it. Codes only for those allowed to share them.
create or replace function public.my_orgs() returns json
language sql stable security definer set search_path = public as $$
  select coalesce(json_agg(x order by x->>'name'), '[]'::json) from (
    select json_build_object('id', o.id, 'name', o.name, 'kind', o.kind, 'city', o.city, 'my_role', 'admin', 'status', 'active',
      'teacher_code', o.teacher_code, 'student_code', o.student_code, 'teacher_code_on', o.teacher_code_on, 'student_code_on', o.student_code_on,
      'approve_teachers', o.approve_teachers, 'approve_students', o.approve_students, 'allow_ai', o.allow_ai,
      'teachers_create_classes', o.teachers_create_classes, 'outside_students', o.outside_students, 'messaging_on', o.messaging_on) as x
    from public.organizations o where o.owner_id = auth.uid()
    union all
    select json_build_object('id', o.id, 'name', o.name, 'kind', o.kind, 'city', o.city, 'my_role', m.role, 'status', m.status,
      'roll_number', m.roll_number, 'grade', m.grade,
      'student_code', case when m.role = 'teacher' and m.status = 'active' and o.student_code_on then o.student_code end,
      'allow_ai', o.allow_ai, 'teachers_create_classes', o.teachers_create_classes, 'outside_students', o.outside_students)
    from public.org_members m join public.organizations o on o.id = m.org_id where m.user_id = auth.uid()
  ) q $$;

-- The school's people. The admin sees emails; active teachers see names, roll numbers and grades.
create or replace function public.org_people(p_org uuid) returns json
language plpgsql stable security definer set search_path = public as $$
declare admin boolean := public.is_org_admin(p_org);
begin
  if not admin and coalesce(public.org_role_of(p_org, auth.uid()), '') <> 'teacher' then raise exception 'not-allowed'; end if;
  return (select coalesce(json_agg(json_build_object(
      'user_id', m.user_id, 'name', a.display_name, 'role', m.role, 'status', m.status, 'roll_number', m.roll_number,
      'grade', m.grade, 'joined_at', m.joined_at, 'email', case when admin then u.email end) order by m.role, a.display_name), '[]'::json)
    from public.org_members m join public.accounts a on a.id = m.user_id left join auth.users u on u.id = m.user_id
    where m.org_id = p_org and (admin or m.status = 'active'));
end $$;

-- Summaries for the school admin: counts and attendance percentages, never a student's topic progress.
create or replace function public.org_overview(p_org uuid) returns json
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_org_admin(p_org) then raise exception 'not-your-school'; end if;
  return json_build_object(
    'teachers', (select count(*) from public.org_members where org_id = p_org and role = 'teacher' and status = 'active'),
    'students', (select count(*) from public.org_members where org_id = p_org and role = 'student' and status = 'active'),
    'pending',  (select count(*) from public.org_members where org_id = p_org and status = 'pending'),
    'today', (select json_build_object(
        'present', count(*) filter (where r.status = 'present'), 'absent', count(*) filter (where r.status = 'absent'),
        'leave', count(*) filter (where r.status = 'leave'))
      from public.attendance_records r join public.attendance_sessions s on s.id = r.session_id join public.classes c on c.id = s.class_id
      where c.org_id = p_org and s.subject_id is null and s.session_date = current_date),
    'classes', (select coalesce(json_agg(json_build_object(
        'id', c.id, 'name', c.name, 'section', c.section, 'academic_year', c.academic_year, 'join_code', c.join_code,
        'teacher_id', c.teacher_id, 'teacher_name', (select display_name from public.accounts where id = c.teacher_id),
        'students', (select count(*) from public.class_members m where m.class_id = c.id),
        'teachers', 1 + (select count(*) from public.class_teachers t where t.class_id = c.id),
        'subjects', (select count(*) from public.class_subjects s where s.class_id = c.id),
        'days', (select count(*) from public.attendance_sessions s where s.class_id = c.id and s.subject_id is null),
        'last_day', (select max(session_date) from public.attendance_sessions s where s.class_id = c.id and s.subject_id is null),
        'attendance', (select round(100.0 * count(*) filter (where r.status = 'present') / nullif(count(*) filter (where r.status <> 'leave'), 0), 1)
                       from public.attendance_records r join public.attendance_sessions s on s.id = r.session_id
                       where s.class_id = c.id and s.subject_id is null),
        'below75', (select count(*) from (
            select r.student_id from public.attendance_records r join public.attendance_sessions s on s.id = r.session_id
            where s.class_id = c.id and s.subject_id is null group by r.student_id
            having 100.0 * count(*) filter (where r.status = 'present') / nullif(count(*) filter (where r.status <> 'leave'), 0) < 75) q)
      ) order by c.name, c.section), '[]'::json) from public.classes c where c.org_id = p_org)
  );
end $$;

-- Classes I teach (as class teacher or co-teacher) or study in, with counts.
create or replace function public.my_classes() returns json
language sql stable security definer set search_path = public as $$
  select coalesce(json_agg(json_build_object(
      'id', c.id, 'name', c.name, 'section', c.section, 'academic_year', c.academic_year, 'description', c.description,
      'join_code', case when public.is_class_staff(c.id) or public.is_class_admin(c.id) then c.join_code end,
      'org_id', c.org_id, 'org_name', (select name from public.organizations where id = c.org_id),
      'teacher_id', c.teacher_id, 'teacher_name', (select display_name from public.accounts where id = c.teacher_id),
      'my_part', case when c.teacher_id = auth.uid() then 'class-teacher' when public.is_class_staff(c.id) then 'co-teacher' else 'student' end,
      'members', (select count(*) from public.class_members m where m.class_id = c.id),
      'created_at', c.created_at) order by c.created_at desc), '[]'::json)
  from public.classes c where public.is_class_staff(c.id) or public.is_class_member(c.id) $$;

-- A student joins a class with its 6-character code.
create or replace function public.join_class(p_code text, p_roll text default '') returns uuid
language plpgsql security definer set search_path = public as $$
declare c public.classes; o public.organizations; m public.org_members;
begin
  if auth.uid() is null then raise exception 'not-signed-in'; end if;
  if public.my_role() <> 'student' then raise exception 'only-students'; end if;
  select * into c from public.classes where join_code = upper(btrim(p_code)) and status = 'active';
  if c.id is null then
    if exists (select 1 from public.organizations where student_code = upper(btrim(p_code)) or teacher_code = upper(btrim(p_code))) then
      raise exception 'school-code';
    end if;
    raise exception 'invalid-code';
  end if;
  if c.org_id is not null then
    select * into o from public.organizations where id = c.org_id;
    select * into m from public.org_members where org_id = c.org_id and user_id = auth.uid();
    if m.user_id is not null and m.status = 'pending' then raise exception 'school-pending'; end if;
    if m.user_id is not null and m.status = 'suspended' then raise exception 'suspended'; end if;
    if m.user_id is null and not o.outside_students then raise exception 'school-only'; end if;
  end if;
  insert into public.class_members (class_id, student_id, roll_number)
  values (c.id, auth.uid(), left(coalesce(nullif(btrim(p_roll), ''), m.roll_number, ''), 30))
  on conflict (class_id, student_id) do update set roll_number = case when excluded.roll_number <> '' then excluded.roll_number else public.class_members.roll_number end;
  return c.id;
end $$;

create or replace function public.regenerate_join_code(p_class uuid) returns text
language plpgsql security definer set search_path = public as $$
declare c text;
begin
  if not (public.is_class_teacher(p_class) or public.is_class_admin(p_class)) then raise exception 'not-your-class'; end if;
  c := public.gen_join_code();
  update public.classes set join_code = c where id = p_class;
  return c;
end $$;

-- The class teacher (or the school) adds students directly.
--  • School class: pick active students of that school by id.
--  • Any class: by exact email of a student account (school classes need the student to be in the school, unless outsiders are allowed).
create or replace function public.can_manage_roster(p_class uuid) returns boolean
language sql stable security definer set search_path = public as $$ select public.is_class_teacher(p_class) or public.is_class_admin(p_class) $$;

create or replace function public.add_students(p_class uuid, p_ids uuid[]) returns int
language plpgsql security definer set search_path = public as $$
declare c public.classes; n int;
begin
  if not public.can_manage_roster(p_class) then raise exception 'not-your-class'; end if;
  select * into c from public.classes where id = p_class;
  if c.org_id is null then raise exception 'use-email-for-independent-class'; end if;
  insert into public.class_members (class_id, student_id, roll_number)
  select p_class, m.user_id, m.roll_number from public.org_members m
  where m.org_id = c.org_id and m.role = 'student' and m.status = 'active' and m.user_id = any (p_ids)
  on conflict (class_id, student_id) do nothing;
  get diagnostics n = row_count;
  return n;
end $$;

create or replace function public.add_person_by_email(p_class uuid, p_email text, p_as text default 'student', p_roll text default '') returns json
language plpgsql security definer set search_path = public as $$
declare c public.classes; o public.organizations; uid uuid; a public.accounts; om public.org_members;
begin
  if not public.can_manage_roster(p_class) then raise exception 'not-your-class'; end if;
  select * into c from public.classes where id = p_class;
  select u.id into uid from auth.users u where lower(u.email) = lower(btrim(p_email)) limit 1;
  select * into a from public.accounts where id = uid;
  if a.id is null or a.role <> p_as then raise exception 'no-%-with-that-email', p_as; end if;
  if c.org_id is not null then
    select * into o from public.organizations where id = c.org_id;
    select * into om from public.org_members where org_id = c.org_id and user_id = uid;
    if om.user_id is not null and om.status <> 'active' then raise exception 'not-active-in-school'; end if;
    if om.user_id is null and (p_as = 'teacher' or not o.outside_students) then raise exception 'not-in-school'; end if;
  end if;
  if p_as = 'student' then
    insert into public.class_members (class_id, student_id, roll_number) values (p_class, uid, left(coalesce(nullif(btrim(p_roll), ''), om.roll_number, ''), 30))
    on conflict (class_id, student_id) do nothing;
  else
    if c.teacher_id = uid then raise exception 'already-class-teacher'; end if;
    insert into public.class_teachers (class_id, teacher_id) values (p_class, uid) on conflict do nothing;
  end if;
  return json_build_object('id', uid, 'name', a.display_name);
end $$;

create or replace function public.add_coteacher(p_class uuid, p_teacher uuid) returns boolean
language plpgsql security definer set search_path = public as $$
declare c public.classes;
begin
  if not public.can_manage_roster(p_class) then raise exception 'not-your-class'; end if;
  select * into c from public.classes where id = p_class;
  if c.org_id is null or not exists (select 1 from public.org_members where org_id = c.org_id and user_id = p_teacher and role = 'teacher' and status = 'active') then
    raise exception 'teacher-not-in-school';
  end if;
  if c.teacher_id = p_teacher then return false; end if;
  insert into public.class_teachers (class_id, teacher_id) values (p_class, p_teacher) on conflict do nothing;
  return true;
end $$;

-- Staff of a class with names (for the Teachers tab and subject assignment).
create or replace function public.class_staff(p_class uuid) returns json
language sql stable security definer set search_path = public as $$
  select case when public.is_class_staff(p_class) or public.is_class_admin(p_class) or public.is_class_member(p_class) then
    (select coalesce(json_agg(json_build_object('teacher_id', x.tid, 'name', a.display_name, 'part', x.part) order by x.part desc, a.display_name), '[]'::json)
     from (select teacher_id as tid, 'class-teacher' as part from public.classes where id = p_class and teacher_id is not null
           union all select teacher_id, 'co-teacher' from public.class_teachers where class_id = p_class) x
     join public.accounts a on a.id = x.tid) end $$;

-- Used by the server (service role) to check the school's AI rule for a student.
create or replace function public.student_ai_allowed(p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select not exists (select 1 from public.org_members m join public.organizations o on o.id = m.org_id
                     where m.user_id = p_user and m.role = 'student' and m.status = 'active' and not o.allow_ai) $$;


-- ---------- 6.7b Parents ----------
-- A student has one private "family code". A parent account types it to follow that child.
-- Parents never read the tables directly: they only get what child_overview() returns
-- (attendance, topic titles ticked or not, class and teacher names, school news) and nothing else:
-- not lesson content, not other students, not the child's notes or AI keys.
create table if not exists public.student_family_codes (
  student_id uuid primary key references public.accounts (id) on delete cascade,
  code       text not null unique,
  created_at timestamptz not null default now()
);
create table if not exists public.parent_links (
  parent_id  uuid not null references public.accounts (id) on delete cascade,
  student_id uuid not null references public.accounts (id) on delete cascade,
  relation   text not null default '' check (char_length(relation) <= 30),
  created_at timestamptz not null default now(),
  primary key (parent_id, student_id),
  check (parent_id <> student_id)
);
create index if not exists parent_links_student_idx on public.parent_links (student_id);
alter table public.student_family_codes enable row level security;
alter table public.parent_links         enable row level security;
revoke all on public.student_family_codes, public.parent_links from anon, authenticated;

-- The student's code and who follows them.
create or replace function public.my_family_code() returns json
language plpgsql security definer set search_path = public as $$
declare c text;
begin
  if public.my_role() <> 'student' then raise exception 'only-students'; end if;
  select code into c from public.student_family_codes where student_id = auth.uid();
  if c is null then
    loop
      c := public.gen_code(8);
      begin insert into public.student_family_codes (student_id, code) values (auth.uid(), c); exit;
      exception when unique_violation then null; end;
    end loop;
  end if;
  return json_build_object('code', c, 'parents', (
    select coalesce(json_agg(json_build_object('id', l.parent_id, 'name', a.display_name, 'relation', l.relation, 'since', l.created_at) order by l.created_at), '[]'::json)
    from public.parent_links l join public.accounts a on a.id = l.parent_id where l.student_id = auth.uid()));
end $$;

create or replace function public.regenerate_family_code() returns text
language plpgsql security definer set search_path = public as $$
declare c text;
begin
  if public.my_role() <> 'student' then raise exception 'only-students'; end if;
  loop
    c := public.gen_code(8);
    begin
      insert into public.student_family_codes (student_id, code) values (auth.uid(), c)
      on conflict (student_id) do update set code = excluded.code, created_at = now();
      exit;
    exception when unique_violation then null; end;
  end loop;
  return c;
end $$;

-- A student can stop a parent following them at any time.
create or replace function public.unlink_parent(p_parent uuid) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if public.my_role() <> 'student' then raise exception 'only-students'; end if;
  delete from public.parent_links where student_id = auth.uid() and parent_id = p_parent;
  return found;
end $$;

-- A parent follows a child with the child's family code (up to 8 children).
create or replace function public.link_child(p_code text, p_relation text default '') returns json
language plpgsql security definer set search_path = public as $$
declare sid uuid; nm text;
begin
  if public.my_role() <> 'parent' then raise exception 'only-parents'; end if;
  select f.student_id into sid from public.student_family_codes f join public.accounts a on a.id = f.student_id
   where f.code = upper(btrim(p_code)) and a.role = 'student';
  if sid is null then raise exception 'invalid-family-code'; end if;
  if exists (select 1 from public.parent_links where parent_id = auth.uid() and student_id = sid) then raise exception 'already-following'; end if;
  if (select count(*) from public.parent_links where parent_id = auth.uid()) >= 8 then raise exception 'too-many-children'; end if;
  insert into public.parent_links (parent_id, student_id, relation) values (auth.uid(), sid, left(coalesce(btrim(p_relation), ''), 30));
  select display_name into nm from public.accounts where id = sid;
  return json_build_object('id', sid, 'name', nm);
end $$;

create or replace function public.unlink_child(p_student uuid) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if public.my_role() <> 'parent' then raise exception 'only-parents'; end if;
  delete from public.parent_links where parent_id = auth.uid() and student_id = p_student;
  return found;
end $$;

-- Children I follow (names and the school they belong to).
create or replace function public.my_children() returns json
language sql stable security definer set search_path = public as $$
  select case when public.my_role() = 'parent' then
    (select coalesce(json_agg(json_build_object(
        'id', l.student_id, 'name', a.display_name, 'relation', l.relation, 'since', l.created_at,
        'school', (select o.name from public.org_members m join public.organizations o on o.id = m.org_id
                   where m.user_id = l.student_id and m.role = 'student' and m.status = 'active' limit 1),
        'classes', (select count(*) from public.class_members cm join public.classes c on c.id = cm.class_id
                    where cm.student_id = l.student_id and c.status = 'active')
      ) order by a.display_name), '[]'::json)
     from public.parent_links l join public.accounts a on a.id = l.student_id where l.parent_id = auth.uid())
  else '[]'::json end $$;

-- Everything a parent may see about one linked child.
create or replace function public.child_overview(p_student uuid) returns json
language plpgsql stable security definer set search_path = public as $$
declare oid uuid;
begin
  if public.my_role() <> 'parent' or not exists (select 1 from public.parent_links where parent_id = auth.uid() and student_id = p_student) then
    raise exception 'not-your-child';
  end if;
  select m.org_id into oid from public.org_members m where m.user_id = p_student and m.role = 'student' and m.status = 'active' limit 1;
  return json_build_object(
    'id', p_student,
    'name', (select display_name from public.accounts where id = p_student),
    'school', (select name from public.organizations where id = oid),
    'classes', (select coalesce(json_agg(json_build_object(
        'id', c.id, 'name', c.name, 'section', c.section, 'academic_year', c.academic_year,
        'teacher_name', (select display_name from public.accounts where id = c.teacher_id),
        'roll_number', cm.roll_number,
        'day', (select json_build_object(
                  'present', count(*) filter (where r.status = 'present'), 'absent', count(*) filter (where r.status = 'absent'),
                  'leave', count(*) filter (where r.status = 'leave'), 'total', count(*))
                from public.attendance_records r join public.attendance_sessions s on s.id = r.session_id
                where r.class_id = c.id and r.student_id = p_student and s.subject_id is null),
        'recent', (select coalesce(json_agg(json_build_object('date', x.session_date, 'status', x.status, 'subject', x.subject) order by x.session_date desc, x.subject nulls first), '[]'::json)
                   from (select s.session_date, r.status, sub.name as subject
                         from public.attendance_records r join public.attendance_sessions s on s.id = r.session_id
                         left join public.class_subjects sub on sub.id = s.subject_id
                         where r.class_id = c.id and r.student_id = p_student
                         order by s.session_date desc limit 20) x),
        'subjects', (select coalesce(json_agg(json_build_object(
              'id', sub.id, 'name', sub.name, 'color', sub.color,
              'teacher_name', (select display_name from public.accounts where id = coalesce(sub.teacher_id, c.teacher_id)),
              'topics_total', (select count(*) from public.class_topics t where t.subject_id = sub.id),
              'topics_done', (select count(*) from public.topic_progress p join public.class_topics t on t.id = p.topic_id
                              where t.subject_id = sub.id and p.student_id = p_student),
              'topics', (select coalesce(json_agg(json_build_object('title', t.title,
                           'done', exists (select 1 from public.topic_progress p where p.topic_id = t.id and p.student_id = p_student))
                           order by t.position, t.created_at), '[]'::json)
                         from public.class_topics t where t.subject_id = sub.id),
              'att', (select json_build_object(
                        'present', count(*) filter (where r.status = 'present'), 'absent', count(*) filter (where r.status = 'absent'),
                        'leave', count(*) filter (where r.status = 'leave'), 'total', count(*))
                      from public.attendance_records r join public.attendance_sessions s on s.id = r.session_id
                      where s.subject_id = sub.id and r.student_id = p_student)
            ) order by sub.position, sub.created_at), '[]'::json)
            from public.class_subjects sub
            where sub.class_id = c.id
              and (sub.audience = 'all' or exists (select 1 from public.subject_students ss where ss.subject_id = sub.id and ss.student_id = p_student)))
      ) order by c.name, c.section), '[]'::json)
      from public.class_members cm join public.classes c on c.id = cm.class_id
      where cm.student_id = p_student and c.status = 'active'),
    'news', (select coalesce(json_agg(json_build_object('id', n.id, 'title', n.title, 'body', n.body, 'created_at', n.created_at) order by n.created_at desc), '[]'::json)
             from (select * from public.org_announcements where org_id = oid and audience in ('all','students') order by created_at desc limit 5) n)
  );
end $$;

-- ---------- 6.7c Linked documents, topic quizzes and special tests ----------
-- Documents are NOT stored here: a topic keeps up to 8 named links (Google Drive, OneDrive, Dropbox ...).
alter table public.class_topics add column if not exists resources jsonb not null default '[]'::jsonb;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'class_topics_resources_chk') then
    alter table public.class_topics add constraint class_topics_resources_chk
      check (jsonb_typeof(resources) = 'array' and jsonb_array_length(resources) <= 8 and pg_column_size(resources) <= 4000);
  end if;
end $$;

-- Quiz questions written by the teacher for one topic (multiple choice). Students never read this table:
-- they get the questions without answers from topic_quiz() and are graded inside submit_topic_quiz().
create table if not exists public.topic_questions (
  id          uuid        primary key default gen_random_uuid(),
  topic_id    uuid        not null,
  class_id    uuid        not null,
  position    integer     not null default 0,
  question    text        not null check (char_length(btrim(question)) between 1 and 500),
  options     jsonb       not null check (jsonb_typeof(options) = 'array' and jsonb_array_length(options) between 2 and 5 and pg_column_size(options) <= 2500),
  answer      integer     not null check (answer between 0 and 4),
  explanation text        not null default '' check (char_length(explanation) <= 500),
  created_at  timestamptz not null default now(),
  check (answer < jsonb_array_length(options)),
  foreign key (topic_id, class_id) references public.class_topics (id, class_id) on delete cascade
);
create index if not exists topic_questions_topic_idx on public.topic_questions (topic_id, position);

-- Every quiz try of a student. 'teacher' = the teacher's questions (graded here), 'ai' = a quiz the student's own AI made.
create table if not exists public.topic_quiz_attempts (
  id         uuid        primary key default gen_random_uuid(),
  topic_id   uuid        not null,
  class_id   uuid        not null,
  student_id uuid        not null default auth.uid() references public.accounts (id) on delete cascade,
  score      integer     not null check (score between 0 and 100),
  correct    integer     not null check (correct >= 0),
  total      integer     not null check (total between 1 and 50),
  source     text        not null default 'teacher' check (source in ('teacher', 'ai')),
  created_at timestamptz not null default now(),
  foreign key (topic_id, class_id) references public.class_topics (id, class_id) on delete cascade
);
create index if not exists topic_quiz_attempts_topic_idx on public.topic_quiz_attempts (topic_id, student_id);
create index if not exists topic_quiz_attempts_class_idx on public.topic_quiz_attempts (class_id);

-- A special test: opens and closes at set times, has a time limit, one attempt per student.
create table if not exists public.tests (
  id           uuid        primary key default gen_random_uuid(),
  class_id     uuid        not null,
  subject_id   uuid        not null,
  title        text        not null check (char_length(btrim(title)) between 1 and 120),
  instructions text        not null default '' check (char_length(instructions) <= 2000),
  opens_at     timestamptz not null,
  closes_at    timestamptz not null,
  duration_min integer     not null default 30 check (duration_min between 1 and 300),
  created_by   uuid        default auth.uid() references public.accounts (id) on delete set null,
  created_at   timestamptz not null default now(),
  check (closes_at > opens_at),
  foreign key (subject_id, class_id) references public.class_subjects (id, class_id) on delete cascade
);
create index if not exists tests_class_idx on public.tests (class_id, opens_at);

create table if not exists public.test_questions (
  id          uuid        primary key default gen_random_uuid(),
  test_id     uuid        not null references public.tests (id) on delete cascade,
  position    integer     not null default 0,
  question    text        not null check (char_length(btrim(question)) between 1 and 500),
  options     jsonb       not null check (jsonb_typeof(options) = 'array' and jsonb_array_length(options) between 2 and 5 and pg_column_size(options) <= 2500),
  answer      integer     not null check (answer between 0 and 4),
  created_at  timestamptz not null default now(),
  check (answer < jsonb_array_length(options))
);
create index if not exists test_questions_test_idx on public.test_questions (test_id, position);

create table if not exists public.test_attempts (
  id           uuid        primary key default gen_random_uuid(),
  test_id      uuid        not null references public.tests (id) on delete cascade,
  class_id     uuid        not null,
  student_id   uuid        not null,
  started_at   timestamptz not null default now(),
  submitted_at timestamptz,
  correct      integer,
  total        integer,
  unique (test_id, student_id),
  foreign key (class_id, student_id) references public.class_members (class_id, student_id) on delete cascade
);
create index if not exists test_attempts_class_idx on public.test_attempts (class_id);

create or replace function public.teaches_test(tid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.tests t where t.id = tid and public.teaches_subject(t.subject_id)) $$;

-- Questions of a test can only be changed before it opens (so nobody's paper changes under them).
create or replace function public.test_editable(tid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.tests t where t.id = tid and t.opens_at > now() and public.teaches_subject(t.subject_id)) $$;

-- The topic's quiz without the answers (students; the topic's teacher may preview).
create or replace function public.topic_quiz(p_topic uuid) returns json
language plpgsql stable security definer set search_path = public as $$
begin
  if not (public.can_see_topic(p_topic) or public.teaches_topic(p_topic)) then raise exception 'not-allowed' using errcode = '42501'; end if;
  return coalesce((select json_agg(json_build_object('id', q.id, 'question', q.question, 'options', q.options) order by q.position, q.created_at)
                   from public.topic_questions q where q.topic_id = p_topic), '[]'::json);
end $$;

-- Grades a quiz here, so the answers never reach the browser before the student has answered.
-- 70% or more counts as "learned", exactly like pressing "Mark as learned".
create or replace function public.submit_topic_quiz(p_topic uuid, p_answers jsonb) returns json
language plpgsql security definer set search_path = public as $$
declare v_class uuid; v_total int; v_correct int := 0; v_score int; r record; v_given int; v_ok boolean; res json[] := '{}';
begin
  select class_id into v_class from public.class_topics where id = p_topic;
  if v_class is null or not public.can_see_topic(p_topic) then raise exception 'not-allowed' using errcode = '42501'; end if;
  select count(*) into v_total from public.topic_questions where topic_id = p_topic;
  if v_total = 0 then raise exception 'no-questions' using errcode = 'P0001'; end if;
  for r in select * from public.topic_questions where topic_id = p_topic order by position, created_at loop
    v_given := case when (p_answers ->> r.id::text) ~ '^[0-4]$' then (p_answers ->> r.id::text)::int else null end;
    v_ok := v_given is not null and v_given = r.answer;
    if v_ok then v_correct := v_correct + 1; end if;
    res := res || json_build_object('id', r.id, 'given', v_given, 'answer', r.answer, 'correct', v_ok, 'explanation', r.explanation);
  end loop;
  v_score := round(v_correct * 100.0 / v_total);
  insert into public.topic_quiz_attempts (topic_id, class_id, student_id, score, correct, total, source)
    values (p_topic, v_class, auth.uid(), v_score, v_correct, v_total, 'teacher');
  if v_score >= 70 then
    insert into public.topic_progress (topic_id, class_id, student_id) values (p_topic, v_class, auth.uid()) on conflict do nothing;
  end if;
  return json_build_object('score', v_score, 'correct', v_correct, 'total', v_total, 'passed', v_score >= 70, 'results', to_json(res));
end $$;

-- A quiz made by the student's own AI from the lesson (nothing to grade here, so the score is the student's own report).
create or replace function public.record_ai_quiz(p_topic uuid, p_correct integer, p_total integer) returns json
language plpgsql security definer set search_path = public as $$
declare v_class uuid; v_score int;
begin
  select class_id into v_class from public.class_topics where id = p_topic;
  if v_class is null or not public.can_see_topic(p_topic) then raise exception 'not-allowed' using errcode = '42501'; end if;
  if p_total is null or p_total < 1 or p_total > 20 or p_correct is null or p_correct < 0 or p_correct > p_total then raise exception 'invalid' using errcode = 'P0001'; end if;
  v_score := round(p_correct * 100.0 / p_total);
  insert into public.topic_quiz_attempts (topic_id, class_id, student_id, score, correct, total, source)
    values (p_topic, v_class, auth.uid(), v_score, p_correct, p_total, 'ai');
  if v_score >= 70 then
    insert into public.topic_progress (topic_id, class_id, student_id) values (p_topic, v_class, auth.uid()) on conflict do nothing;
  end if;
  return json_build_object('score', v_score, 'passed', v_score >= 70);
end $$;

-- Starts (or resumes) a student's one attempt at a test; returns the questions without answers.
create or replace function public.start_test(p_test uuid) returns json
language plpgsql security definer set search_path = public as $$
declare t record; a record; v_end timestamptz;
begin
  select * into t from public.tests where id = p_test;
  if not found or not public.can_see_subject(t.subject_id) then raise exception 'not-allowed' using errcode = '42501'; end if;
  if now() < t.opens_at then raise exception 'not-open-yet' using errcode = 'P0001'; end if;
  select * into a from public.test_attempts where test_id = p_test and student_id = auth.uid();
  if found and a.submitted_at is not null then raise exception 'already-done' using errcode = 'P0001'; end if;
  if not found then
    if now() >= t.closes_at then raise exception 'closed' using errcode = 'P0001'; end if;
    if not exists (select 1 from public.test_questions where test_id = p_test) then raise exception 'no-questions' using errcode = 'P0001'; end if;
    insert into public.test_attempts (test_id, class_id, student_id) values (p_test, t.class_id, auth.uid()) returning * into a;
  end if;
  v_end := least(t.closes_at, a.started_at + make_interval(mins => t.duration_min));
  if now() > v_end then raise exception 'time-over' using errcode = 'P0001'; end if;
  return json_build_object('title', t.title, 'instructions', t.instructions, 'ends_at', v_end,
    'questions', coalesce((select json_agg(json_build_object('id', q.id, 'question', q.question, 'options', q.options) order by q.position, q.created_at)
                           from public.test_questions q where q.test_id = p_test), '[]'::json));
end $$;

create or replace function public.submit_test(p_test uuid, p_answers jsonb) returns json
language plpgsql security definer set search_path = public as $$
declare t record; a record; v_end timestamptz; v_total int; v_correct int;
begin
  select * into t from public.tests where id = p_test;
  if not found or not public.can_see_subject(t.subject_id) then raise exception 'not-allowed' using errcode = '42501'; end if;
  select * into a from public.test_attempts where test_id = p_test and student_id = auth.uid();
  if not found then raise exception 'not-started' using errcode = 'P0001'; end if;
  if a.submitted_at is not null then raise exception 'already-done' using errcode = 'P0001'; end if;
  v_end := least(t.closes_at, a.started_at + make_interval(mins => t.duration_min));
  if now() > v_end + interval '90 seconds' then raise exception 'time-over' using errcode = 'P0001'; end if;
  select count(*), count(*) filter (where (p_answers ->> q.id::text) ~ '^[0-4]$' and (p_answers ->> q.id::text)::int = q.answer)
    into v_total, v_correct from public.test_questions q where q.test_id = p_test;
  update public.test_attempts set submitted_at = now(), correct = v_correct, total = v_total where id = a.id;
  return json_build_object('correct', v_correct, 'total', v_total);
end $$;

-- ---------- 6.7d Timetable, assignments, messages, fees, family codes for the school ----------
create table if not exists public.timetable_slots (
  id         uuid        primary key default gen_random_uuid(),
  class_id   uuid        not null references public.classes (id) on delete cascade,
  subject_id uuid,
  title      text        not null default '' check (char_length(title) <= 80),
  day        smallint    not null check (day between 1 and 7),          -- 1 = Monday ... 7 = Sunday
  start_min  smallint    not null check (start_min between 0 and 1439),  -- minutes after midnight
  end_min    smallint    not null check (end_min between 1 and 1440),
  room       text        not null default '' check (char_length(room) <= 30),
  created_at timestamptz not null default now(),
  check (end_min > start_min),
  check (subject_id is not null or char_length(btrim(title)) > 0),
  foreign key (subject_id, class_id) references public.class_subjects (id, class_id) on delete cascade
);
create index if not exists timetable_class_idx on public.timetable_slots (class_id, day, start_min);

create table if not exists public.assignments (
  id         uuid        primary key default gen_random_uuid(),
  class_id   uuid        not null,
  subject_id uuid        not null,
  title      text        not null check (char_length(btrim(title)) between 1 and 150),
  details    text        not null default '' check (char_length(details) <= 2000),
  link       text        not null default '' check (char_length(link) <= 500),
  kind       text        not null default 'task' check (kind in ('task','quiz')),
  topic_id   uuid        references public.class_topics (id) on delete cascade,   -- a 'quiz' assignment points at a topic's quiz
  due_at     timestamptz not null,
  created_by uuid        default auth.uid() references public.accounts (id) on delete set null,
  created_at timestamptz not null default now(),
  check (kind <> 'quiz' or topic_id is not null),
  foreign key (subject_id, class_id) references public.class_subjects (id, class_id) on delete cascade
);
create index if not exists assignments_class_idx on public.assignments (class_id, due_at);

create table if not exists public.assignment_done (
  assignment_id uuid        not null references public.assignments (id) on delete cascade,
  class_id      uuid        not null,
  student_id    uuid        not null default auth.uid(),
  note          text        not null default '' check (char_length(note) <= 300),   -- e.g. a Drive link to the work
  done_at       timestamptz not null default now(),
  primary key (assignment_id, student_id),
  foreign key (class_id, student_id) references public.class_members (class_id, student_id) on delete cascade
);

create or replace function public.teaches_assignment(aid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.assignments a where a.id = aid and public.teaches_subject(a.subject_id)) $$;
create or replace function public.can_see_assignment(aid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.assignments a where a.id = aid and a.kind = 'task' and public.can_see_subject(a.subject_id)) $$;
create or replace function public.assignment_done_fill() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  select class_id into new.class_id from public.assignments where id = new.assignment_id;
  return new;
end $$;
drop trigger if exists assignment_done_fill on public.assignment_done;
create trigger assignment_done_fill before insert on public.assignment_done for each row execute function public.assignment_done_fill();

-- Private messages: a thread is (class, student, party, teacher). The party is the student or one linked parent.
create table if not exists public.messages (
  id         uuid        primary key default gen_random_uuid(),
  class_id   uuid        not null references public.classes (id) on delete cascade,
  student_id uuid        not null references public.accounts (id) on delete cascade,
  party_id   uuid        not null references public.accounts (id) on delete cascade,
  teacher_id uuid        not null references public.accounts (id) on delete cascade,
  sender_id  uuid        not null references public.accounts (id) on delete cascade,
  body       text        not null check (char_length(btrim(body)) between 1 and 1000),
  created_at timestamptz not null default now(),
  read_at    timestamptz,
  check (sender_id in (party_id, teacher_id))
);
create index if not exists messages_teacher_idx on public.messages (teacher_id, created_at desc);
create index if not exists messages_party_idx   on public.messages (party_id, created_at desc);
create index if not exists messages_class_idx   on public.messages (class_id, created_at desc);

create or replace function public.msg_ok(cid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select not exists (select 1 from public.classes c join public.organizations o on o.id = c.org_id where c.id = cid and not o.messaging_on) $$;

create or replace function public.send_message(p_class uuid, p_student uuid, p_party uuid, p_teacher uuid, p_body text) returns json
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); v_id uuid; b text := btrim(coalesce(p_body, ''));
begin
  if me is null or me not in (p_party, p_teacher) then raise exception 'not-allowed' using errcode = '42501'; end if;
  if char_length(b) = 0 or char_length(b) > 1000 then raise exception 'invalid' using errcode = 'P0001'; end if;
  if not public.msg_ok(p_class) then raise exception 'messaging-off' using errcode = 'P0001'; end if;
  if not exists (select 1 from public.classes c where c.id = p_class and (c.teacher_id = p_teacher
       or exists (select 1 from public.class_teachers t where t.class_id = c.id and t.teacher_id = p_teacher))) then raise exception 'not-allowed' using errcode = '42501'; end if;
  if not exists (select 1 from public.class_members where class_id = p_class and student_id = p_student) then raise exception 'not-allowed' using errcode = '42501'; end if;
  if p_party <> p_student and not exists (select 1 from public.parent_links where parent_id = p_party and student_id = p_student) then raise exception 'not-allowed' using errcode = '42501'; end if;
  if not public.class_ok_for(p_class, me) then raise exception 'not-allowed' using errcode = '42501'; end if;
  if (select count(*) from public.messages where sender_id = me and created_at > now() - interval '1 hour') >= 40 then raise exception 'too-many-messages' using errcode = 'P0001'; end if;
  insert into public.messages (class_id, student_id, party_id, teacher_id, sender_id, body) values (p_class, p_student, p_party, p_teacher, me, b) returning id into v_id;
  return json_build_object('id', v_id);
end $$;

create or replace function public.mark_thread_read(p_class uuid, p_student uuid, p_party uuid, p_teacher uuid) returns void
language sql security definer set search_path = public as $$
  update public.messages set read_at = now()
  where class_id = p_class and student_id = p_student and party_id = p_party and teacher_id = p_teacher
    and sender_id <> auth.uid() and read_at is null and auth.uid() in (party_id, teacher_id) $$;

-- My conversations, newest first (or, for the school's admin, every conversation of one school's classes).
create or replace function public.message_threads(p_org uuid default null) returns json
language plpgsql stable security definer set search_path = public as $$
begin
  if p_org is not null and not public.is_org_admin(p_org) then raise exception 'not-allowed' using errcode = '42501'; end if;
  return coalesce((select json_agg(t order by (t->>'last_at') desc) from (
    select json_build_object('class_id', m.class_id, 'class_name', c.name, 'student_id', m.student_id, 'student_name', st.display_name,
      'party_id', m.party_id, 'party_name', pa.display_name, 'teacher_id', m.teacher_id, 'teacher_name', te.display_name,
      'last_at', max(m.created_at), 'last_body', (array_agg(m.body order by m.created_at desc))[1], 'count', count(*),
      'unread', count(*) filter (where m.sender_id <> auth.uid() and m.read_at is null and auth.uid() in (m.party_id, m.teacher_id))) as t
    from public.messages m
      join public.classes c on c.id = m.class_id
      join public.accounts st on st.id = m.student_id join public.accounts pa on pa.id = m.party_id join public.accounts te on te.id = m.teacher_id
    where (p_org is null and auth.uid() in (m.party_id, m.teacher_id)) or (p_org is not null and c.org_id = p_org)
    group by m.class_id, c.name, m.student_id, st.display_name, m.party_id, pa.display_name, m.teacher_id, te.display_name) q), '[]'::json);
end $$;

-- Who I may start a conversation with.
create or replace function public.message_contacts() returns json
language plpgsql stable security definer set search_path = public as $$
declare me uuid := auth.uid(); r text := public.my_role(); res json;
begin
  if r = 'student' then
    select coalesce(json_agg(json_build_object('class_id', c.id, 'class_name', c.name, 'student_id', me, 'student_name', null, 'party_id', me, 'teacher_id', tt.tid, 'teacher_name', a.display_name, 'label', 'Teacher ' || a.display_name)), '[]'::json) into res
    from public.class_members cm join public.classes c on c.id = cm.class_id and public.msg_ok(c.id)
      cross join lateral (select c.teacher_id as tid where c.teacher_id is not null union select t.teacher_id from public.class_teachers t where t.class_id = c.id) tt
      join public.accounts a on a.id = tt.tid
    where cm.student_id = me;
  elsif r = 'parent' then
    select coalesce(json_agg(json_build_object('class_id', c.id, 'class_name', c.name, 'student_id', l.student_id, 'student_name', s.display_name, 'party_id', me, 'teacher_id', tt.tid, 'teacher_name', a.display_name, 'label', 'Teacher ' || a.display_name || ' (about ' || s.display_name || ')')), '[]'::json) into res
    from public.parent_links l join public.accounts s on s.id = l.student_id
      join public.class_members cm on cm.student_id = l.student_id join public.classes c on c.id = cm.class_id and public.msg_ok(c.id)
      cross join lateral (select c.teacher_id as tid where c.teacher_id is not null union select t.teacher_id from public.class_teachers t where t.class_id = c.id) tt
      join public.accounts a on a.id = tt.tid
    where l.parent_id = me;
  elsif r = 'teacher' then
    select coalesce(json_agg(x), '[]'::json) into res from (
      select json_build_object('class_id', c.id, 'class_name', c.name, 'student_id', cm.student_id, 'student_name', s.display_name, 'party_id', cm.student_id, 'teacher_id', me, 'teacher_name', null, 'label', s.display_name) as x
      from public.classes c join public.class_members cm on cm.class_id = c.id join public.accounts s on s.id = cm.student_id
      where public.msg_ok(c.id) and (c.teacher_id = me or exists (select 1 from public.class_teachers t where t.class_id = c.id and t.teacher_id = me))
      union all
      select json_build_object('class_id', c.id, 'class_name', c.name, 'student_id', cm.student_id, 'student_name', s.display_name, 'party_id', l.parent_id, 'teacher_id', me, 'teacher_name', null, 'label', 'Parent of ' || s.display_name || ' (' || p.display_name || ')')
      from public.classes c join public.class_members cm on cm.class_id = c.id join public.accounts s on s.id = cm.student_id
        join public.parent_links l on l.student_id = cm.student_id join public.accounts p on p.id = l.parent_id
      where public.msg_ok(c.id) and (c.teacher_id = me or exists (select 1 from public.class_teachers t where t.class_id = c.id and t.teacher_id = me))
      limit 1500) q;
  else res := '[]'::json; end if;
  return res;
end $$;

-- Fees: the school records what is due and what was paid. No money moves through Taleem Nest.
create sequence if not exists public.receipt_seq;
create table if not exists public.fees (
  id         uuid        primary key default gen_random_uuid(),
  org_id     uuid        not null references public.organizations (id) on delete cascade,
  student_id uuid        not null references public.accounts (id) on delete cascade,
  class_id   uuid        references public.classes (id) on delete set null,
  title      text        not null check (char_length(btrim(title)) between 1 and 100),
  amount     integer     not null check (amount > 0 and amount <= 10000000),
  due_date   date        not null,
  created_by uuid        default auth.uid() references public.accounts (id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists fees_org_idx on public.fees (org_id, due_date);
create index if not exists fees_student_idx on public.fees (student_id);
create table if not exists public.fee_payments (
  id          uuid        primary key default gen_random_uuid(),
  fee_id      uuid        not null references public.fees (id) on delete cascade,
  org_id      uuid        not null references public.organizations (id) on delete cascade,
  amount      integer     not null check (amount > 0 and amount <= 10000000),
  paid_on     date        not null default current_date,
  method      text        not null default 'cash' check (method in ('cash','bank','online','other')),
  note        text        not null default '' check (char_length(note) <= 200),
  receipt_no  text        not null,
  recorded_by uuid        default auth.uid() references public.accounts (id) on delete set null,
  voided_at   timestamptz,
  void_reason text        not null default '' check (char_length(void_reason) <= 200),
  created_at  timestamptz not null default now()
);
create index if not exists fee_payments_fee_idx on public.fee_payments (fee_id);

create or replace function public.create_fees(p_org uuid, p_class uuid, p_title text, p_amount integer, p_due date) returns integer
language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  if not public.is_org_admin(p_org) then raise exception 'not-allowed' using errcode = '42501'; end if;
  if p_amount is null or p_amount < 1 or p_amount > 10000000 or char_length(btrim(coalesce(p_title, ''))) = 0 or p_due is null then raise exception 'invalid' using errcode = 'P0001'; end if;
  if p_class is not null and not exists (select 1 from public.classes where id = p_class and org_id = p_org) then raise exception 'not-allowed' using errcode = '42501'; end if;
  insert into public.fees (org_id, student_id, class_id, title, amount, due_date)
    select p_org, m.user_id, p_class, btrim(p_title), p_amount, p_due
    from public.org_members m
    where m.org_id = p_org and m.role = 'student' and m.status = 'active'
      and (p_class is null or exists (select 1 from public.class_members cm where cm.class_id = p_class and cm.student_id = m.user_id))
    limit 3000;
  get diagnostics n = row_count;
  return n;
end $$;

-- One fee per chosen student, each with their own amount (the school picks the students and the amounts).
create or replace function public.create_fee_list(p_org uuid, p_title text, p_due date, p_items jsonb) returns integer
language plpgsql security definer set search_path = public as $$
declare it jsonb; n integer := 0; sid uuid; cid uuid; amt integer;
begin
  if not public.is_org_admin(p_org) then raise exception 'not-allowed' using errcode = '42501'; end if;
  if char_length(btrim(coalesce(p_title, ''))) = 0 or p_due is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 or jsonb_array_length(p_items) > 3000 then raise exception 'invalid' using errcode = 'P0001'; end if;
  for it in select * from jsonb_array_elements(p_items) loop
    sid := nullif(it->>'student_id', '')::uuid; cid := nullif(it->>'class_id', '')::uuid; amt := (it->>'amount')::integer;
    if sid is null or amt is null or amt < 1 or amt > 10000000 then raise exception 'invalid' using errcode = 'P0001'; end if;
    if not exists (select 1 from public.org_members where org_id = p_org and user_id = sid and role = 'student' and status = 'active') then raise exception 'not-allowed' using errcode = '42501'; end if;
    if cid is not null and not exists (select 1 from public.classes where id = cid and org_id = p_org) then raise exception 'not-allowed' using errcode = '42501'; end if;
    insert into public.fees (org_id, student_id, class_id, title, amount, due_date) values (p_org, sid, cid, btrim(p_title), amt, p_due);
    n := n + 1;
  end loop;
  return n;
end $$;

create or replace function public.record_payment(p_fee uuid, p_amount integer, p_method text, p_note text, p_paid_on date) returns json
language plpgsql security definer set search_path = public as $$
declare f public.fees; paid integer; v_no text; v_id uuid;
begin
  select * into f from public.fees where id = p_fee for update;
  if not found or not public.is_org_admin(f.org_id) then raise exception 'not-allowed' using errcode = '42501'; end if;
  if p_amount is null or p_amount < 1 then raise exception 'invalid' using errcode = 'P0001'; end if;
  select coalesce(sum(amount), 0) into paid from public.fee_payments where fee_id = p_fee and voided_at is null;
  if paid + p_amount > f.amount then raise exception 'overpaid' using errcode = 'P0001'; end if;
  v_no := 'R-' || to_char(nextval('public.receipt_seq'), 'FM000000');
  insert into public.fee_payments (fee_id, org_id, amount, paid_on, method, note, receipt_no)
    values (p_fee, f.org_id, p_amount, coalesce(p_paid_on, current_date), coalesce(nullif(p_method, ''), 'cash'), left(coalesce(p_note, ''), 200), v_no) returning id into v_id;
  return json_build_object('id', v_id, 'receipt_no', v_no);
end $$;

create or replace function public.void_payment(p_payment uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare pm public.fee_payments;
begin
  select * into pm from public.fee_payments where id = p_payment;
  if not found or not public.is_org_admin(pm.org_id) then raise exception 'not-allowed' using errcode = '42501'; end if;
  update public.fee_payments set voided_at = now(), void_reason = left(coalesce(p_reason, ''), 200) where id = p_payment and voided_at is null;
end $$;

create or replace function public.delete_fee(p_fee uuid) returns void
language plpgsql security definer set search_path = public as $$
declare f public.fees;
begin
  select * into f from public.fees where id = p_fee;
  if not found or not public.is_org_admin(f.org_id) then raise exception 'not-allowed' using errcode = '42501'; end if;
  if exists (select 1 from public.fee_payments where fee_id = p_fee) then raise exception 'has-payments' using errcode = 'P0001'; end if;
  delete from public.fees where id = p_fee;
end $$;

-- Fees with how much is paid. Not callable directly: org_fees / my_fees / child_fees check who is asking.
create or replace function public.fee_rows(p_where_org uuid, p_student uuid) returns json
language sql stable security definer set search_path = public as $$
  select coalesce(json_agg(json_build_object('id', f.id, 'student_id', f.student_id, 'student_name', a.display_name, 'roll_number', coalesce(m.roll_number, ''),
      'grade', coalesce(m.grade, ''), 'class_id', f.class_id, 'class_name', c.name, 'title', f.title, 'amount', f.amount, 'due_date', f.due_date,
      'paid', coalesce((select sum(p.amount) from public.fee_payments p where p.fee_id = f.id and p.voided_at is null), 0),
      'payments', coalesce((select json_agg(json_build_object('id', p.id, 'amount', p.amount, 'paid_on', p.paid_on, 'method', p.method, 'note', p.note, 'receipt_no', p.receipt_no,
                   'voided', p.voided_at is not null, 'void_reason', p.void_reason) order by p.created_at) from public.fee_payments p where p.fee_id = f.id), '[]'::json))
    order by f.due_date, a.display_name), '[]'::json)
  from public.fees f join public.accounts a on a.id = f.student_id
    left join public.classes c on c.id = f.class_id
    left join public.org_members m on m.org_id = f.org_id and m.user_id = f.student_id
  where (p_where_org is not null and f.org_id = p_where_org) or (p_where_org is null and f.student_id = p_student) $$;
revoke all on function public.fee_rows(uuid, uuid) from public, anon, authenticated;

create or replace function public.org_fees(p_org uuid) returns json
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_org_admin(p_org) then raise exception 'not-allowed' using errcode = '42501'; end if;
  return public.fee_rows(p_org, null);
end $$;
create or replace function public.my_fees() returns json
language plpgsql stable security definer set search_path = public as $$
begin return public.fee_rows(null, auth.uid()); end $$;
create or replace function public.child_fees(p_child uuid) returns json
language plpgsql stable security definer set search_path = public as $$
begin
  if not exists (select 1 from public.parent_links where parent_id = auth.uid() and student_id = p_child) then raise exception 'not-your-child' using errcode = '42501'; end if;
  return public.fee_rows(null, p_child);
end $$;

-- The school sees (and can reset) the family codes of its own students, and which parents follow them.
create or replace function public.org_family_codes(p_org uuid) returns json
language plpgsql security definer set search_path = public as $$
declare r record; c text;
begin
  if not public.is_org_admin(p_org) then raise exception 'not-allowed' using errcode = '42501'; end if;
  for r in select m.user_id from public.org_members m where m.org_id = p_org and m.role = 'student' and m.status = 'active'
             and not exists (select 1 from public.student_family_codes f where f.student_id = m.user_id) loop
    loop
      c := public.gen_code(8);
      begin insert into public.student_family_codes (student_id, code) values (r.user_id, c); exit;
      exception when unique_violation then null; end;
    end loop;
  end loop;
  return coalesce((select json_agg(json_build_object('student_id', m.user_id, 'name', a.display_name, 'roll_number', m.roll_number, 'grade', m.grade, 'code', f.code,
      'parents', coalesce((select json_agg(json_build_object('id', l.parent_id, 'name', pa.display_name, 'relation', l.relation) order by l.created_at)
                 from public.parent_links l join public.accounts pa on pa.id = l.parent_id where l.student_id = m.user_id), '[]'::json)) order by a.display_name)
    from public.org_members m join public.accounts a on a.id = m.user_id join public.student_family_codes f on f.student_id = m.user_id
    where m.org_id = p_org and m.role = 'student' and m.status = 'active'), '[]'::json);
end $$;

create or replace function public.org_reset_family_code(p_org uuid, p_student uuid) returns text
language plpgsql security definer set search_path = public as $$
declare c text;
begin
  if not public.is_org_admin(p_org) or not exists (select 1 from public.org_members where org_id = p_org and user_id = p_student and role = 'student') then raise exception 'not-allowed' using errcode = '42501'; end if;
  loop
    c := public.gen_code(8);
    begin
      insert into public.student_family_codes (student_id, code) values (p_student, c)
      on conflict (student_id) do update set code = excluded.code, created_at = now();
      exit;
    exception when unique_violation then null; end;
  end loop;
  return c;
end $$;

create or replace function public.org_unlink_parent(p_org uuid, p_student uuid, p_parent uuid) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_org_admin(p_org) or not exists (select 1 from public.org_members where org_id = p_org and user_id = p_student and role = 'student') then raise exception 'not-allowed' using errcode = '42501'; end if;
  delete from public.parent_links where parent_id = p_parent and student_id = p_student;
  return found;
end $$;

-- ---------- 6.8 Row Level Security ----------
alter table public.accounts            enable row level security;
alter table public.organizations       enable row level security;
alter table public.org_members         enable row level security;
alter table public.org_invites         enable row level security;
alter table public.org_announcements   enable row level security;
alter table public.classes             enable row level security;
alter table public.class_teachers      enable row level security;
alter table public.class_members       enable row level security;
alter table public.class_subjects      enable row level security;
alter table public.class_topics        enable row level security;
alter table public.subject_students    enable row level security;
alter table public.topic_progress      enable row level security;
alter table public.attendance_sessions enable row level security;
alter table public.attendance_records  enable row level security;
alter table public.topic_questions     enable row level security;
alter table public.topic_quiz_attempts enable row level security;
alter table public.tests               enable row level security;
alter table public.test_questions      enable row level security;
alter table public.test_attempts       enable row level security;
alter table public.timetable_slots    enable row level security;
alter table public.assignments        enable row level security;
alter table public.assignment_done    enable row level security;
alter table public.messages           enable row level security;
alter table public.fees               enable row level security;
alter table public.fee_payments       enable row level security;

do $$ declare r record; begin
  for r in select schemaname, tablename, policyname from pg_policies
           where schemaname = 'public' and tablename in ('accounts','organizations','org_members','org_invites','org_announcements','classes',
             'class_teachers','class_members','class_subjects','class_topics','subject_students','topic_progress','attendance_sessions','attendance_records',
             'topic_questions','topic_quiz_attempts','tests','test_questions','test_attempts',
             'timetable_slots','assignments','assignment_done','messages','fees','fee_payments')
  loop execute format('drop policy %I on %I.%I', r.policyname, r.schemaname, r.tablename); end loop;
end $$;

create policy "accounts: read"      on public.accounts for select to authenticated using (public.can_see_account(id));
create policy "accounts: edit self" on public.accounts for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- schools: the admin manages; members can read the name (the codes are not readable as columns, see grants).
create policy "orgs: read"   on public.organizations for select to authenticated
  using (owner_id = (select auth.uid()) or exists (select 1 from public.org_members m where m.org_id = organizations.id and m.user_id = (select auth.uid())));
create policy "orgs: update" on public.organizations for update to authenticated using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy "orgs: delete" on public.organizations for delete to authenticated using (owner_id = (select auth.uid()));

create policy "members: read"   on public.org_members for select to authenticated using (user_id = (select auth.uid()) or public.is_org_admin(org_id));
create policy "members: update" on public.org_members for update to authenticated using (public.is_org_admin(org_id)) with check (public.is_org_admin(org_id));
create policy "members: delete" on public.org_members for delete to authenticated using (user_id = (select auth.uid()) or public.is_org_admin(org_id));

create policy "invites: admin all" on public.org_invites for all to authenticated using (public.is_org_admin(org_id)) with check (public.is_org_admin(org_id));

create policy "news: read" on public.org_announcements for select to authenticated using (
  public.is_org_admin(org_id) or (audience = 'all' and public.org_role_of(org_id, (select auth.uid())) is not null)
  or (audience = 'teachers' and public.org_role_of(org_id, (select auth.uid())) = 'teacher')
  or (audience = 'students' and public.org_role_of(org_id, (select auth.uid())) = 'student'));
create policy "news: write"  on public.org_announcements for insert to authenticated with check (public.is_org_admin(org_id));
create policy "news: delete" on public.org_announcements for delete to authenticated using (public.is_org_admin(org_id));

create policy "classes: read" on public.classes for select to authenticated
  using ((teacher_id = (select auth.uid()) and public.class_ok_for(id, (select auth.uid())))
         or public.is_class_staff(id) or public.is_class_member(id) or (org_id is not null and public.is_org_admin(org_id)));
create policy "classes: create" on public.classes for insert to authenticated with check (
  (org_id is null and public.my_role() = 'teacher')
  or (org_id is not null and public.is_org_admin(org_id))
  or (org_id is not null and public.org_role_of(org_id, (select auth.uid())) = 'teacher' and teacher_id = (select auth.uid())
      and exists (select 1 from public.organizations o where o.id = org_id and o.teachers_create_classes)));
create policy "classes: update" on public.classes for update to authenticated
  using (public.is_class_teacher(id) or (org_id is not null and public.is_org_admin(org_id)))
  with check (public.is_class_teacher(id) or (org_id is not null and public.is_org_admin(org_id)));
create policy "classes: delete" on public.classes for delete to authenticated
  using (public.is_class_teacher(id) or (org_id is not null and public.is_org_admin(org_id)));

create policy "co-teachers: read"   on public.class_teachers for select to authenticated using (public.is_class_staff(class_id) or public.is_class_admin(class_id));
create policy "co-teachers: remove" on public.class_teachers for delete to authenticated
  using (public.can_manage_roster(class_id) or teacher_id = (select auth.uid()));

create policy "roster: read"   on public.class_members for select to authenticated
  using (student_id = (select auth.uid()) or public.is_class_staff(class_id) or public.is_class_admin(class_id));
create policy "roster: remove" on public.class_members for delete to authenticated
  using (student_id = (select auth.uid()) or public.can_manage_roster(class_id));
create policy "roster: roll"   on public.class_members for update to authenticated
  using (public.can_manage_roster(class_id)) with check (public.can_manage_roster(class_id));

create policy "subjects: read"   on public.class_subjects for select to authenticated
  using (public.is_class_staff(class_id) or public.is_class_admin(class_id) or public.can_see_subject(id));
create policy "subjects: create" on public.class_subjects for insert to authenticated
  with check (public.is_class_staff(class_id) or public.is_class_admin(class_id));
create policy "subjects: update" on public.class_subjects for update to authenticated
  using (public.teaches_subject(id) or public.is_class_teacher(class_id) or public.is_class_admin(class_id))
  with check (public.is_class_staff(class_id) or public.is_class_admin(class_id));
create policy "subjects: delete" on public.class_subjects for delete to authenticated
  using (public.is_class_teacher(class_id) or public.is_class_admin(class_id) or public.teaches_subject(id));

create policy "topics: read"   on public.class_topics for select to authenticated using (public.is_class_staff(class_id) or public.can_see_subject(subject_id));
create policy "topics: create" on public.class_topics for insert to authenticated with check (public.teaches_subject(subject_id));
create policy "topics: update" on public.class_topics for update to authenticated using (public.teaches_subject(subject_id)) with check (public.teaches_subject(subject_id));
create policy "topics: delete" on public.class_topics for delete to authenticated using (public.teaches_subject(subject_id));

create policy "audience: read"   on public.subject_students for select to authenticated using (public.teaches_subject(subject_id) or student_id = (select auth.uid()));
create policy "audience: add"    on public.subject_students for insert to authenticated with check (public.teaches_subject(subject_id));
create policy "audience: remove" on public.subject_students for delete to authenticated using (public.teaches_subject(subject_id));

-- Progress: the student, and only the teacher of that topic's subject.
create policy "progress: read"   on public.topic_progress for select to authenticated using (student_id = (select auth.uid())
  or (public.teaches_topic(topic_id) and exists (select 1 from public.class_members m where m.class_id = topic_progress.class_id and m.student_id = topic_progress.student_id)));
create policy "progress: insert" on public.topic_progress for insert to authenticated
  with check (student_id = (select auth.uid()) and public.is_class_member(class_id) and public.can_see_topic(topic_id));
create policy "progress: delete" on public.topic_progress for delete to authenticated using (student_id = (select auth.uid()));

-- Attendance: whole-day by the class teacher, a subject by its teacher; a student sees only their own.
create policy "sessions: read" on public.attendance_sessions for select to authenticated using (
  public.can_mark(class_id, subject_id) or (public.is_class_member(class_id) and (subject_id is null or public.can_see_subject(subject_id))));
create policy "sessions: insert" on public.attendance_sessions for insert to authenticated with check (public.can_mark(class_id, subject_id));
create policy "sessions: update" on public.attendance_sessions for update to authenticated using (public.can_mark(class_id, subject_id)) with check (public.can_mark(class_id, subject_id));
create policy "sessions: delete" on public.attendance_sessions for delete to authenticated using (public.can_mark(class_id, subject_id));
create policy "records: read"   on public.attendance_records for select to authenticated
  using (public.can_mark_session(session_id) or (student_id = (select auth.uid()) and public.is_class_member(class_id)));
create policy "records: insert" on public.attendance_records for insert to authenticated with check (public.can_mark_session(session_id));
create policy "records: update" on public.attendance_records for update to authenticated using (public.can_mark_session(session_id)) with check (public.can_mark_session(session_id));
create policy "records: delete" on public.attendance_records for delete to authenticated using (public.can_mark_session(session_id));

-- Quizzes and tests: only the teacher of the subject writes; students read questions only through the functions above.
create policy "tq: read"   on public.topic_questions for select to authenticated using (public.teaches_topic(topic_id));
create policy "tq: add"    on public.topic_questions for insert to authenticated with check (public.teaches_topic(topic_id));
create policy "tq: edit"   on public.topic_questions for update to authenticated using (public.teaches_topic(topic_id)) with check (public.teaches_topic(topic_id));
create policy "tq: remove" on public.topic_questions for delete to authenticated using (public.teaches_topic(topic_id));
create policy "tqa: read"  on public.topic_quiz_attempts for select to authenticated using (student_id = (select auth.uid())
  or (public.teaches_topic(topic_id) and exists (select 1 from public.class_members m where m.class_id = topic_quiz_attempts.class_id and m.student_id = topic_quiz_attempts.student_id)));
create policy "tests: read"   on public.tests for select to authenticated using (public.teaches_subject(subject_id) or public.can_see_subject(subject_id));
create policy "tests: add"    on public.tests for insert to authenticated with check (public.teaches_subject(subject_id));
create policy "tests: edit"   on public.tests for update to authenticated using (public.teaches_subject(subject_id)) with check (public.teaches_subject(subject_id));
create policy "tests: remove" on public.tests for delete to authenticated using (public.teaches_subject(subject_id));
create policy "testq: read"   on public.test_questions for select to authenticated using (public.teaches_test(test_id));
create policy "testq: add"    on public.test_questions for insert to authenticated with check (public.test_editable(test_id));
create policy "testq: edit"   on public.test_questions for update to authenticated using (public.test_editable(test_id)) with check (public.test_editable(test_id));
create policy "testq: remove" on public.test_questions for delete to authenticated using (public.test_editable(test_id));
create policy "testa: read"   on public.test_attempts for select to authenticated using (student_id = (select auth.uid()) or public.teaches_test(test_id));

-- Timetable: the class teacher and the school edit it; students and the class's teachers read it.
create policy "tt: read"   on public.timetable_slots for select to authenticated using (public.is_class_member(class_id) or public.is_class_staff(class_id) or public.is_class_admin(class_id));
create policy "tt: add"    on public.timetable_slots for insert to authenticated with check (public.is_class_teacher(class_id) or public.is_class_admin(class_id));
create policy "tt: edit"   on public.timetable_slots for update to authenticated using (public.is_class_teacher(class_id) or public.is_class_admin(class_id)) with check (public.is_class_teacher(class_id) or public.is_class_admin(class_id));
create policy "tt: remove" on public.timetable_slots for delete to authenticated using (public.is_class_teacher(class_id) or public.is_class_admin(class_id));
-- Assignments: the subject's teacher writes; enrolled students read and tick off.
create policy "as: read"   on public.assignments for select to authenticated using (public.teaches_subject(subject_id) or public.can_see_subject(subject_id));
create policy "as: add"    on public.assignments for insert to authenticated with check (public.teaches_subject(subject_id));
create policy "as: edit"   on public.assignments for update to authenticated using (public.teaches_subject(subject_id)) with check (public.teaches_subject(subject_id));
create policy "as: remove" on public.assignments for delete to authenticated using (public.teaches_subject(subject_id));
create policy "ad: read"   on public.assignment_done for select to authenticated using (student_id = (select auth.uid()) or public.teaches_assignment(assignment_id));
create policy "ad: add"    on public.assignment_done for insert to authenticated with check (student_id = (select auth.uid()) and public.can_see_assignment(assignment_id));
create policy "ad: remove" on public.assignment_done for delete to authenticated using (student_id = (select auth.uid()));
-- Messages: only the two people in a thread (and the school's admin, for safety) can read; writing goes through send_message().
create policy "msg: read"  on public.messages for select to authenticated using ((select auth.uid()) in (party_id, teacher_id) or public.is_class_admin(class_id));
-- Fees: the school's admin reads all; a student reads their own (parents use child_fees()).
create policy "fees: read" on public.fees for select to authenticated using (public.is_org_admin(org_id) or student_id = (select auth.uid()));
create policy "pay: read"  on public.fee_payments for select to authenticated using (public.is_org_admin(org_id) or exists (select 1 from public.fees f where f.id = fee_id and f.student_id = (select auth.uid())));

-- ---------- 6.9 Grants ----------
revoke all on public.accounts, public.organizations, public.org_members, public.org_invites, public.org_announcements, public.classes,
  public.class_teachers, public.class_members, public.class_subjects, public.class_topics, public.subject_students,
  public.topic_progress, public.attendance_sessions, public.attendance_records,
  public.topic_questions, public.topic_quiz_attempts, public.tests, public.test_questions, public.test_attempts,
  public.timetable_slots, public.assignments, public.assignment_done, public.messages, public.fees, public.fee_payments from anon, authenticated;

grant select on public.accounts to authenticated;
grant update (display_name, institution) on public.accounts to authenticated;
grant select (id, owner_id, name, kind, city, teacher_code_on, student_code_on, approve_teachers, approve_students, allow_ai,
              teachers_create_classes, outside_students, messaging_on, created_at, updated_at) on public.organizations to authenticated;
grant update (name, kind, city, teacher_code_on, student_code_on, approve_teachers, approve_students, allow_ai,
              teachers_create_classes, outside_students, messaging_on) on public.organizations to authenticated;
grant delete on public.organizations to authenticated;
grant select, delete on public.org_members to authenticated;
grant update (status, roll_number, grade) on public.org_members to authenticated;
grant select, insert, update, delete on public.org_invites to authenticated;
grant select, insert, delete on public.org_announcements to authenticated;
grant select, insert, delete on public.classes to authenticated;
grant update (name, section, academic_year, description, status, teacher_id) on public.classes to authenticated;
grant select, delete on public.class_teachers to authenticated;
grant select, delete on public.class_members to authenticated;
grant update (roll_number) on public.class_members to authenticated;
grant select, insert, update, delete on public.class_subjects, public.class_topics, public.attendance_sessions, public.attendance_records to authenticated;
grant select, insert, delete on public.subject_students, public.topic_progress to authenticated;
grant select, insert, update, delete on public.topic_questions, public.test_questions to authenticated;
grant select on public.topic_quiz_attempts, public.test_attempts, public.messages, public.fees, public.fee_payments to authenticated;
grant select, insert, update, delete on public.timetable_slots to authenticated;
grant select, insert, delete on public.assignments, public.assignment_done to authenticated;
grant update (title, details, link, due_at) on public.assignments to authenticated;
grant select, insert, delete on public.tests to authenticated;
grant update (title, instructions, opens_at, closes_at, duration_min) on public.tests to authenticated;

do $$ declare f text; begin
  foreach f in array array[
    'ensure_account(text)','create_org(text,text,text)','join_org(text,text,text)','regenerate_org_code(uuid,text)','my_orgs()',
    'org_people(uuid)','org_overview(uuid)','my_classes()','join_class(text,text)','regenerate_join_code(uuid)','add_students(uuid,uuid[])',
    'add_person_by_email(uuid,text,text,text)','my_family_code()','regenerate_family_code()','unlink_parent(uuid)','link_child(text,text)','unlink_child(uuid)','my_children()','child_overview(uuid)','add_coteacher(uuid,uuid)','class_staff(uuid)','my_role()','is_org_admin(uuid)',
    'org_active(uuid,uuid)','org_role_of(uuid,uuid)','class_ok_for(uuid,uuid)','is_class_teacher(uuid)','is_class_staff(uuid)',
    'is_class_member(uuid)','is_class_admin(uuid)','can_see_account(uuid)','teaches_subject(uuid)','teaches_topic(uuid)',
    'can_see_subject(uuid)','can_see_topic(uuid)','can_mark(uuid,uuid)','can_mark_session(uuid)','can_manage_roster(uuid)','teaches_test(uuid)','teaches_assignment(uuid)','can_see_assignment(uuid)','msg_ok(uuid)','send_message(uuid,uuid,uuid,uuid,text)','mark_thread_read(uuid,uuid,uuid,uuid)','message_threads(uuid)','message_contacts()','create_fees(uuid,uuid,text,integer,date)','create_fee_list(uuid,text,date,jsonb)','record_payment(uuid,integer,text,text,date)','void_payment(uuid,text)','delete_fee(uuid)','org_fees(uuid)','my_fees()','child_fees(uuid)','org_family_codes(uuid)','org_reset_family_code(uuid,uuid)','org_unlink_parent(uuid,uuid,uuid)','test_editable(uuid)','topic_quiz(uuid)','submit_topic_quiz(uuid,jsonb)','record_ai_quiz(uuid,integer,integer)','start_test(uuid)','submit_test(uuid,jsonb)']
  loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
  execute 'revoke execute on function public.peek_org_code(text) from public';
  execute 'grant execute on function public.peek_org_code(text) to anon, authenticated';
  execute 'revoke execute on function public.student_ai_allowed(uuid) from public, anon, authenticated';
  execute 'grant execute on function public.student_ai_allowed(uuid) to service_role';
  foreach f in array array['gen_code(integer)','gen_org_code()','gen_join_code()'] loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

-- Students see new subjects and topics as soon as the teacher saves them.
do $$ begin alter publication supabase_realtime add table public.class_subjects; exception when duplicate_object then null; when undefined_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.class_topics;   exception when duplicate_object then null; when undefined_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.org_announcements; exception when duplicate_object then null; when undefined_object then null; end $$;
