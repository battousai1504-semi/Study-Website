import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { d1Fixture } from './helpers/d1-fixture.mjs';
import { loadModule } from './helpers/load-module.mjs';

async function fixture(t) {
  const sqlite = new DatabaseSync(':memory:'); t.after(() => sqlite.close());
  sqlite.exec('PRAGMA foreign_keys=ON');
  sqlite.exec(await readFile(new URL('../scripts/local-schema.sql', import.meta.url),'utf8'));
  sqlite.exec(`INSERT INTO users(id,email,username,display_name,role,created_at,updated_at) VALUES('a','a@test.invalid','a','Admin','admin','',''),('l','l@test.invalid','l','Learner','learner','','');
    INSERT INTO courses(id,code,title,created_by,sharing,created_at,updated_at) VALUES(1,'C1','Course 1','a','everyone','',''),(2,'C2','Course 2','a','everyone','','');
    INSERT INTO chapters(id,course_id,title,position) VALUES(1,1,'Chapter 1',0),(2,1,'Chapter 2',1),(3,2,'Other chapter',0);
    INSERT INTO course_quizzes(id,course_id,title,status,created_at,updated_at) VALUES(1,1,'Target','published','',''),(2,2,'Other','published','','');`);
  for (let i=1;i<=506;i++) {
    sqlite.prepare(`INSERT INTO question_bank_items(id,course_id,chapter_id,prompt,explanation,source_number,review_status,created_at,updated_at)
      VALUES(?,1,?,?,?, ?,?,'','')`).run(i,i%3===0?null:i%2+1,`Question ${i}${i===1?' 50%_literal':''}`,`Explanation ${i}`,i,i%5===0?'needs_review':'ready');
    sqlite.prepare("INSERT INTO question_bank_options(bank_question_id,content,is_correct,position) VALUES(?,'Wrong',0,1),(?,'Correct',1,0)").run(i,i);
  }
  sqlite.exec(`INSERT INTO question_bank_items(id,course_id,chapter_id,prompt,created_at,updated_at) VALUES(999,2,3,'Foreign','','');
    INSERT INTO course_questions(id,quiz_id,bank_question_id,prompt,position) VALUES(1,1,506,'Existing',0);
    INSERT INTO course_question_reports(id,question_id,bank_question_id,user_id,reason,snapshot_json,created_at,updated_at) VALUES('r',1,504,'l','unclear','{}','','');`);
  let user={id:'a',role:'admin'};
  const {db,metrics}=d1Fixture(sqlite);
  const auth={requireReadyUser:async()=>{if(!user)throw new Response(null,{status:401});return{db,user};}};auth.requireUser=auth.requireReadyUser;
  const route=await loadModule(new URL('../app/api/library/question-bank/route.ts',import.meta.url),auth);
  const quizzes=await loadModule(new URL('../app/api/library/quizzes/route.ts',import.meta.url),auth);
  return{sqlite,db,metrics,route,auth,login(value){user=value;},get(query=''){return route.GET(new Request(`http://test/bank?courseId=1${query}`));},
    add(ids){return quizzes.POST(new Request('http://test/quizzes',{method:'POST',body:JSON.stringify({quizId:1,action:'add-from-bank',bankQuestionIds:ids})}));}};
}

test('cursor pagination reaches all 506 bank questions without gaps, duplicates or cross-course data',async t=>{
  const f=await fixture(t);const ids=[];let cursor=null;
  do { const r=await f.get(`&limit=100${cursor?`&cursor=${cursor}`:''}`);assert.equal(r.status,200);assert.equal(r.headers.get("cache-control"),"private, no-store");const page=await r.json();
    assert.ok(page.questions.length<=100);ids.push(...page.questions.map(q=>q.id));cursor=page.nextCursor;
    for(const q of page.questions){assert.equal(q.courseId,1);assert.equal(q.explanation,`Explanation ${q.id}`);assert.deepEqual(q.options,[{content:'Correct',isCorrect:true},{content:'Wrong',isCorrect:false}]);}
  }while(cursor);
  assert.deepEqual(ids,Array.from({length:506},(_,i)=>506-i));
  assert.ok(f.metrics.calls<=18,'three bounded requests per page, no COUNT or per-row option lookup');
});

