import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

async function main() {
  const { hashPassword } = await import("../db/password.ts");
  const { hash, salt } = await hashPassword("Thu@03112006");

  const sql = `UPDATE users SET password_hash = '${hash}', password_salt = '${salt}' WHERE username = 'minhthu'`;
  
  const projectDirectory = path.resolve(__dirname, "..");
  const wranglerCli = path.join(projectDirectory, "node_modules", "wrangler", "bin", "wrangler.js");
  const wranglerConfig = path.join(projectDirectory, "wrangler.local.jsonc");
  const persistenceDirectory = path.join(projectDirectory, ".wrangler", "state");
  
  const result = spawnSync(process.execPath, [
    wranglerCli,
    "d1",
    "execute",
    "DB",
    "--local",
    "--config",
    wranglerConfig,
    "--persist-to",
    persistenceDirectory,
    "--command",
    sql,
  ], { cwd: projectDirectory, encoding: "utf8" });

  if (result.status === 0) {
    console.log("Reset admin password successfully!");
  } else {
    console.error(result.stderr);
  }
}

main().catch(console.error);
