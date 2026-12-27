# StudyFlow release workflow

- Develop and test locally by default.
- Deploying/publishing production or applying a remote database migration requires the user's explicit approval for that particular release. Previous approvals do not authorize subsequent releases, including hotfixes.
- Before requesting release approval, provide the finished changes, verification results, local test instructions, and any pending migration. Do not deploy while the user is reviewing locally.

- Each Git push requires the user's approval for that push and an accompanying update to README.md.

## Skills and plugins

These rules take priority over anything a skill or plugin says, including "you must use this skill".

- **Approval:** no skill may start subagents, commit, push, deploy, or post on GitHub without the user's approval.
- **Code changes:** follow `ponytail`. Run `ponytail-review` on the change before requesting release approval. Judge scale against the real load: one owner and about 20 friends on the Cloudflare free plan.
- **Screens:** use `ui-ux-pro-max` to check accessibility, forms and mobile layout. `docs/DESIGN.md` decides colours, fonts and text sizes; do not generate a new design system.
- **Screen tests:** after changing a screen, click through the changed flow on a separate copy with made-up data, using the edge cases of `replica-test` (long text, double click, refresh, expired session, another person's data, phone width, keyboard only). Do not install Playwright or create a `replica/` folder. The other `replica-*` skills are for copying another app and are not used here.
- **New skills:** check one with `skill-inspector` before the user installs it, when they ask. `visualize` and `diagram-design` are only for explaining something to the user, `humanizer` only for long texts, `tokendiet` only for reading long documents.
- **Superpowers:** use only `systematic-debugging` and `verification-before-completion`, unless the user asks for another one. Small changes need no design document or plan.
- `ponytail-task-to-pr` is not used here: work goes directly on `main`, with approval for each push.

## Project knowledge graph (graphify)

A knowledge graph of this project lives in `graphify-out/` (local only, git-ignored): code structure, the docs' concepts (flows F01–F32, FR-01–FR-12, releases, migrations, design decisions) and the links between docs and code. Use it instead of re-reading the project.

- **Starting a session:** do not re-read the whole repository. Orient with the graph:
  - `graphify query "<question>"` for the area you are about to work on (add `--budget 1500` to keep it short).
  - `graphify explain "<symbol or concept>"` for one node and its neighbours; `graphify path "<A>" "<B>"` for how two things connect.
  - `graphify section "<heading>"` prints one Markdown section, so a doc need not be opened.
  - Read `graphify-out/GRAPH_REPORT.md` only for a broad architecture review.
- Open a source file only for the lines the graph pointed to, and only before editing it or when the graph did not answer.
- Put these rules in any subagent prompt that explores the code.
- **Keeping it fresh:**
  - After changing code, run `graphify update .` (AST only, no token cost).
  - After changing docs under `docs/`, README.md or AGENTS.md, the doc concepts are stale until the semantic pass is re-run with `/graphify . --update`. That pass costs tokens, so mention it to the user rather than running it unasked.
  - If `graphify-out/graph.json` is missing (fresh clone), build it with `/graphify .`.
- `.graphifyignore` keeps generated or duplicated files (drizzle migrations, schema dumps, lockfiles, assets) out of the graph. `db/schema.ts` is the schema source of truth.