test('filtering and exclusions run before pagination; source numbers, literal wildcard search, null chapters and reports work',async t=>{
  const f=await fixture(t);
  const first=await(await f.get('&quizId=1')).json();assert.equal(first.questions[0].id,505);assert.ok(!first.questions.some(q=>q.id===506));
  const exact=await(await f.get('&search=506&quizId=1')).json();assert.equal(exact.questions.length,0);
  const percent=await(await f.get('&search=50%25_')).json();assert.deepEqual(percent.questions.map(q=>q.id),[1]);
  const nulls=await(await f.get('&chapterId=unassigned&limit=100')).json();assert.ok(nulls.questions.length>0);assert.ok(nulls.questions.every(q=>q.chapterId===null));
  const chapter=await(await f.get('&chapterId=1&review=ready')).json();assert.ok(chapter.questions.every(q=>q.chapterId===1&&q.reviewStatus==='ready'));assert.ok(!chapter.questions.some(q=>q.id===504));
  const report=await(await f.get('&search=504&review=needs_review')).json();assert.equal(report.questions[0].id,504);assert.equal(report.questions[0].reviewStatus,'needs_review');
  const absent=await(await f.get('&chapterId=3')).json();assert.equal(absent.questions.length,0);
  f.sqlite.exec("INSERT INTO question_bank_items(id,course_id,prompt,created_at,updated_at) VALUES(507,1,'ĐIỆN ÁP và TÍN HIỆU','','')");
  const vietnamese=await(await f.get('&search='+encodeURIComponent('điện áp'))).json();assert.deepEqual(vietnamese.questions.map(q=>q.id),[507]);
});

test('bank reads validate filters and belong to the course owner and quiz/course scope',async t=>{
  const f=await fixture(t);
  for(const query of ['&limit=0','&limit=101','&limit=1.5','&cursor=0','&cursor=NaN','&chapterId=-1','&review=bad','&quizId=0','&search='+('a'.repeat(201))]) assert.equal((await f.get(query)).status,400,query);
  assert.equal((await f.get('&quizId=2')).status,404);assert.equal((await f.get('&quizId=9999')).status,404);
  f.login(null);assert.equal((await f.get()).status,401);f.login({id:'l',role:'learner'});assert.equal((await f.get()).status,404);
});

test('adding the selected bank rows preserves explanations, review status and options, keeps the quiz visible and returns the actual count',async t=>{
  const f=await fixture(t);const r=await f.add([504,503]);assert.equal(r.status,200);const result=await r.json();assert.equal(result.addedCount,2);assert.ok(result.questionId);
  const rows=f.sqlite.prepare('SELECT id,prompt,explanation,review_status FROM course_questions WHERE quiz_id=1 AND id!=1 ORDER BY position').all();
  assert.equal(rows[0].prompt,'Question 504');assert.equal(rows[0].explanation,'Explanation 504');assert.equal(result.questionId,rows[0].id);assert.equal(rows[0].review_status,'needs_review','open report cannot be copied as ready');
  assert.equal(f.sqlite.prepare('SELECT COUNT(*) AS n FROM course_answer_options').get().n,4);
  assert.equal(f.sqlite.prepare('SELECT status FROM course_quizzes WHERE id=1').get().status,'published');
  assert.equal((await f.add([503])).status,409);assert.equal((await f.add([502,999])).status,400);
  const excluded=await(await f.get('&quizId=1&search=503')).json();assert.equal(excluded.questions.length,0);
});

test('add-from-bank rolls back every row if copying options fails',async t=>{
  const f=await fixture(t);f.sqlite.exec("CREATE TRIGGER reject_options BEFORE INSERT ON course_answer_options BEGIN SELECT RAISE(ABORT,'injected'); END");
  assert.equal((await f.add([503,504])).status,500);
  assert.equal(f.sqlite.prepare('SELECT COUNT(*) AS n FROM course_questions WHERE quiz_id=1').get().n,1);
  assert.equal(f.sqlite.prepare('SELECT status FROM course_quizzes WHERE id=1').get().status,'published');
});

for(const race of ['delete bank row','already inserted']) test(`a concurrent ${race} prevents partial bank addition`,async t=>{
  const f=await fixture(t);const batch=f.db.batch.bind(f.db);
  f.db.batch=async statements=>{
    if(race==='delete bank row') f.sqlite.exec('DELETE FROM question_bank_items WHERE id=504');
    if(race==='already inserted') f.sqlite.exec("INSERT INTO course_questions(quiz_id,bank_question_id,prompt,position) VALUES(1,504,'Concurrent copy',1)");
    return batch(statements);
  };
  assert.equal((await f.add([503,504])).status,409);
  assert.equal(f.sqlite.prepare('SELECT COUNT(*) AS n FROM course_questions WHERE quiz_id=1 AND bank_question_id=503').get().n,0);
  assert.equal(f.sqlite.prepare('SELECT status FROM course_quizzes WHERE id=1').get().status,'published');
});


function archiveRequest(f, ids, method = "DELETE", courseId = 1) {
  return f.route[method](new Request("http://test/bank", { method, body: JSON.stringify({ courseId, questionIds: ids }) }));
}

