import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";

// A composite index covers an FK only when its leading columns match that FK.
export function missingForeignKeyIndexes(sqlite) {
  const missing = [];
  const tables = sqlite.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").all();
  for (const { name } of tables) {
    const quote = (value) => `"${value.replaceAll('"', '""')}"`;
    const indexes = sqlite.prepare(`PRAGMA index_list(${quote(name)})`).all()
      .filter((index) => !index.partial)
      .map((index) => sqlite.prepare(`PRAGMA index_info(${quote(index.name)})`).all().map((column) => column.name));
    // An INTEGER PRIMARY KEY aliases rowid; SQLite exposes no separate index.
    const primary = sqlite.prepare(`PRAGMA table_info(${quote(name)})`).all().filter((column) => column.pk);
    const hasPrimaryIndex = sqlite.prepare(`PRAGMA index_list(${quote(name)})`).all().some((index) => index.origin === "pk");
    if (primary.length === 1 && primary[0].type.toUpperCase() === "INTEGER" && !hasPrimaryIndex) indexes.push([primary[0].name]);
    const groups = new Map();
    for (const key of sqlite.prepare(`PRAGMA foreign_key_list(${quote(name)})`).all()) {
      const group = groups.get(key.id) ?? [];
      group[key.seq] = key.from;
      groups.set(key.id, group);
    }
    for (const columns of groups.values()) {
      if (!indexes.some((index) => columns.every((column, i) => index[i] === column))) {
        missing.push({ table: name, columns });
      }
    }
  }
  return missing;
}

export async function auditBootstrapSchemas() {
  const report = [];
  for (const name of ["local-schema.sql", "remote-schema.sql"]) {
    const sqlite = new DatabaseSync(":memory:");
    try {
      sqlite.exec(await readFile(new URL(name, import.meta.url), "utf8"));
      report.push({ schema: name, missingForeignKeyIndexes: missingForeignKeyIndexes(sqlite) });
    } finally { sqlite.close(); }
  }
  return report;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const report = await auditBootstrapSchemas();
  console.log(JSON.stringify(report, null, 2));
  if (report.some((schema) => schema.missingForeignKeyIndexes.length)) process.exitCode = 1;
}
