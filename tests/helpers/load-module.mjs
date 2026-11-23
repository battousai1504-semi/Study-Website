import { readFile } from "node:fs/promises";
import ts from "typescript";

// Transpile fixtures with the project's TypeScript dependency, including Node builds without type stripping.
export async function loadModule(url, auth = {}, dependencies = {}) {
  const source = await readFile(url, "utf8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  });
  const compiledModule = { exports: {} };
  const require = (name) => {
    if (Object.hasOwn(dependencies, name)) return dependencies[name];
    if (name === "@/db/authz") return auth;
    if (name === "@/lib/database-errors") return databaseErrors;
    if (name === "@/lib/admin-workflows") return adminWorkflows;
    if (name === "@/lib/login-limits") return loginLimits;
    throw new Error(`Unexpected test dependency: ${name}`);
  };
  new Function("require", "module", "exports", outputText)(require, compiledModule, compiledModule.exports);
  return compiledModule.exports;
}

const databaseErrors = await loadModule(new URL("../../lib/database-errors.ts", import.meta.url));

const adminWorkflows = await loadModule(new URL("../../lib/admin-workflows.ts", import.meta.url));
const password = await loadModule(new URL("../../db/password.ts", import.meta.url));
const loginLimits = await loadModule(new URL("../../lib/login-limits.ts", import.meta.url), {}, { "@/db/password": password });