test('source deletion and restore preserve quiz contents, answer options, attempts, drafts, study progress and open reports', async t => {
  const f=await fixture(t);
  f.sqlite.exec(`INSERT INTO course_answer_options(id,question_id,content,is_correct,position) VALUES(9001,1,'Existing correct',1,0),(9002,1,'Existing wrong',0,1);
    INSERT INTO course_quiz_attempts(id,user_id,quiz_id,score,total,submitted_at) VALUES('old','l',1,1,1,'');
    INSERT INTO course_quiz_responses(attempt_id,question_id,selected_option_id,is_correct) VALUES('old',1,9001,1);
    INSERT INTO course_quiz_drafts(user_id,quiz_id,answers_json,updated_at) VALUES('l',1,'{"1":[0]}','');
    INSERT INTO course_study_progress(user_id,quiz_id,snapshot_json,revision,updated_at) VALUES('l',1,'{"checkpoint":1}',1,'');`);
  const tables=['course_questions','course_answer_options','course_quiz_attempts','course_quiz_responses','course_quiz_drafts','course_study_progress','course_question_reports','question_bank_items','question_bank_options'];
  const before=tables.map(table=>f.sqlite.prepare(`SELECT * FROM ${table}`).all());
  const removed=await archiveRequest(f,[506,504]);assert.equal(removed.status,200);assert.deepEqual((await removed.json()).changedIds.sort((a,b)=>a-b),[504,506]);
  assert.deepEqual(tables.map(table=>f.sqlite.prepare(`SELECT * FROM ${table}`).all()),before);
  const active=await(await f.get('&search=506')).json();assert.equal(active.questions.length,0);
  const trash=await(await f.get('&scope=archived')).json();assert.deepEqual(trash.questions.map(q=>q.id),[506,504]);assert.equal(trash.questions[1].reviewStatus,'needs_review');
  assert.equal((await f.add([503,504])).status,400);
  assert.equal((await archiveRequest(f,[506,504],'PATCH')).status,200);
  assert.deepEqual(tables.map(table=>f.sqlite.prepare(`SELECT * FROM ${table}`).all()),before);
  assert.equal(f.sqlite.prepare('SELECT COUNT(*) AS n FROM question_bank_archives').get().n,0);
  assert.deepEqual(f.sqlite.prepare('PRAGMA foreign_key_check').all(),[]);
});

test('delete/restore 506 selected sources in one statement with bounded bindings and no loss of options',async t=>{
  const f=await fixture(t);const ids=Array.from({length:506},(_,i)=>i+1);
  let r=await archiveRequest(f,[...ids,1]);assert.equal(r.status,200);assert.equal((await r.json()).changedIds.length,506);
  assert.equal((await(await f.get()).json()).questions.length,0);
  assert.equal(f.sqlite.prepare('SELECT COUNT(*) AS n FROM question_bank_options').get().n,1012);
  r=await archiveRequest(f,ids,'PATCH');assert.equal(r.status,200);assert.equal((await r.json()).changedIds.length,506);
  assert.equal(f.sqlite.prepare('SELECT COUNT(*) AS n FROM question_bank_archives').get().n,0);
});

test('invalid, stale or cross-course source selections do not partially delete or restore',async t=>{
  const f=await fixture(t);
  for(const ids of [[503,999],[503,123456]])assert.equal((await archiveRequest(f,ids)).status,409);
  assert.equal(f.sqlite.prepare('SELECT COUNT(*) AS n FROM question_bank_archives').get().n,0);
  assert.equal((await archiveRequest(f,[504])).status,200);
  assert.equal((await archiveRequest(f,[503,504])).status,409);
  assert.equal((await archiveRequest(f,[503,504],'PATCH')).status,409);
  assert.deepEqual(f.sqlite.prepare('SELECT bank_question_id AS id FROM question_bank_archives').all().map(r=>r.id),[504]);
  assert.equal((await archiveRequest(f,[504],'PATCH',2)).status,409);
  assert.equal((await archiveRequest(f,[504],'DELETE',999)).status,404);
});

test('source mutations need the course owner, strict IDs and valid JSON without changing data',async t=>{
  const f=await fixture(t);
  for(const method of ['DELETE','PATCH']){
    for(const body of [null,[],{}, {courseId:1,questionIds:[]},{courseId:1,questionIds:[null]},{courseId:1,questionIds:['504']},{courseId:1,questionIds:[-1]},{courseId:1,questionIds:[1.5]},{courseId:1,questionIds:Array(1501).fill(504)}]){
      assert.equal((await f.route[method](new Request('http://test',{method,body:JSON.stringify(body)}))).status,400);
    }
    assert.equal((await f.route[method](new Request('http://test',{method,body:'{'}))).status,400);
    f.login(null);assert.equal((await archiveRequest(f,[504],method)).status,401);
    f.login({id:'l',role:'learner'});assert.equal((await archiveRequest(f,[504],method)).status,404);
    f.login({id:'a',role:'admin'});
  }
  assert.equal(f.sqlite.prepare('SELECT COUNT(*) AS n FROM question_bank_archives').get().n,0);
});

