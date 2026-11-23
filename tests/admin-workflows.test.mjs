import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { d1Fixture } from './helpers/d1-fixture.mjs';
import { loadModule } from './helpers/load-module.mjs';
const password = await loadModule(new URL('../db/password.ts',import.meta.url));
const request = (url,method,body,headers={})=>new Request(`http://localhost/${url}`,{method,headers,body:JSON.stringify(body)});
async function fixture(t){
 const sqlite=new DatabaseSync(':memory:');t.after(()=>sqlite.close());sqlite.exec('PRAGMA foreign_keys=ON');sqlite.exec(await readFile(new URL('../scripts/local-schema.sql',import.meta.url),'utf8'));
 sqlite.exec(`INSERT INTO users(id,email,username,display_name,role,created_at,updated_at) VALUES('admin','a@test','adminqa','Admin','admin','',''),('l','l@test','learnerqa','Learner','learner','','');
 INSERT INTO courses(id,code,title,status,created_at,updated_at) VALUES(1,'C1','Course one','published','',''),(2,'C2','Draft','draft','','');
 INSERT INTO enrollments(user_id,course_id,enrolled_at) VALUES('l',1,'original');
 INSERT INTO course_quizzes(id,course_id,title,status,created_at,updated_at) VALUES(1,1,'Existing','published','','');
 INSERT INTO course_questions(id,quiz_id,prompt) VALUES(1,1,'Question');
 INSERT INTO course_answer_options(id,question_id,content,is_correct) VALUES(1,1,'Yes',1),(2,1,'No',0);
 INSERT INTO course_quiz_attempts(id,user_id,quiz_id,score,total,submitted_at) VALUES('a','l',1,1,1,'');
 INSERT INTO course_quiz_responses(attempt_id,question_id,selected_option_id,is_correct) VALUES('a',1,1,1);
 INSERT INTO course_study_progress(user_id,quiz_id,snapshot_json,updated_at) VALUES('l',1,'{}','');
 INSERT INTO documents(id,course_id,object_key,name,size,content_type,created_at) VALUES('pdf',1,'key','QA.pdf',1,'application/pdf','');`);
 const {db,metrics}=d1Fixture(sqlite);let user={id:'admin',role:'admin',mustChangePassword:false};
 const auth={requireAdmin:async()=>{if(user?.role!=='admin')throw new Response(null,{status:user?403:401});return{db,user};},requireReadyUser:async()=>{if(!user)throw new Response(null,{status:401});return{db,user};},requireUser:async()=>{if(!user)throw new Response(null,{status:401});return{db,user};}};
 const content=await loadModule(new URL('../app/api/admin/content/route.ts',import.meta.url),auth);
 const users=await loadModule(new URL('../app/api/admin/users/route.ts',import.meta.url),auth,{'@/db/password':password});
 const access=await loadModule(new URL('../app/api/admin/course-access/route.ts',import.meta.url),auth);
 return{sqlite,db,metrics,auth,content,users,access,login(v){user=v;}};
}

