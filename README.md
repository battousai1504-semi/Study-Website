<div align="center">
  <img src="public/brand/studyflow-mark.png" alt="StudyFlow" width="88" height="88" />
  <h1>StudyFlow</h1>
  <p><strong>Course material. Reviewed questions. Focused practice.</strong></p>
  <p>A learning platform that turns course PDFs into structured quizzes<br />and helps students return to the concepts they need to practise.</p>
  <p>
    <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-5.9-3178C6?style=flat-square&amp;logo=typescript&amp;logoColor=white" />
    <img alt="React" src="https://img.shields.io/badge/React-19-149ECA?style=flat-square&amp;logo=react&amp;logoColor=white" />
    <img alt="Cloudflare Workers" src="https://img.shields.io/badge/Cloudflare-Workers-F38020?style=flat-square&amp;logo=cloudflare&amp;logoColor=white" />
    <img alt="Node.js requirement" src="https://img.shields.io/badge/Node.js-%E2%89%A522.13-5FA04E?style=flat-square&amp;logo=nodedotjs&amp;logoColor=white" />
  </p>
  <p>
    <a href="https://studyflow.battousai1504.workers.dev">Live application</a>
    &nbsp;·&nbsp; <a href="#getting-started">Getting started</a>
    &nbsp;·&nbsp; <a href="#architecture">Architecture</a>
    &nbsp;·&nbsp; <a href="#operations--deployment">Operations</a>
  </p>
</div>

---

## Built around the learning loop

StudyFlow brings course documents, a reviewed question bank, quiz practice, and personal learning history into one workspace. It is a non-commercial site for its owner and friends: everyone can prepare material, share it, study, practise, and revisit mistakes.

The interface is currently in **Vietnamese**, with light and dark themes, readable typography, and a collapsible sidebar. Anyone can request an account on the live application; the site owner approves each one.

```text
Course PDF → Parse & inspect → Optional AI assistance → Review → Publish
                                                                    ↓
                       Revisit mistakes ← Results & explanations ← Practise
```

## Version 3.0 — released December 25, 2026

A large rework that follows the [3.0 specification](docs/SPECIFICATION_V3_DRAFT.md). Production version `783d6556-cafd-457f-a511-271ae9ba94fe`. Release evidence and rollback steps are in the [production runbook](docs/PRODUCTION.md).

- **Everyone studies and creates.** Each approved person has their own courses, shared with nobody (default), with chosen people, or with everyone. The site owner studies with the same account.
- **Self-service accounts.** Friends request an account with Google or a password, and the site owner approves it.
- **New main screens.** Home, course, PDF-to-quiz, quiz editor, sharing and members were rebuilt, on desktop and phone, in light and dark themes.
- **Safer results.** Fixed lost answers, duplicate submissions, drifting timers and outdated answers in the wrong-question review.
- **Simpler, stronger AI.** One API key is the whole setup, and the default models are much more capable than before.
- **Hidden.** Access expiry dates, notifications and the audit screen.

Migration `0018_ownership_sharing_signup.sql` is applied to this installation; other installations must back up and apply it before running this version. `npm run dev` upgrades the local database once, after saving a copy under `.wrangler/`.

### New look — released December 25, 2026

- **"Night coffee" identity.** The logo is an open book that is also a coffee cup. A brown, cream and ink palette covers the light and dark themes, the tab icon and the link preview image.
- **One type scale.** Five text sizes plus one for large numbers replace the previous fifteen; nothing is smaller than 14px. Be Vietnam Pro is served from `public/fonts`, so text looks the same on every device.
- **Important information first.** Time left and progress stay visible while taking a quiz, the last score and study activity are easy to spot, and rarely used actions sit behind a "⋯" menu.

The rules are in the [design guide](docs/DESIGN.md). Production version `7ea6738a-cbe5-44c0-a949-d70078af904c`; no database migration.

### Lighter and safer — December 27, 2026

