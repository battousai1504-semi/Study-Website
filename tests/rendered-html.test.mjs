import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { loadModule } from "./helpers/load-module.mjs";

test("authentication screens preserve React hook order", async () => {
  const { ESLint } = await import("eslint");
  const eslint = new ESLint();
  const results = await eslint.lintFiles([
    fileURLToPath(new URL("../app/studyflow-app.tsx", import.meta.url)),
    fileURLToPath(new URL("../app/components/layout/NavigationShell.tsx", import.meta.url)),
  ]);
  const hookErrors = results.flatMap((result) => result.messages)
    .filter((message) => message.ruleId === "react-hooks/rules-of-hooks");
  assert.deepEqual(hookErrors, [], "All hooks must run before authentication screen returns.");
});

test("authentication and Admin-owned account lifecycle are server protected", async () => {
  const [login, changePassword, passwordCrypto, users, authz, setup, schema] = await Promise.all([
    readFile(new URL("../app/api/auth/login/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../app/api/auth/change-password/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../db/password.ts", import.meta.url), "utf8"),
    readFile(new URL("../app/api/admin/users/route.ts", import.meta.url), "utf8"),
    readFile(new URL("../db/authz.ts", import.meta.url), "utf8"),
    readFile(new URL("../db/setup.ts", import.meta.url), "utf8"),
    readFile(new URL("../db/schema.ts", import.meta.url), "utf8"),
  ]);
  assert.match(authz, /requireAdmin/);
  assert.match(login, /verifyPassword/);
  assert.match(changePassword, /must_change_password = 0/);
  assert.match(passwordCrypto, /const ITERATIONS = 100_000/);
  assert.doesNotMatch(passwordCrypto, /const ITERATIONS = 120_000/);
  assert.match(users, /role, password_hash, password_salt/);
  assert.doesNotMatch(users, /DEFAULT_LEARNER_PASSWORD/);
  assert.match(users, /temporaryPassword/);
  assert.match(users, /validName/);
  assert.match(users, /created_at, updated_at/);
  assert.doesNotMatch(users, /body\.password/);
  assert.match(passwordCrypto, /difference |=/);
  assert.match(setup, /CREATE TABLE IF NOT EXISTS users/);
  assert.match(setup, /password_hash TEXT/);
  assert.match(schema, /mustChangePassword/);
});

test("no administrator password or default credential is stored in source", async () => {
  const [setup, reset, pkg] = await Promise.all([
    readFile(new URL("../db/setup.ts", import.meta.url), "utf8"),
    readFile(new URL("../scripts/reset-admin.mjs", import.meta.url), "utf8"),
    readFile(new URL("../package.json", import.meta.url), "utf8"),
  ]);
  assert.doesNotMatch(setup, /DEFAULT_ADMIN_PASSWORD|Thu@\d/);
  assert.doesNotMatch(reset, /hashPassword\("/);
  assert.match(setup, /must_change_password,[\s\S]*?VALUES \(\?, \?, \?, \?, 'admin', \?, \?, 1, 1/);
  assert.match(setup, /validatePassword/);
  assert.match(reset, /STUDYFLOW_ADMIN_PASSWORD/);
  const parsed = JSON.parse(pkg);
  assert.equal(parsed.name, "studyflow");
  assert.equal(parsed.dependencies["@cloudflare/workerd-linux-64"], undefined);
  assert.ok(parsed.optionalDependencies["@cloudflare/workerd-linux-64"]);
});

test("local admin reset script hashes passwords compatibly with login verification", async () => {
  const { hashPassword: scriptHash, validatePassword: scriptPolicy } = await import("../scripts/reset-admin.mjs");
  const { verifyPassword, validatePassword } = await loadModule(new URL("../db/password.ts", import.meta.url));
  const { hash, salt } = scriptHash("Sf9!ExamplePass1");
  assert.equal(await verifyPassword("Sf9!ExamplePass1", salt, hash), true);
  assert.equal(await verifyPassword("Sf9!ExamplePass2", salt, hash), false);
  for (const candidate of ["short1A", "alllowercase1", "ALLUPPERCASE1", "NoDigitsHere", "Valid-Passw0rd"]) {
    assert.equal(scriptPolicy(candidate), validatePassword(candidate), candidate);
  }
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