test('course creation respects draft and validates status; archive preserves every child and restores draft',async t=>{
 const f=await fixture(t);
 let r=await f.content.POST(request('content','POST',{entity:'course',code:'qa3',title:'New draft',color:'#7766aa',status:'draft'}));assert.equal(r.status,200);assert.equal(f.sqlite.prepare("SELECT status FROM courses WHERE code='QA3'").get().status,'draft');
 assert.equal((await f.content.POST(request('content','POST',{entity:'course',code:'Q4',title:'X',status:'wrong'}))).status,400);
 const tables=['users','enrollments','documents','course_quizzes','course_questions','course_answer_options','course_quiz_attempts','course_quiz_responses','course_study_progress'];const before=tables.map(x=>f.sqlite.prepare(`SELECT * FROM ${x}`).all());
 assert.equal((await f.content.DELETE(request('content','DELETE',{entity:'course',id:1}))).status,200);assert.deepEqual(tables.map(x=>f.sqlite.prepare(`SELECT * FROM ${x}`).all()),before);assert.equal(f.sqlite.prepare('SELECT status FROM courses WHERE id=1').get().status,'draft');
 assert.equal((await f.content.PATCH(request('content','PATCH',{entity:'course',id:1,title:'Bad publish',code:'C1',color:'#7766aa',status:'published'}))).status,409);
 assert.equal((await f.content.PATCH(request('content','PATCH',{entity:'course',id:1,action:'restore'}))).status,200);assert.equal(f.sqlite.prepare('SELECT COUNT(*) n FROM course_archives').get().n,0);assert.equal(f.sqlite.prepare('SELECT status FROM courses WHERE id=1').get().status,'draft');
 assert.equal(f.sqlite.prepare("SELECT COUNT(*) n FROM admin_audit_events WHERE action IN ('course.archive','course.restore')").get().n,2);
});
test('archiving is atomic with audit; attempted quiz deletion is refused',async t=>{
 const f=await fixture(t);f.sqlite.exec("CREATE TRIGGER fail_audit BEFORE INSERT ON admin_audit_events BEGIN SELECT RAISE(ABORT,'failed'); END");
 assert.equal((await f.content.DELETE(request('content','DELETE',{entity:'course',id:1}))).status,500);assert.equal(f.sqlite.prepare('SELECT COUNT(*) n FROM course_archives').get().n,0);assert.equal(f.sqlite.prepare('SELECT status FROM courses WHERE id=1').get().status,'published');
 assert.equal((await f.content.DELETE(request('content','DELETE',{entity:'quiz',id:1}))).status,409);assert.equal(f.sqlite.prepare('SELECT COUNT(*) n FROM course_quiz_attempts').get().n,1);
});
test('archived courses stay inaccessible to learner quizzes/documents even after a stale republish',async t=>{
 const f=await fixture(t);await f.content.DELETE(request('content','DELETE',{entity:'course',id:1}));f.sqlite.exec("UPDATE courses SET status='published' WHERE id=1");f.login({id:'l',role:'learner'});
 const quizzes=await loadModule(new URL('../app/api/quizzes/route.ts',import.meta.url),f.auth);assert.equal((await quizzes.GET(new Request('http://localhost/api/quizzes?quizId=1'))).status,404);
 const attempts=await loadModule(new URL('../app/api/quiz-attempts/route.ts',import.meta.url),f.auth);assert.equal((await attempts.POST(request('attempts','POST',{quizId:1,answers:[]}))).status,404);assert.equal(f.sqlite.prepare('SELECT COUNT(*) n FROM course_quiz_attempts').get().n,1);
 const docs=await loadModule(new URL('../app/api/documents/route.ts',import.meta.url),f.auth,{'@/db/runtime':{getDocumentBucket(){throw new Error('must not read PDF');}}});assert.equal((await docs.GET(new Request('http://localhost/api/documents?id=pdf'))).status,403);
});
test('new learners receive unique strong temporary credentials; no password reaches audit or response cache',async t=>{
 const f=await fixture(t);const values=[];
 for(const username of ['qaone','qatwo']){const r=await f.users.POST(request('users','POST',{username,displayName:'QA Learner'}));assert.equal(r.status,200);assert.equal(r.headers.get('cache-control'),'private, no-store');const body=await r.json();values.push(body.temporaryPassword);assert.equal(password.validatePassword(body.temporaryPassword),null);const stored=f.sqlite.prepare('SELECT * FROM users WHERE username=?').get(username);assert.equal(stored.must_change_password,1);assert.ok(await password.verifyPassword(body.temporaryPassword,stored.password_salt,stored.password_hash));assert.doesNotMatch(JSON.stringify(f.sqlite.prepare('SELECT * FROM admin_audit_events').all()),new RegExp(body.temporaryPassword));}
 assert.notEqual(values[0],values[1]);assert.equal((await f.users.DELETE(request('users','DELETE',{userId:'l'}))).status,409);
});
test('lock and reset revoke sessions atomically while preserving attempts and permissions',async t=>{
 const f=await fixture(t);f.sqlite.exec("INSERT INTO sessions(id,user_id,token_hash,expires_at,created_at) VALUES('s','l','token','9999','')");
 f.sqlite.exec("CREATE TRIGGER fail_session BEFORE DELETE ON sessions BEGIN SELECT RAISE(ABORT,'failed'); END");
 assert.equal((await f.users.PATCH(request('users','PATCH',{userId:'l',action:'set-active',isActive:false}))).status,500);assert.equal(f.sqlite.prepare("SELECT is_active FROM users WHERE id='l'").get().is_active,1);
 f.sqlite.exec('DROP TRIGGER fail_session');assert.equal((await f.users.PATCH(request('users','PATCH',{userId:'l',action:'set-active',isActive:false}))).status,200);assert.equal(f.sqlite.prepare('SELECT COUNT(*) n FROM sessions').get().n,0);
 const reset=await f.users.PATCH(request('users','PATCH',{userId:'l',action:'reset-password'}));assert.equal(reset.status,200);assert.ok((await reset.json()).temporaryPassword);assert.equal(f.sqlite.prepare('SELECT COUNT(*) n FROM course_quiz_attempts').get().n,1);assert.equal(f.sqlite.prepare('SELECT COUNT(*) n FROM enrollments').get().n,1);
 assert.equal((await f.users.PATCH(request('users','PATCH',{userId:'admin',action:'set-active',isActive:false}))).status,404);
});
test('access snapshots, UTC+7 expiry and revisions prevent stale overwrites and preserve enrollment dates',async t=>{
 const f=await fixture(t);let r=await f.access.GET(new Request('http://localhost/access?userId=l'));let snapshot=await r.json();assert.equal(snapshot.revision,0);
 r=await f.access.PUT(request('access','PUT',{userId:'l',revision:0,access:[{courseId:1,expiresAt:'2026-12-01'},{courseId:2,expiresAt:null}]}));assert.equal(r.status,200);assert.equal((await r.json()).revision,1);assert.equal(f.sqlite.prepare("SELECT enrolled_at FROM enrollments WHERE course_id=1").get().enrolled_at,'original');assert.equal(f.sqlite.prepare('SELECT expires_at FROM enrollments WHERE course_id=1').get().expires_at,'2026-12-01T16:59:59.999Z');
 r=await f.access.PUT(request('access','PUT',{userId:'l',revision:0,access:[]}));assert.equal(r.status,409);assert.equal(f.sqlite.prepare('SELECT COUNT(*) n FROM enrollments').get().n,2);
 r=await f.access.PUT(request('access','PUT',{userId:'l',revision:1,access:[{courseId:1,expiresAt:null}]}));assert.equal(r.status,200);assert.equal((await r.json()).revision,2);assert.equal(f.sqlite.prepare('SELECT COUNT(*) n FROM enrollments').get().n,1);
 for(const date of ['2026-02-30','2026-13-01','not-a-date'])assert.equal((await f.access.PUT(request('access','PUT',{userId:'l',revision:2,access:[{courseId:1,expiresAt:date}]}))).status,400);
});
test('access transaction failure rolls back revision, grants and audit; 201 entries are refused not truncated',async t=>{
 const f=await fixture(t);f.sqlite.exec("CREATE TRIGGER fail_grant BEFORE INSERT ON enrollments BEGIN SELECT RAISE(ABORT,'failed'); END");
 assert.equal((await f.access.PUT(request('access','PUT',{userId:'l',revision:0,access:[{courseId:2}]}))).status,500);assert.equal(f.sqlite.prepare('SELECT COUNT(*) n FROM learner_access_versions').get().n,0);assert.equal(f.sqlite.prepare('SELECT course_id FROM enrollments').get().course_id,1);assert.equal(f.sqlite.prepare('SELECT COUNT(*) n FROM admin_audit_events').get().n,0);
 assert.equal((await f.access.PUT(request('access','PUT',{userId:'l',revision:0,access:Array(201).fill({courseId:1})}))).status,400);
});
test('Admin endpoints reject learners and unauthenticated calls',async t=>{
 const f=await fixture(t);const audit=await loadModule(new URL('../app/api/admin/audit/route.ts',import.meta.url),f.auth);
 for(const [u,status] of [[null,401],[{id:'l',role:'learner'},403]]){f.login(u);for(const r of [()=>f.content.DELETE(request('content','DELETE',{entity:'course',id:1})),()=>f.users.PATCH(request('users','PATCH',{userId:'l',action:'reset-password'})),()=>f.access.GET(new Request('http://localhost/access?userId=l')),()=>audit.GET(new Request('http://localhost/audit'))])assert.equal((await r()).status,status);}
});
test('audit cursor pages and entity filters are bounded and indexed',async t=>{
 const f=await fixture(t);for(let i=0;i<60;i++)f.sqlite.prepare("INSERT INTO admin_audit_events(actor_id,action,entity_type,entity_id,created_at) VALUES('admin','course.update','course',?,'')").run(String(i));
 const route=await loadModule(new URL('../app/api/admin/audit/route.ts',import.meta.url),f.auth);let p=await(await route.GET(new Request('http://localhost/audit?action=course'))).json();assert.equal(p.events.length,25);const next=await(await route.GET(new Request('http://localhost/audit?action=course&cursor='+p.nextCursor))).json();assert.equal(next.events.length,25);assert.ok(!next.events.some(e=>p.events.some(x=>x.id===e.id)));
 const plan=f.sqlite.prepare("EXPLAIN QUERY PLAN SELECT id FROM admin_audit_events WHERE entity_type='course' AND id<50 ORDER BY id DESC LIMIT 26").all();assert.match(JSON.stringify(plan),/SEARCH.*idx_admin_audit_entity/);
});
test('automatic-role login and persistent limits reject excess attempts before creating a session',async t=>{
 const f=await fixture(t);const hashed=await password.hashPassword('Synthetic123');f.sqlite.prepare("UPDATE users SET password_hash=?, password_salt=? WHERE id='admin'").run(hashed.hash,hashed.salt);let sessions=0;
 const login=await loadModule(new URL('../app/api/auth/login/route.ts',import.meta.url),{createSession:async()=>{sessions++;return 'qa-cookie';}},{'@/db/password':password,'@/db/runtime':{getDatabase:()=>f.db},'@/db/setup':{DEFAULT_ADMIN_USERNAME:'unused',ensureDefaultAdmin:async()=>{throw Error('no bootstrap');}}});
 let r=await login.POST(request('login','POST',{username:'adminqa',password:'Synthetic123',role:'learner'},{'cf-connecting-ip':'192.0.2.1'}));assert.equal(r.status,200);assert.equal((await r.json()).user.role,'admin');
 for(let i=0;i<9;i++)assert.equal((await login.POST(request('login','POST',{username:'adminqa',password:'wrong'},{'cf-connecting-ip':'192.0.2.1'}))).status,401);
 r=await login.POST(request('login','POST',{username:'adminqa',password:'Synthetic123'},{'cf-connecting-ip':'192.0.2.1'}));assert.equal(r.status,429);assert.ok(Number(r.headers.get('retry-after'))>0);assert.equal(sessions,1);assert.equal(r.headers.get('set-cookie'),null);
 assert.equal((await login.POST(request('login','POST',{username:'adminqa',password:'Synthetic123'},{'cf-connecting-ip':'192.0.2.2'}))).status,200);
 f.sqlite.exec('UPDATE login_rate_limits SET expires_at=0');assert.equal((await login.POST(request('login','POST',{username:'adminqa',password:'Synthetic123'},{'cf-connecting-ip':'192.0.2.1'}))).status,200);
 assert.doesNotMatch(JSON.stringify(f.sqlite.prepare('SELECT * FROM login_rate_limits').all()),/192\.0\.2|adminqa|Synthetic123/);
});
test('0017 is idempotent and migration never rewrites existing course or learner data',async t=>{
 const f=await fixture(t);const before=f.sqlite.prepare('SELECT * FROM users').all();const sql=await readFile(new URL('../drizzle/0017_admin_workflows.sql',import.meta.url),'utf8');f.sqlite.exec(sql);f.sqlite.exec(sql);assert.deepEqual(f.sqlite.prepare('SELECT * FROM users').all(),before);assert.deepEqual(f.sqlite.prepare('PRAGMA foreign_key_check').all(),[]);
});
test('a blocked login IP cannot create unbounded username buckets',async t=>{
 const f=await fixture(t);const {checkLoginLimit}=await loadModule(new URL('../lib/login-limits.ts',import.meta.url),{},{'@/db/password':password});
 for(let i=0;i<40;i++)assert.equal(await checkLoginLimit(f.db,new Request('http://localhost/login', {headers:{'cf-connecting-ip':'192.0.2.40'}}),'user'+i),0);
 const before=f.sqlite.prepare('SELECT COUNT(*) n FROM login_rate_limits').get().n;
 for(let i=40;i<50;i++)assert.ok(await checkLoginLimit(f.db,new Request('http://localhost/login', {headers:{'cf-connecting-ip':'192.0.2.40'}}),'user'+i)>0);
 assert.equal(f.sqlite.prepare('SELECT COUNT(*) n FROM login_rate_limits').get().n,before);
});
test('a newly archived course between access validation and the batch cannot receive a new grant',async t=>{
 const f=await fixture(t);const batch=f.db.batch.bind(f.db);let first=true;f.db.batch=async statements=>{if(first){first=false;f.sqlite.exec("INSERT INTO course_archives(course_id,archived_at) VALUES(2,'now')");}return batch(statements);};
 const r=await f.access.PUT(request('access','PUT',{userId:'l',revision:0,access:[{courseId:1},{courseId:2}]}));assert.equal(r.status,409);assert.equal(f.sqlite.prepare('SELECT COUNT(*) n FROM enrollments').get().n,1);assert.equal(f.sqlite.prepare('SELECT COUNT(*) n FROM learner_access_versions').get().n,0);
});
test('navigation addresses round-trip and late requests are invalidated on navigation',async()=>{
 const {parseRoute,routeHash}=await loadModule(new URL('../app/lib/navigation.ts',import.meta.url));const {RequestSequence}=await loadModule(new URL('../app/lib/request-sequence.ts',import.meta.url));
 for(const r of [{view:'learners'},{view:'settings'},{view:'course',courseId:3},{view:'course',courseId:3,quizId:4,mode:'edit'}])assert.deepEqual(parseRoute(routeHash(r)),r);
 for(const hash of ['#/courses/-1','#/courses/NaN'])assert.deepEqual(parseRoute(hash),{view:'courses'});assert.equal(parseRoute('#/unknown').view,'home');
 const sequence=new RequestSequence(),old=sequence.next(),current=sequence.next();assert.equal(sequence.isCurrent(old),false);assert.equal(sequence.isCurrent(current),true);sequence.cancel();assert.equal(sequence.isCurrent(current),false);
});
