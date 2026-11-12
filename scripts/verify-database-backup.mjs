import { readFile, writeFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import { portableBackupSql } from "./lib/sql-backup.mjs";

const input = process.argv[2];
if (!input) throw new Error("Usage: node scripts/verify-database-backup.mjs <backup.sql> [--portable]");
const backup = portableBackupSql(await readFile(input, "utf8"));
const sqlite = new DatabaseSync(":memory:");
try {
  // The fresh in-memory DB has extension loading disabled and no attached files.
  sqlite.exec(backup.sql);
  const quickCheck = sqlite.prepare("PRAGMA quick_check").all().every(row => Object.values(row)[0] === "ok");
  const foreignKeyViolations = sqlite.prepare("PRAGMA foreign_key_check").all().length;
  if (!quickCheck || foreignKeyViolations) throw new Error("Backup integrity check failed; original file preserved.");
  const output = process.argv.includes("--portable") ? `${input}.portable.sql` : null;
  if (output) await writeFile(output, backup.sql, { mode: 0o600, flag: "wx" });
  console.log(JSON.stringify({ valid: true, foreignKeyViolations, nullLiteralsEncoded: backup.encoded, portableCopyCreated: Boolean(output) }));
} finally { sqlite.close(); }