- **Lighter opening page.** The first load no longer counts every question. On data the size of production, a friend's load went from about 188,700 database rows read to about 700, and the owner's from about 180,700 to about 9,000. Question counts now load for the open course only.
- **Steadier PDF uploads.** The file is streamed to storage instead of being held in memory as text, so PDFs up to 20 MB upload reliably. Files that are not PDFs are refused.
- **Reports open the right quiz.** A question report opens the quiz it came from. When a correct answer is changed, copies of that question with a different answer go back to "needs review".
- **Fair grading after edits.** Answers are matched by option, not by position, so reordering options while someone is taking the quiz no longer changes their result.

Production version `dfcea7ea-651b-4edc-b698-f84eaf35bb57`; no database migration. Rollback steps are in the [production runbook](docs/PRODUCTION.md); the remaining known issues are in the [review status table](docs/REVIEW_2026-12-04.md).

### Easier quiz writing — released December 27, 2026

- **AI suggestions that answer.** When Google's free model is overloaded or silent, a backup model answers instead of the page waiting 100 seconds and failing. Suggestions appear beside the current answer, can be stopped, and change nothing until you accept them. Up to 20 questions can be asked in one go.
- **Answer tables in PDFs.** An answer table at the end of a document or chapter is matched to its questions.
- **No duplicates on re-import.** Checked questions that are already in the bank are reused.
- **Chapters.** Add, rename, reorder and delete chapters; questions move, they are never deleted.
- **"Only in this quiz".** A question shared by several quizzes can be edited in one of them only.
- **Lighter and safer.** Progress reads fewer database rows, very long quizzes can be submitted, repeated wrong passwords are limited per account, and each person can create up to 2,000 practice questions per 24 hours.
- **Easier on phones and keyboards.** Pages fit 320 px screens, each screen has its own tab title and one main heading, keyboard users can skip the menu, and focus follows you to the new screen or quiz result.

Production version `3ff24b6a-0e60-4483-a34b-6f34e6beba1b`; no database migration. Rollback steps are in the [production runbook](docs/PRODUCTION.md).

### Flashcards removed — released December 27, 2026

Flashcards had been hidden since version 3.0, and the last backup held no cards. Their screens, API routes and table definitions are gone. Opening a shared quiz also no longer tells friends how many times other people took it.

No database migration: an existing database keeps two unused tables. Production version `69270474-a87c-4856-bdba-726b1bb31450`; rollback steps are in the [production runbook](docs/PRODUCTION.md).

## What you can do

| Everyone with an approved account | Site owner only |
| --- | --- |
| Create courses, upload PDFs and turn them into quizzes | Approve, lock and reset accounts |
| Share a course with nobody, chosen people, or everyone | Use AI to read difficult pages and suggest answers |
| Edit questions and reuse them from the course bank | See each person's last study time and number of quizzes done |
| Take quizzes with server-graded results, or study with instant feedback | |
| Build practice sets and revisit wrong answers | |
| Report a questionable question to the course's owner | |

> The dated sections below record earlier releases. Where they say "administrator", version 3.0 means the owner of the course.

### Review stays in control

- **Source-aware imports.** Question records retain source-page references where available, confidence information, and review warnings.
- **Source explanations.** Imports preserve explanations printed in the PDF, including image-based content with optional AI transcription. Preview and review them before publishing; learners see them when checking a study answer or reviewing a submitted quiz.
- **Optional AI.** Claude or Gemini can help transcribe difficult PDF pages or propose a solution in the editor. Core study and manual review flows work without an AI key.
- **Explicit approval.** AI-assisted imports require review. Proposed solutions populate the editor for inspection and saving; they do not approve or publish a question automatically.
- **Protected history.** Quizzes with submitted attempts are locked for editing. Administrators create an editable copy to revise their content.
- **Server-side access and grading.** The backend checks learner access and grades exam submissions. Ordinary learner quiz details omit correct-answer indices.

### Reuse questions from the course bank

