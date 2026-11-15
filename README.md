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
    <a href="https://site-creator-vinext-starter.battousai1504.workers.dev">Live application</a>
    &nbsp;·&nbsp; <a href="#getting-started">Getting started</a>
    &nbsp;·&nbsp; <a href="#architecture">Architecture</a>
    &nbsp;·&nbsp; <a href="#operations--deployment">Operations</a>
  </p>
</div>

---

## Built around the learning loop

StudyFlow brings course documents, a reviewed question bank, quiz practice, and personal learning history into one workspace. Administrators prepare and verify the material; learners study, practise, review their results, and revisit mistakes.

The interface is currently in **Vietnamese**, with light and dark themes, readable typography, and a collapsible sidebar. The live application requires an administrator-issued account.

```text
Course PDF → Parse & inspect → Optional AI assistance → Review → Publish
                                                                    ↓
                       Revisit mistakes ← Results & explanations ← Practise
```

## What you can do

| For administrators | For learners |
| --- | --- |
| Organize courses, PDFs, chapters, and course access | Open assigned courses and study their PDF materials |
| Import questions into a course-scoped question bank | Take published quizzes or create chapter-based practice sets |
| Edit questions, answers, explanations, and ordering | Resume saved drafts, flag questions, and take timed quizzes |
| Review individual questions or approve a selected batch | Receive server-graded results with answers and explanations |
| Request AI-assisted extraction and proposed solutions | Revisit wrong answers and view personal progress |
| Publish reviewed quizzes for self-study | Get instant feedback in study mode and retry incorrect answers |
| Review learner question reports with source snapshots | Resume study sessions and report questionable questions |
| Create, update, deactivate, and reset learner accounts | Keep notification read state across sign-ins |

Existing flashcard editing and spaced-repetition flows remain available. **Further flashcard development is paused** while production reliability and the quiz experience take priority.

### Review stays in control

- **Source-aware imports.** Question records retain source-page references where available, confidence information, and review warnings.
- **Source explanations.** Imports preserve explanations printed in the PDF, including image-based content with optional AI transcription. Preview and review them before publishing; learners see them when checking a study answer or reviewing a submitted quiz.
- **Optional AI.** Gemini can help transcribe difficult PDF pages or propose a solution in the editor. Core study and manual review flows work without an AI key.
- **Explicit approval.** AI-assisted imports require review. Proposed solutions populate the editor for inspection and saving; they do not approve or publish a question automatically.
- **Protected history.** Quizzes with submitted attempts are locked for editing. Administrators create an editable copy to revise their content.
- **Server-side access and grading.** The backend checks learner access and grades exam submissions. Ordinary learner quiz details omit correct-answer indices.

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
    APP -. "Optional · Admin requests" .-> AI["Gemini API<br/>Extraction & proposed solutions"]
