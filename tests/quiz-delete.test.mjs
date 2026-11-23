import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { d1Fixture } from './helpers/d1-fixture.mjs';
import { loadModule } from './helpers/load-module.mjs';

async function fixture(t, count = 3) {
  const sqlite = new DatabaseSync(':memory:'); t.after(() => sqlite.close());
  sqlite.exec('PRAGMA foreign_keys=ON');
  sqlite.exec(await readFile(new URL('../scripts/local-schema.sql', import.meta.url), 'utf8'));
  sqlite.exec("INSERT INTO users(id,email,username,display_name,role,created_at,updated_at) VALUES('admin','admin@test.invalid','admin','Admin','admin','',''),('learner','learner@test.invalid','learner','Learner','learner','',''); INSERT INTO courses(id,code,title,created_at,updated_at) VALUES(1,'C','Course','',''); INSERT INTO course_quizzes(id,course_id,title,status,created_at,updated_at) VALUES(1,1,'Quiz','published','',''),(2,1,'Other quiz','published','',''); INSERT INTO question_bank_items(id,course_id,prompt,created_at,updated_at) VALUES(1,1,'Bank source','',''); INSERT INTO question_bank_options(bank_question_id,content,is_correct,position) VALUES(1,'Original',1,0)");
  for (let i=1;i<=count;i++) {
    sqlite.prepare("INSERT INTO course_questions(id,quiz_id,prompt,position,bank_question_id) VALUES(?,1,?,?,1)").run(i,`Question ${i}`,i);
    sqlite.prepare("INSERT INTO course_answer_options(question_id,content,is_correct,position) VALUES(?,'A',1,0),(?,'B',0,1)").run(i,i);
  }
  sqlite.exec("INSERT INTO course_questions(id,quiz_id,prompt,position) VALUES(2000,2,'Other',0); INSERT INTO course_question_reports(id,question_id,bank_question_id,user_id,reason,snapshot_json,created_at,updated_at) VALUES('report',1,1,'learner','unclear','{}','','')");
  const { db, metrics } = d1Fixture(sqlite);
  let user = { id: 'admin', role: 'admin' };
  const route = await loadModule(new URL('../app/api/admin/quizzes/route.ts', import.meta.url), {
    requireAdmin: async () => { if (!user || user.role !== 'admin') throw new Response(null,{status:user?403:401}); return { db, user }; },
  });
  return {sqlite,db,metrics, login(value){user=value;}, remove(body){return route.DELETE(new Request('http://studyflow.test/api/admin/quizzes',{method:'DELETE',body:JSON.stringify(body)}));},route};
}

const countQuestions = f => f.sqlite.prepare('SELECT COUNT(*) AS n FROM course_questions WHERE quiz_id=1').get().n;
const quizStatus = f => f.sqlite.prepare('SELECT status FROM course_quizzes WHERE id=1').get().status;

test('single delete removes the actual question and dependents, preserves bank and other quizzes, and drafts the quiz', async t => {
  const f=await fixture(t);
  const r=await f.remove({quizId:1,questionId:1}); assert.equal(r.status,200);
  assert.deepEqual((await r.json()).deletedIds,[1]);
  assert.equal(countQuestions(f),2); assert.equal(quizStatus(f),'draft');
  assert.equal(f.sqlite.prepare('SELECT COUNT(*) AS n FROM course_answer_options WHERE question_id=1').get().n,0);
  assert.equal(f.sqlite.prepare('SELECT COUNT(*) AS n FROM course_question_reports').get().n,0);
  assert.equal(f.sqlite.prepare('SELECT COUNT(*) AS n FROM question_bank_items').get().n,1);
  assert.equal(f.sqlite.prepare('SELECT COUNT(*) AS n FROM question_bank_options').get().n,1);
  assert.equal(f.sqlite.prepare('SELECT COUNT(*) AS n FROM course_questions WHERE quiz_id=2').get().n,1);
  assert.equal((await f.remove({quizId:1,questionId:1})).status,404,'Missing IDs cannot report successful deletion');
  assert.deepEqual(f.sqlite.prepare('PRAGMA foreign_key_check').all(),[]);
});

test('bulk delete handles a 506-question import with bounded bindings and duplicate IDs', async t => {
  const f=await fixture(t,506);
  const r=await f.remove({quizId:1,questionIds:[...Array.from({length:506},(_,i)=>i+1),1]});
  assert.equal(r.status,200); assert.equal((await r.json()).deletedIds.length,506);
  assert.equal(countQuestions(f),0); assert.equal(quizStatus(f),'draft');
  assert.equal(f.sqlite.prepare('SELECT COUNT(*) AS n FROM course_answer_options').get().n,0);
  assert.equal(f.sqlite.prepare('SELECT COUNT(*) AS n FROM question_bank_items').get().n,1);
});

