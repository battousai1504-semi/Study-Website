import assert from 'node:assert/strict';
import test from 'node:test';
import { loadModule } from './helpers/load-module.mjs';
const worker=(await loadModule(new URL('../worker/legacy-proxy.ts',import.meta.url))).default;

test('legacy address forwards pending saves and sessions to the fixed new host without a redirect', async t=>{
 const original=globalThis.fetch; t.after(()=>{globalThis.fetch=original;});
 globalThis.fetch=async request=>{
  assert.equal(request.url,'https://studyflow.battousai1504.workers.dev/api/study-progress?quizId=1');
  assert.equal(request.method,'PUT');assert.equal(request.headers.get('cookie'),'studyflow_session=fake-test-session');
  assert.equal(request.headers.get('host'),null);assert.equal(await request.text(),'{"baseRevision":1}');
  assert.equal(request.redirect,'manual');
  return new Response('{"revision":2}',{status:200,headers:{'Content-Type':'application/json','Set-Cookie':'studyflow_session=fake-next-session; Path=/; HttpOnly; Secure','Cache-Control':'private, no-store'}});
 };
 const response=await worker.fetch(new Request('https://site-creator-vinext-starter.battousai1504.workers.dev/api/study-progress?quizId=1',{method:'PUT',headers:{host:'site-creator-vinext-starter.battousai1504.workers.dev',cookie:'studyflow_session=fake-test-session'},body:'{"baseRevision":1}'}));
 assert.equal(response.status,200);assert.equal(response.headers.get('X-StudyFlow-Legacy'),'1');assert.equal(response.headers.get('Location'),null);
 assert.equal(response.headers.get('Cache-Control'),'private, no-store');assert.match(response.headers.get('Set-Cookie'),/fake-next-session/);
 assert.deepEqual(await response.json(),{revision:2});
});

test('legacy proxy preserves asset/error responses and cannot be turned into an open proxy with a double-slash path',async t=>{
 const original=globalThis.fetch;t.after(()=>{globalThis.fetch=original;});
 globalThis.fetch=async request=>{
  assert.equal(new URL(request.url).hostname,'studyflow.battousai1504.workers.dev');
  assert.equal(new URL(request.url).pathname,'//attacker.invalid/file');
  return new Response('Unauthorized',{status:401,headers:{'Content-Type':'text/plain'}});
 };
 const response=await worker.fetch(new Request('https://site-creator-vinext-starter.battousai1504.workers.dev//attacker.invalid/file'));
 assert.equal(response.status,401);assert.equal(await response.text(),'Unauthorized');
});
