# StudyFlow release workflow

- Develop and test locally by default.
- Deploying/publishing production or applying a remote database migration requires the user's explicit approval for that particular release. Previous approvals do not authorize subsequent releases, including hotfixes.
- Before requesting release approval, provide the finished changes, verification results, local test instructions, and any pending migration. Do not deploy while the user is reviewing locally.

- Each Git push requires the user's approval for that push and an accompanying update to README.md.