test('invalid or cross-quiz selections reject before any write, including partial matches', async t => {
  const f=await fixture(t);
  for(const [body,status] of [
    [{quizId:1,questionIds:[1,2000]},404],[{quizId:1,questionIds:[1,999]},404],
    [{quizId:999,questionIds:[1]},404],[{quizId:1,questionIds:[]},400],
    [{quizId:1,questionIds:[-1]},400],[{quizId:1,questionIds:[1.5]},400],
    [{quizId:1,questionIds:[null]},400],[{quizId:1,questionIds:['1']},400],
    [{quizId:1,questionIds:[1],questionId:1},400],[{quizId:1,questionIds:Array(1501).fill(1)},400],
    [null,400],
  ]) { assert.equal((await f.remove(body)).status,status); assert.equal(countQuestions(f),3); assert.equal(quizStatus(f),'published'); }
  assert.equal((await f.route.DELETE(new Request('http://studyflow.test',{method:'DELETE',body:'{'}))).status,400);
  f.sqlite.exec('UPDATE course_quizzes SET is_archived=1 WHERE id=1');
  assert.equal((await f.remove({quizId:1,questionId:1})).status,404);
});

test('delete enforces Admin access and protects attempted quizzes', async t => {
  const f=await fixture(t);
  f.login(null); assert.equal((await f.remove({quizId:1,questionId:1})).status,401);
  f.login({id:'learner',role:'learner'}); assert.equal((await f.remove({quizId:1,questionIds:[1,2]})).status,403);
  f.login({id:'admin',role:'admin'});
  f.sqlite.exec("INSERT INTO course_quiz_attempts(id,user_id,quiz_id,score,total,submitted_at) VALUES('history','learner',1,1,3,'')");
  assert.equal((await f.remove({quizId:1,questionIds:[1,2]})).status,409);
  assert.equal(countQuestions(f),3); assert.equal(quizStatus(f),'published');
  assert.equal(f.sqlite.prepare('SELECT score FROM course_quiz_attempts').get().score,1);
});

test('a failed quiz update rolls back deletion, options and reports in the same transaction', async t => {
  const f=await fixture(t);
  f.sqlite.exec("CREATE TRIGGER fail_delete BEFORE UPDATE ON course_quizzes BEGIN SELECT RAISE(ABORT,'injected update failure'); END");
  assert.equal((await f.remove({quizId:1,questionIds:[1,2]})).status,500);
  assert.equal(countQuestions(f),3); assert.equal(quizStatus(f),'published');
  assert.equal(f.sqlite.prepare('SELECT COUNT(*) AS n FROM course_answer_options').get().n,6);
  assert.equal(f.sqlite.prepare('SELECT COUNT(*) AS n FROM course_question_reports').get().n,1);
});

test('an attempt arriving after validation prevents every deletion and leaves quiz published', async t => {
  const f=await fixture(t); const batch=f.db.batch.bind(f.db);
  f.db.batch=async statements=>{f.sqlite.exec("INSERT INTO course_quiz_attempts(id,user_id,quiz_id,score,total,submitted_at) VALUES('concurrent','learner',1,1,3,'')");return batch(statements);};
  assert.equal((await f.remove({quizId:1,questionIds:[1,2]})).status,409);
  assert.equal(countQuestions(f),3); assert.equal(quizStatus(f),'published');
});

test('a concurrent deletion cannot turn a selected group into a partial delete', async t => {
  const f=await fixture(t);const batch=f.db.batch.bind(f.db);
  f.db.batch=async statements=>{f.sqlite.exec('DELETE FROM course_questions WHERE id=1');return batch(statements);};
  assert.equal((await f.remove({quizId:1,questionIds:[1,2]})).status,409);
  assert.equal(countQuestions(f),2); assert.equal(quizStatus(f),'published');
  assert.equal(f.sqlite.prepare('SELECT id FROM course_questions WHERE id=2').get().id,2);
});

test('favicon fallbacks contain valid 16/32/48 PNG frames and a 32px PNG', async () => {
  const ico=await readFile(new URL('../public/favicon.ico',import.meta.url));
  assert.equal(ico.readUInt16LE(2),1); assert.equal(ico.readUInt16LE(4),3);
  for(let i=0;i<3;i++) { const p=6+i*16;const size=[16,32,48][i];const offset=ico.readUInt32LE(p+12);const length=ico.readUInt32LE(p+8);
    assert.equal(ico[p],size); assert.ok(offset+length<=ico.length);
    assert.equal(ico.subarray(offset,offset+8).toString('hex'),'89504e470d0a1a0a');
    assert.equal(ico.readUInt32BE(offset+16),size); assert.equal(ico.readUInt32BE(offset+20),size);
  }
  const png=await readFile(new URL('../public/favicon-32.png',import.meta.url));
  assert.equal(png.readUInt32BE(16),32); assert.equal(png.readUInt32BE(20),32);
});