Create or open a quiz, then choose **Thêm câu từ ngân hàng**. Search by question text or original question number, filter by chapter or review status, select the questions, and confirm **Thêm N câu vào quiz**. Existing questions are excluded. Selection stays intact when you load another page or change filters; the footer identifies selections outside the visible list. Expand a question to inspect its answers and explanation before adding it.

The picker loads 30 questions at a time and can reach the complete bank rather than a truncated 300-question subset. **Select loaded questions** affects only the currently displayed rows. Adding copies the selected source content into the quiz, preserves explanations and review requirements, and returns the quiz to draft. Quizzes with submitted attempts remain locked. Importing a PDF or saving a manually authored question in the editor creates bank source material; a standalone bank authoring/version-management screen is not yet available.

The picker redesign and editor-state reset when copying a quiz for report review were **released on November 17, 2026, after owner approval**. The [workflow audit](docs/WORKFLOW_AUDIT_2026-11-16.md) contains the full flow inventory, verification evidence, and proposals that remain outside this release. See the [production release record](docs/PRODUCTION.md) for deployment and rollback details.

### Manage bank sources

Choose **Quản lý ngân hàng câu hỏi** in a course, also reachable from the quiz picker through **Quản lý / xóa câu nguồn**. Administrators can remove individual sources or a selected batch, inspect the confirmation, and restore them from **Đã xóa · có thể khôi phục**. Selection persists across filters and pages; confirmations identify hidden selections.

Removal is reversible. Existing quizzes, attempts, scores, study progress, and reports keep their source links and snapshots. Removed sources are excluded from new bank selections and generated practice sets; saving an existing quiz does not restore them. Course counts also include sources without a chapter and exclude removed sources. Creating and editing source content still uses imports and the quiz editor.

**Released on November 17, 2026, after owner approval.** The additive migration `0016_question_bank_archives.sql` is applied to this production installation. Other installations must inspect their schema before applying it. See [bank management](docs/QUESTION_BANK_MANAGEMENT.md) for behavior, local review steps, verification, and release details. The November 23 repository synchronization includes this previously deployed feature.

### Editor safety and study-mode polish — released November 25, 2026

The quiz editor now warns before any way of leaving with unsaved edits (menu, Back button, another course or quiz, browser Back/Forward, reload or closing the tab). Deleting a course PDF shows which quizzes and bank sources cite it before you confirm. Quiz buttons read **Làm bài có điểm** and **Ôn tập (không tính điểm)**, and the learner practice builder lets you choose scored or study mode and shows how many eligible questions your chapter selection really contains.

**Released on November 25, 2026 after owner approval; no database migration.** Production version `97312a76-9cb7-4320-89fc-03b2f28b1a55`. Verification: **164 regression tests**, TypeScript, lint (now clean), deploy dry-run, **26 headless-Chrome checks** against a temporary local Worker with synthetic data, and public HTTP/asset checks on both hosts. See the [workflow audit update](docs/WORKFLOW_AUDIT_2026-11-16.md) and the [release record](docs/PRODUCTION.md).

### Admin workflows — released November 23, 2026

The Admin workspace simplifies login, adds recoverable course archiving, separates learner profile/lock/reset actions, generates unique temporary credentials, previews course-access changes with conflict protection, and improves keyboard search, navigation, notifications, report retries, and the Admin audit log. Unsaved forms remain visible when an expired session is recovered; failed mutations require an explicit retry.

**Released after owner approval on November 23, 2026.** Production version: `42a29bc0-3e72-47b1-894b-238950eaac19`. Additive migration `0017_admin_workflows.sql` is applied to this installation; existing study records are preserved. A fresh private backup passed a restore/integrity check before migration. Verification passed: **156 regression tests**, TypeScript, packaging dry-run, **12 local browser scenarios**, and **64 public production HTTP/asset checks** across both hosts. Authenticated mutations were tested with isolated local accounts, not real production content. See the [Admin workflow guide](docs/ADMIN_WORKFLOWS_2026-11-23.md) for all ten flows, acceptance steps and limitations. `npm run check:release` runs the local release gate without publishing or changing remote data. This repository synchronization also includes the previously deployed quiz-delete, favicon, short-address and question-bank improvements.

