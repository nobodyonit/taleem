# Taleem Nest

Schools, teachers and students in one place.

- **Four kinds of account:** Student, Teacher, School (the school's office or principal) and Parent. Any email works; no official `@edu.pk` email is needed.
- **Schools:** a school gets a **teacher code** and a **student code**. Teachers and students join with them (at sign-up or later in Settings). The school can require its approval, keep a **pre-approved list**, pause or remove people, post **announcements**, see **attendance summaries** for every class, and turn the **AI helper** on or off for its students. Joining a school is optional — everyone can use the app on their own.
- **Classes:** a class has one **class teacher** (class list and daily attendance) and can have **subject teachers**. Each subject has its own teacher, who writes its topics and is the **only teacher who sees students' progress and attendance in that subject**.
- **Adding students:** with the 6-letter class code, by the class teacher picking them from the school's student list, or by email.
- **Subjects for chosen students:** a subject can be for the whole class or for selected students only.
- **Students** see their teachers' subjects and topics appear by themselves, mark topics as learned, see their own attendance, and ask the **AI helper** about a topic with their own free key (Gemini, Groq, OpenAI, Anthropic or any OpenAI-compatible service). Teachers and schools never need a key.
- **Quizzes (70% = learned):** a topic's teacher can write multiple-choice questions for it. A student who scores **70% or more** has the topic marked as learned, even without reading the lesson. If the teacher wrote no questions, the student's own AI makes a quiz from the lesson (their own key; blocked if the school turned AI off). Answers are graded on the server, so students never see them before handing in.
- **Special tests:** the teacher sets when a test **opens and closes**, a **time limit** and the questions (editable only until it opens). Each student gets **one attempt**, graded on the server; the teacher sees results and can download them.
- **Documents:** files are not stored in Taleem Nest. A topic holds up to 8 named links to Google Drive / OneDrive / Dropbox (sharing set to "anyone with the link can view").
- **Who studies what / student detail:** the teacher's "Who studies what" tab is a grid of students × subjects; click a student's name for topic-by-topic progress, quiz scores, test results and attendance (own subjects only).
- **Timetable and reminders:** the class teacher (or the school) sets the weekly timetable of a class. Students and teachers see "Today's classes / Next class in N min" on their dashboard, and get an in-app reminder about 10 minutes before a lesson while Taleem Nest is open (optionally a browser notification when the tab is in the background). Real push notifications when the app is closed are not included: Vercel's free plan only runs daily scheduled jobs.
- **Assignments:** a subject teacher sets a task or a topic-quiz assignment with a due date. Students see it in their Deadline Manager ("From your classes") and on the dashboard, tick it off (optionally pasting a link to their work in their own Drive), and the teacher sees who is done and who is late.
- **My attendance on the dashboard:** students see their attendance percentage per subject (and whole-day) with a warning below their target.
- **Private messages:** teacher to student, and teacher to a student's parent, inside the teacher's own classes. No student-to-student chat. The school's admin can read conversations (read-only) and can switch messaging off for the whole school. Sending is limited to about 40 messages an hour per person.
- **Fees (records only):** the school creates a fee for a class or for everyone, records payments (cash, bank, online outside the app), prints a receipt, voids a wrong payment, and sees billed / collected / late totals and a CSV. Students and parents see what is due. No money moves through the app and no payment provider is connected.
- **Family codes for the school:** the school sees the family code of each of its students and which parents follow them, can make a new code, and can stop a parent from following. Parents are still linked only by the student's code.
- **Bulk import:** in People > pre-approved list, choose a CSV file (name, email, roll number, grade). People on the list join with the school code and get in without waiting. The school never sets anyone's password.
- **Change password:** in Settings for every role (cloud accounts). The sign-in page keeps "Forgot password?".
- **Parents:** a student has a private 8-character **family code** (Settings → Family code). A parent signs up as **Parent** and types it to follow that child. They see **attendance** and **which topics are finished** (titles only) — nothing else, and they can't change anything. The student can remove a parent or make a new code at any time.
- **Privacy:** every rule is enforced by the database (Row Level Security), not just the screens. The school sees counts and percentages, never lesson-by-lesson progress.

---

## Set it up from zero (about 15 minutes)

You need three free accounts: **GitHub**, **Supabase** and **Vercel**.

### Step 1 — Make a new Supabase project

1. Open <https://supabase.com/dashboard> and click **New project**. Give it a name (for example `taleem-nest`), set a database password, pick a region close to you (for Pakistan: Mumbai or Singapore), and click **Create**. Wait until it's ready.
2. Click **SQL Editor** on the left, then **New query**.
3. Open `supabase/schema.sql` from this folder, copy **all** of it, paste it in, and click **Run**. You should see **Success. No rows returned**. (It's safe to run again later.)
4. Go to **Authentication → Sign In / Providers → Email** and turn **off** "Confirm email". Click **Save**.
5. Go to **Project Settings** (gear icon) → **API Keys** and keep the tab open. You'll copy:
   - **Project URL** — looks like `https://abcd1234.supabase.co` (also under Settings → Data API)
   - **Publishable key** — starts with `sb_publishable_`
   - **Secret key** — starts with `sb_secret_` (click **New secret key** if there is none). Keep it private.

### Step 2 — Put the code on GitHub

1. Go to <https://github.com/new>, name the repository `taleem-nest`, and click **Create repository**.
2. Click **uploading an existing file**.
3. Open your `Taleem Nest` folder, select **everything inside it** (`api`, `assets`, `src`, `supabase`, `scripts`, `tests`, `index.html`, `vercel.json`, `package.json` …) and drag it onto the GitHub page. Upload what's *inside* the folder, so `index.html` ends up at the top of the repository.
4. Click **Commit changes**.

### Step 3 — Deploy on Vercel

1. Go to <https://vercel.com/new> and click **Import** next to `taleem-nest`.
2. **Framework Preset:** Other. **Root Directory:** leave as is (`./`), because `index.html` is at the top.
3. Open **Environment Variables** and add these 4:

   | Name | Value |
   |---|---|
   | `SUPABASE_URL` | the Project URL from Step 1 |
   | `SUPABASE_ANON_KEY` | the publishable key (`sb_publishable_…`) |
   | `SUPABASE_SERVICE_ROLE_KEY` | the secret key (`sb_secret_…`) |
   | `KEY_ENCRYPTION_SECRET` | 40+ random letters and numbers you make up. Save a copy and never change it later. |

   To make a random secret on Windows, open PowerShell and run:
   `-join ((48..57)+(65..90)+(97..122) | Get-Random -Count 48 | % {[char]$_})`
4. Click **Deploy**. Copy your site address when it's done, for example `https://taleem-nest-xyz.vercel.app`.

### Step 4 — Tell Supabase your site address

Supabase → **Authentication → URL Configuration**:
- **Site URL:** your Vercel address
- **Redirect URLs:** add `https://YOUR-SITE.vercel.app/**`

Click **Save**.

### Step 5 — Try the whole flow

1. Open `https://YOUR-SITE.vercel.app/api/config`. You should see your Supabase URL. If you see `"missing"`, fix that environment variable in Vercel and click **Redeploy**.
2. **School:** open the site, click **I'm a school**, and create your school. The dashboard shows the **teacher code** and the **student code**.
3. **Teacher:** in another browser (or a private window), sign up as **Teacher** and enter the teacher code. Back in the school account, approve the teacher (Dashboard → Waiting for your approval).
4. **Class:** in the school account go to **Classes → New class**, name it, and pick the class teacher.
5. **Student:** in a third browser, sign up as **Student** with the student code. Add a free Gemini or Groq key, or skip it.
6. **Teacher:** open the class → **Students → Add from school list**, then **Subjects & topics → Add subject → Add topic**.
7. **Student:** open **My Classes**. The class, subject and topic are there. Open the topic and try **Explain it simply**.
8. **Parent:** as the student, open **Settings → Family code** and copy the code. In a fourth browser, sign up as **Parent**, paste the code, and check that attendance and finished topics show up.

**Free AI keys for students**
- Gemini: <https://aistudio.google.com/apikey> (keys look like `AIza…` or `AQ.…`)
- Groq: <https://console.groq.com/keys> (keys look like `gsk_…`)

---

## Run it on your own computer (Windows)

Double-clicking `index.html` won't work (it stays on "Opening your nest…"), because the app also needs its small server part. Use the starter instead:

1. **Install Node.js** (once): download the **LTS** version from <https://nodejs.org> and install it with the default options.
2. **Set up Supabase** if you haven't yet (Step 1 above). Running locally uses the same Supabase project as your Vercel site, so the accounts and data are shared.
3. **Double-click `start-local.bat`** in the `Taleem Nest` folder. The first time, it creates a settings file **next to** the folder: `D:\taleem-nest.env`. It sits outside the project folder on purpose, so your secret keys never get uploaded to GitHub.
4. **Open `D:\taleem-nest.env` in Notepad** and fill in the same 4 values you put in Vercel (`SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `KEY_ENCRYPTION_SECRET`). Save it.
5. **Close the black window and double-click `start-local.bat` again.** Your browser opens <http://localhost:3000>. Keep the black window open while you use the app; press **Ctrl+C** (or close it) to stop.
6. Optional: in Supabase → **Authentication → URL Configuration → Redirect URLs**, add `http://localhost:3000/**`. This is only needed for password-reset emails.

Without the settings file filled in, the app still opens, but only the student demo works.
If you see "Port 3000 is already in use", another copy is already running: close its window first.

## Changing the app

The site is already built: `index.html` and `assets/` are what Vercel serves, and the `api/` folder runs on Vercel. The source is in `src/`.
If you change anything in `src/`, rebuild before uploading (in Command Prompt, inside the folder):

```
npm install
npm run build
npm test
npm run dev
```

`npm run dev` does the same as `start-local.bat`.

## Troubleshooting

| What you see | What to do |
|---|---|
| Vercel shows **404** | `index.html` isn't at the top of the repo. Re-upload the files themselves, not the folder, or set Vercel → Settings → Build and Deployment → **Root Directory** to the folder that has `index.html`, then redeploy. |
| "Accounts are unavailable" on sign-up | `/api/config` isn't working. Check the 4 environment variables, then **Redeploy**. |
| "The database is not set up yet" | Run all of `supabase/schema.sql` in the Supabase SQL Editor. |
| Sign-up asks you to check your email | Turn off "Confirm email" (Step 1.4), or confirm the email and sign in. |
| A teacher can't see the school's classes | The school must approve them first (School → People → Waiting). |
| A student gets "This class is only for students of its school" | They need to join the school first (Settings → My school), or the school can allow outside students in School settings. |
| A parent says the family code is wrong | Codes are 8 letters/numbers. If the student made a **New code**, the old one stops working for new parents; ask for the current one. |
| Students' AI keys stopped working after a change | `KEY_ENCRYPTION_SECRET` was changed. Put the old value back, or students add their keys again. |

## Mistake Detective: more languages + AI second step
- Code Detective now checks Python, JavaScript, **C++, Java and SQL** with local rules (no API).
- After the rules, a **Check deeper with AI** button asks the student's own AI key for logic errors. If the rules find nothing, the AI step runs by itself. Findings are labelled "Found by rules" or "Found by AI". AI output is text only and never run.
- Without a key, offline, or when the school switched AI off, the rule results still show with a short explanation. Code over ~150 lines is not sent to the AI. No database change.

## Links on topics
Teachers (class topics) and students (their own subject topics) can add up to 8 links per topic: document, website, YouTube video or a shared AI chat. The type is detected from the address (or chosen by hand). Only http/https links are accepted, they open in a new tab, and nothing is embedded or fetched. No database change.
