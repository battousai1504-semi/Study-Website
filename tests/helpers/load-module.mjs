import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const root = fileURLToPath(new URL("../../", import.meta.url));
const compiled = new Map();
function compile(file) {
  if (!compiled.has(file)) compiled.set(file, ts.transpileModule(readFileSync(file, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
  }).outputText);
  return compiled.get(file);
}

/**
 * Transpile project modules with the project's TypeScript, including Node builds without type stripping.
 * `auth` replaces @/db/authz and `dependencies` replaces any module by its import name; every other
 * project import is loaded from disk, so tests run the real shared code. Packages must be injected.
 */
export function moduleLoader(auth, dependencies = {}) {
  const loaded = new Map();
  function load(file) {
    if (loaded.has(file)) return loaded.get(file).exports;
    const compiledModule = { exports: {} };
    loaded.set(file, compiledModule);
    const require = (name) => {
      if (Object.hasOwn(dependencies, name)) return dependencies[name];
      if (name === "@/db/authz" && auth) return auth;
      const base = name.startsWith("@/") ? path.join(root, name.slice(2)) : name.startsWith(".") ? path.resolve(path.dirname(file), name) : null;
      const target = base && [base, `${base}.ts`, `${base}.tsx`].find((candidate) => /\.tsx?$/.test(candidate) && existsSync(candidate));
      if (!target) throw new Error(`Unexpected test dependency: ${name}`);
      return load(target);
    };
    new Function("require", "module", "exports", compile(file))(require, compiledModule, compiledModule.exports);
    return compiledModule.exports;
  }
  return (url) => load(url instanceof URL ? fileURLToPath(url) : path.join(root, url));
}

export async function loadModule(url, auth = {}, dependencies = {}) {
  return moduleLoader(auth, dependencies)(url);
}