### Instant-feedback study mode

Choose **Ôn tập** beside a quiz to practise without a timer. Single-answer questions reveal feedback on selection; multiple-answer questions use an explicit check button. Correct answers and explanations remain visible when revisiting a question. Each round ends with a summary and an option to retry only incorrect answers; the first round's score stays unchanged.

Study progress syncs to the learner account separately from exam drafts, with an immediate device checkpoint when the network is unavailable. Returning to the same quiz restores answers, checked feedback, position, the current retry round, and the first-round result. Unchanged snapshots skip server writes; changed state is debounced and saves are serialized. Conflicting device versions require an explicit recovery choice. Changes to a question or its answer key invalidate that question's saved response while preserving unaffected progress.

Study mode does not submit attempts or change official quiz scores. It loads the answer key after the same server-side access checks as the quiz, then grades locally without AI calls. Answer keys can therefore be inspected in the browser: this mode is designed for self-study, not secure examinations.

### Learner reports and review

Learners can report a question during a quiz, while studying, or when reviewing results. Administrators receive a report notification and can review the learner's reason together with a snapshot of the question, original answer order, and explanation. Linked bank questions appear in **Cần duyệt** and are excluded from newly generated practice sets until outstanding reports are reviewed. Existing study sessions remain available with a warning.

Saving and confirming a question, approving it individually, or approving a valid bulk selection also resolves the existing reports linked to those questions or their bank source, in the same transaction. Administrators can also confirm an individual report directly without writing a review note. Concurrently reopened or newly arriving reports remain pending. Submitted quiz history stays protected; editing an attempted quiz still requires a copy. See the [review guide](docs/STUDY_PROGRESS_REPORTS.md).

## Architecture

```mermaid
flowchart LR
    UI["Admin & Learner<br/>React interface"] --> APP["Vinext application<br/>Cloudflare Worker"]
    APP --> DB[("D1<br/>Accounts, quizzes & progress")]
    APP --> FILES[("R2<br/>Course PDFs")]
    APP -. "Optional · Admin requests" .-> AI["Claude or Gemini API<br/>Extraction & proposed solutions"]
```

PDF text parsing runs in the administrator's browser. Optional AI extraction sends the selected page images and text through authenticated server routes. API credentials stay on the backend.

| Layer | Technology |
| --- | --- |
| Interface | React 19, TypeScript, CSS |
| Application runtime | Vinext with the Next.js App Router API surface |
| Hosting | Cloudflare Workers |
| Relational storage | Cloudflare D1, SQLite, Drizzle ORM |
| Document storage | Cloudflare R2 |
| AI integration | Claude via `@anthropic-ai/sdk` or Gemini via `@google/genai`, both behind `lib/ai.ts` |
| Development & checks | Vite, Wrangler, TypeScript, ESLint, Node.js test runner |

## Getting started

### Requirements

- **Node.js 22.13 or newer** and npm.
- **Linux x64**, including an appropriate WSL2 environment, is the tested development setup. The Linux x64 `workerd` binary is an *optional* dependency: other platforms install without errors and use the `workerd` that Wrangler resolves for their own platform (not yet verified by this project).
- A Claude or Gemini API key only if you want to use AI features.

### Run locally

```bash
git clone https://github.com/battousai1504-semi/Study-Website.git studyflow
cd studyflow
npm ci
npm run dev
```

Open **http://localhost:3000**. The development command prepares the local database before starting the app.

To test the built application locally:

```bash
npm run build
npm start
```

The local production server uses Wrangler/Miniflare so D1, R2, and `cloudflare:workers` bindings behave correctly. Use the provided `npm start` command rather than invoking `vinext start` directly.

To choose another port:

```bash
npm start -- --port 4000
```

Local D1 and R2 state lives in **`.wrangler/`**. Preserve this directory to retain local accounts, documents, quizzes, and results.

### Accounts

