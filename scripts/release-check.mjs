import { spawnSync } from 'node:child_process';
// Local-only release gate. This command neither migrates remote D1 nor publishes/pushes.
const steps = [
  ['npm', ['test']],
  ['npx', ['tsc', '--noEmit']],
  ['npx', ['wrangler', 'deploy', '--dry-run', '--config', 'dist/server/wrangler.json']],
];
for (const [cmd, args] of steps) {
  const result = spawnSync(cmd, args, { stdio: 'inherit', env: { ...process.env, STUDYFLOW_WORKER_CONFIG: 'wrangler.studyflow.jsonc' } });
  if (result.status !== 0) process.exit(result.status ?? 1);
}
console.log('Local release checks passed. Review pending migrations and verified backups; obtain approval for this release before remote migration, deployment or Git push.');