```

PDF text parsing runs in the administrator's browser. Optional AI extraction sends the selected page images and text through authenticated server routes. API credentials stay on the backend.

| Layer | Technology |
| --- | --- |
| Interface | React 19, TypeScript, CSS |
| Application runtime | Vinext with the Next.js App Router API surface |
| Hosting | Cloudflare Workers |
| Relational storage | Cloudflare D1, SQLite, Drizzle ORM |
| Document storage | Cloudflare R2 |
| AI integration | Google Gemini via `@google/genai` |
| Development & checks | Vite, Wrangler, TypeScript, ESLint, Node.js test runner |

## Getting started

### Requirements

- **Node.js 22.13 or newer** and npm.
- **Linux x64**, including an appropriate WSL2 environment, is the tested development setup. The project currently includes a Linux x64 `workerd` dependency.
- A Gemini API key only if you want to use AI features.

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

StudyFlow currently uses a **single administrator / multiple learners** model. Public self-registration is disabled. Administrators provision learner accounts, grant course access, and manage account status; learners must change their temporary password on first sign-in.

Administrative bootstrap and reset routines live in [`db/setup.ts`](db/setup.ts) and [`scripts/reset-admin.mjs`](scripts/reset-admin.mjs). Review these operator routines and replace bundled credential defaults before exposing a new installation. No public demo credentials are provided here.

### Enable AI assistance

Create an ignored **`.dev.vars`** file at the repository root. This example uses the model pins configured for the current production Worker:

```dotenv
GEMINI_API_KEY=YOUR_GEMINI_API_KEY
GEMINI_PROVIDER=google
GEMINI_SOLVE_MODEL=gemini-3.1-flash-lite
GEMINI_IMPORT_MODEL=gemini-3.1-flash-lite
# Optional: disable the solver's fallback model.
# GEMINI_SOLVE_FALLBACK_MODEL=none
```

Restart the local server after changing these values. Local variables and deployed Worker secrets are configured separately. `GEMINI_PROVIDER=google` selects the direct Google endpoint; custom gateway configuration is documented in the AI guides.

For the complete extraction and review workflows, see [PDF imports](docs/PDF_IMPORT.md) and [quiz review & AI solutions](docs/QUIZ_REVIEW.md).

## Development commands

| Command | Purpose |
| --- | --- |
| `npm run dev` | Prepare local D1 and start development mode |
| `npm run build` | Build the Worker and client assets |
| `npm start` | Prepare local D1 and run the built app locally |
| `npm test` | Audit database indexes, build, and run regression tests |
| `npx tsc --noEmit` | Check TypeScript types |
| `npm run lint` | Run ESLint |
| `npm run db:audit` | Check foreign-key index coverage in bootstrap schemas |
| `npm run db:usage` | Read production D1 query insights; requires Cloudflare authentication |
| `npm run db:generate` | Generate a Drizzle migration after schema changes |

The regression suite covers account boundaries, quiz review and grading, instant-feedback study rounds, large question selections, notification persistence, AI error handling, transaction rollback, draft saves, and backup portability. Database checks also inspect the active Drizzle declarations and foreign-key query plans.

## Operations & deployment

The current production application is hosted independently on **Cloudflare Workers**. [`wrangler.studyflow.jsonc`](wrangler.studyflow.jsonc) is its deployment configuration; historical GPT Sites metadata is retained for reference.

**Release approval is required for each deployment.** Develop and verify locally, let the project owner review, and publish only after explicit approval for the current release. Study-progress persistence and question reports were released on November 14, 2026, after owner approval; migration `0015_study_progress_question_reports.sql` is applied to this installation. Other installations must inspect their schema and apply missing migrations after a verified backup. The development workflow never applies remote migrations. See the [release record](docs/PRODUCTION.md) and [feature guide](docs/STUDY_PROGRESS_REPORTS.md).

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

The Worker currently uses **Singapore placement** for the verified Gemini integration. Database quotas are surfaced as temporary service errors, and the repository includes tools for index audits, query-usage inspection, and backup verification. See [database operations](docs/DATABASE_OPERATIONS.md) for limits, recovery procedures, and the tradeoffs of the free tier.

After a production-targeted build, run `npm run build` without `STUDYFLOW_WORKER_CONFIG` before returning to the default local setup.

## Project layout

```text
app/           API routes, role-based screens, quiz UI, and client state
build/         Build and hosting integration helpers
db/            Schema declarations, runtime bindings, auth, and setup
drizzle/       Versioned SQL migrations and schema snapshots
lib/           PDF processing, AI validation, and shared server utilities
public/brand/  StudyFlow identity assets
scripts/       Local runtime, schema audits, usage reports, and backup tools
tests/         Regression tests and D1 fixtures
worker/        Cloudflare Worker entry point
docs/          Product, workflow, deployment, and operations guides
```

## Documentation

Detailed operational guides are currently maintained in Vietnamese.

| Guide | Contents |
| --- | --- |
| [Production runbook](docs/PRODUCTION.md) | Deployment target, configuration, release history, and rollback |
| [Database operations](docs/DATABASE_OPERATIONS.md) | Index coverage, transaction guarantees, quotas, and backup recovery |
| [PDF import workflow](docs/PDF_IMPORT.md) | Parsing, optional AI extraction, provenance, and review |
| [Quiz review & AI solutions](docs/QUIZ_REVIEW.md) | Bulk approval, proposed answers, and validation rules |
| [Instant-feedback study](docs/QUIZ_STUDY.md) | Immediate feedback, multiple-answer checks, retries, and session limits |
| [Notifications](docs/NOTIFICATIONS.md) | User-scoped read state and persistence |
| [Design system](docs/DESIGN.md) | Identity, typography, themes, and sidebar behavior |
| [Hosting & local verification](docs/HOSTING.md) | Environment setup and manual verification scenarios |

## Current focus

Production reliability, trustworthy question content, and a focused quiz experience guide the current work. Existing flashcard functionality is maintained while new flashcard development stays paused.

The next priorities are reproducible releases, recovery drills, stronger content-quality feedback, and a more useful review loop built on learners' mistakes and progress.