Anyone can request an account, with Google or with a username and password. It works only after the site owner approves it under **Bạn học**. Every approved person can create courses, upload PDFs, build quizzes and share a course with everyone, with chosen people, or with nobody (the default). The site owner (role `admin`) manages accounts and may use AI, but does not see other people's private courses. Google sign-in is optional; see [the setup guide](docs/GOOGLE_SIGN_IN.md).

The source contains **no administrator password**. To create or reset the local Admin (username `minhthu`), run `npm run admin:reset`: it prints a random temporary password once and requires a change at first sign-in. Set `STUDYFLOW_ADMIN_PASSWORD` to choose your own. The routine only touches local D1 under `.wrangler/`. Bootstrap code lives in [`db/setup.ts`](db/setup.ts) and [`scripts/reset-admin.mjs`](scripts/reset-admin.mjs). No public demo credentials are provided here.

> [!WARNING]
> Earlier Git history contained the initial Admin password. Treat it as exposed and change it anywhere it was used; see the [production runbook](docs/PRODUCTION.md).

### Enable AI assistance

Add **one** API key to an ignored **`.dev.vars`** file at the repository root, then restart the local server. That is the whole setup:

```dotenv
# Claude (paid): https://platform.claude.com/settings/keys
ANTHROPIC_API_KEY=YOUR_KEY
# Or Gemini (has a free tier): https://aistudio.google.com/apikey
# GEMINI_API_KEY=YOUR_KEY
```

| Key present | Model used |
| --- | --- |
| `ANTHROPIC_API_KEY` (wins if both are set) | `claude-opus-5-6` |
| `GEMINI_API_KEY` only | `gemini-4-hydrogen`, with `gemini-3.5-flash-lite` and `gemini-3.1-flash-lite` as backups |

`AI_MODEL` is optional and picks another `claude-*` or `gemini-*` model whose key is present. The older `GEMINI_PROVIDER`, `GEMINI_BASE_URL`, `GEMINI_SOLVE_MODEL`, `GEMINI_SOLVE_FALLBACK_MODEL` and `GEMINI_IMPORT_MODEL` settings are no longer read. Deployed Workers take the same names as secrets, configured separately from local values.

For the complete extraction and review workflows, see [PDF imports](docs/PDF_IMPORT.md) and [quiz review & AI solutions](docs/QUIZ_REVIEW.md).

## Development commands

| Command | Purpose |
| --- | --- |
| `npm run dev` | Prepare local D1 and start development mode |
| `npm run build` | Build the Worker and client assets |
| `npm start` | Prepare local D1 and run the built app locally |
| `npm test` | Audit database indexes, build, and run regression tests |
| `npx tsc --noEmit` | Check TypeScript types |
| `npm run lint` | Run ESLint (currently clean) |
| `npm run admin:reset` | Create or reset the **local** Admin with a temporary password |
| `npm run check:release` | Test/type-check and dry-run the production build without publishing |
| `npm run db:audit` | Check foreign-key index coverage in bootstrap schemas |
| `npm run db:usage` | Read production D1 query insights; requires Cloudflare authentication |
| `npm run db:generate` | Generate a Drizzle migration after schema changes |

The regression suite covers account boundaries, quiz review and grading, instant-feedback study rounds, large question selections, notification persistence, AI error handling, transaction rollback, draft saves, and backup portability. Database checks also inspect the active Drizzle declarations and foreign-key query plans.

## Operations & deployment

The current production application is hosted independently on **Cloudflare Workers**. [`wrangler.studyflow.jsonc`](wrangler.studyflow.jsonc) is its deployment configuration; historical GPT Sites metadata is retained for reference.

**Release approval is required for each deployment and Git push. Update this README with every push.** Develop and verify locally, let the project owner review, and publish only after explicit approval for the current release. Study-progress persistence and question reports were released on November 14, 2026, after owner approval; migration `0015_study_progress_question_reports.sql` is applied to this installation. Other installations must inspect their schema and apply missing migrations after a verified backup. The development workflow never applies remote migrations. See the [release record](docs/PRODUCTION.md) and [feature guide](docs/STUDY_PROGRESS_REPORTS.md).