test('a failed archive write rolls back the whole selected group',async t=>{
  const f=await fixture(t);f.sqlite.exec("CREATE TRIGGER fail_archive BEFORE INSERT ON question_bank_archives WHEN NEW.bank_question_id=504 BEGIN SELECT RAISE(ABORT,'injected'); END");
  assert.equal((await archiveRequest(f,[503,504])).status,500);
  assert.equal(f.sqlite.prepare('SELECT COUNT(*) AS n FROM question_bank_archives').get().n,0);
});

test('archiving a source between selection validation and quiz insertion prevents every new copy',async t=>{
  const f=await fixture(t);const batch=f.db.batch.bind(f.db);
  f.db.batch=async statements=>{f.sqlite.exec("INSERT INTO question_bank_archives(bank_question_id,archived_at) VALUES(504,'')");return batch(statements);};
  assert.equal((await f.add([503,504])).status,409);
  assert.equal(f.sqlite.prepare('SELECT COUNT(*) AS n FROM course_questions WHERE quiz_id=1').get().n,1);
});

test('course and practice counts include active unassigned sources and excludes archived sources from course and chapter counts',async t=>{
  const f=await fixture(t);const course=await loadModule(new URL('../app/api/course-counts/route.ts',import.meta.url),f.auth),practice=await loadModule(new URL('../app/api/learner/practice-quizzes/route.ts',import.meta.url),f.auth);
  const read=async(route)=>{const r=await route.GET(new Request('http://test/counts?courseId=1'));assert.equal(r.status,200);return r.json();};
  const count=async()=>({...await read(course),...await read(practice)});
  const before=await count();assert.equal(before.bankQuestionCount,506);
  assert.equal((await archiveRequest(f,[502,504])).status,200);
  const after=await count();assert.equal(after.bankQuestionCount,504);
  const chapter=f.sqlite.prepare('SELECT chapter_id FROM question_bank_items WHERE id=502').get().chapter_id;
  assert.equal(after.chapters.find(ch=>ch.chapterId===chapter)?.questionCount??0,before.chapters.find(ch=>ch.chapterId===chapter).questionCount-1);
});

test('the archive migration is idempotent, preserves data and foreign key checks use primary/index lookups',async t=>{
  const f=await fixture(t);f.sqlite.exec('DROP TABLE question_bank_archives');
  const migration=await readFile(new URL('../drizzle/0016_question_bank_archives.sql',import.meta.url),'utf8');
  f.sqlite.exec(migration);f.sqlite.exec(migration);
  assert.equal(f.sqlite.prepare('SELECT COUNT(*) AS n FROM question_bank_items WHERE course_id=1').get().n,506);
  assert.equal(f.sqlite.prepare('SELECT COUNT(*) AS n FROM question_bank_archives').get().n,0);
  for(const column of ['bank_question_id','archived_by']){
    const plan=f.sqlite.prepare(`EXPLAIN QUERY PLAN SELECT rowid FROM question_bank_archives WHERE ${column} = ?`).all('test').map(r=>r.detail).join(' ');
    assert.match(plan,/SEARCH/);assert.doesNotMatch(plan,/SCAN/);
  }
});


test('archived sources cannot enter new quizzes or learner practice until restored; existing quiz stays accessible', async t => {
  const f=await fixture(t);
  const readyUser=async()=>({ db:f.db, user:{id:'l',role:'learner'} });
  f.sqlite.exec('UPDATE course_questions SET review_status=\'ready\'');
  const practice=await loadModule(new URL('../app/api/learner/practice-quizzes/route.ts',import.meta.url),{requireReadyUser:readyUser});
  const create=()=>practice.POST(new Request('http://test/practice',{method:'POST',body:JSON.stringify({courseId:1,questionCount:1})}));
  assert.equal((await archiveRequest(f,[506])).status,200);
  assert.equal((await f.add([503,506])).status,400);
  assert.equal((await create()).status,422);
  assert.equal((await archiveRequest(f,[506],'PATCH')).status,200);
  assert.equal((await create()).status,200);
  const offered=await(await practice.GET(new Request('http://test/practice?courseId=1'))).json();
  assert.equal(offered.chapters.reduce((sum,ch)=>sum+ch.questionCount,0),1);
  const counts=await loadModule(new URL('../app/api/course-counts/route.ts',import.meta.url),{requireReadyUser:readyUser});
  assert.equal((await(await counts.GET(new Request('http://test/counts?courseId=1'))).json()).bankQuestionCount,0,'the bank itself stays private');
});