To validate a production-targeted build:

```bash
STUDYFLOW_WORKER_CONFIG=wrangler.studyflow.jsonc npm test
npx tsc --noEmit
npx wrangler deploy --dry-run --config dist/server/wrangler.json
```

Publication uses the generated configuration:

```bash
npx wrangler deploy --config dist/server/wrangler.json
```

> [!IMPORTANT]
> The production D1 database was bootstrapped without a complete historical migration ledger. Back up first, inspect the current schema, and apply only migrations that are actually missing. Do not replay the entire migration directory against an existing database. Follow the [production runbook](docs/PRODUCTION.md).

Operators cloning this project should configure their own Cloudflare account, Worker, D1 database, R2 bucket, and secrets before deployment. The checked-in production configuration identifies this installation's resources.

The Worker currently uses **Singapore placement** because both AI providers only accept requests from supported regions. Database quotas are surfaced as temporary service errors, and the repository includes tools for index audits, query-usage inspection, and backup verification. See [database operations](docs/DATABASE_OPERATIONS.md) for limits, recovery procedures, and the tradeoffs of the free tier.

After a production-targeted build, run `npm run build` without `STUDYFLOW_WORKER_CONFIG` before returning to the default local setup.

## Project layout

```text
app/           API routes, role-based screens, quiz UI, and client state
build/         Build and hosting integration helpers
db/            Schema declarations, runtime bindings, auth, and setup
drizzle/       Versioned SQL migrations and schema snapshots
lib/           PDF processing, AI validation, and shared server utilities
public/brand/  StudyFlow identity assets
public/fonts/  Be Vietnam Pro (SIL Open Font License)
scripts/       Local runtime, schema audits, usage reports, and backup tools
tests/         Regression tests and D1 fixtures
worker/        Cloudflare Worker entry point
docs/          Product, workflow, deployment, and operations guides
```

## Documentation

Detailed operational guides are currently maintained in Vietnamese.

| Guide | Contents |
| --- | --- |
| [3.0 specification](docs/SPECIFICATION_V3_DRAFT.md) | Purpose, users, scope, and requirements of the current rework |
| [Google sign-in](docs/GOOGLE_SIGN_IN.md) | Creating the Google client and enabling the sign-in button |
| [System review](docs/REVIEW_2026-12-04.md) | 109 findings with the status of each |
| [Production runbook](docs/PRODUCTION.md) | Deployment target, configuration, release history, and rollback |
| [Database operations](docs/DATABASE_OPERATIONS.md) | Index coverage, transaction guarantees, quotas, and backup recovery |
| [Quiz deletion and UI/UX review](docs/QUIZ_DELETE_UI_REVIEW.md) | Released deletion/favicon fixes, UI findings, and the shorter production address |
| [Workflow audit — November 16](docs/WORKFLOW_AUDIT_2026-11-16.md) | Complete flow inventory, released bank redesign, verification, and priorities |
| [PDF import workflow](docs/PDF_IMPORT.md) | Parsing, optional AI extraction, provenance, and review |
| [Quiz review & AI solutions](docs/QUIZ_REVIEW.md) | Bulk approval, proposed answers, and validation rules |
| [Instant-feedback study](docs/QUIZ_STUDY.md) | Immediate feedback, multiple-answer checks, retries, and session limits |
| [Notifications](docs/NOTIFICATIONS.md) | User-scoped read state and persistence |
| [Manager / multi-Admin design](docs/ROLES_MANAGER_DESIGN.md) | Deferred plan: roles, per-Admin scope, flow split and delivery order (not implemented) |
| [Design system](docs/DESIGN.md) | Identity, typography, themes, and sidebar behavior |
| [Hosting & local verification](docs/HOSTING.md) | Environment setup and manual verification scenarios |

## Current focus

Production reliability, trustworthy question content, and a focused quiz experience guide the current work.

The next priorities are reproducible releases, recovery drills, stronger content-quality feedback, and a more useful review loop built on learners' mistakes and progress.
