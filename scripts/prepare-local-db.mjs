import { spawnSync } from "node:child_process";
import { cpSync, existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { configureLocalRuntime } from "./local-runtime.mjs";

configureLocalRuntime();

const scriptsDirectory = path.dirname(fileURLToPath(import.meta.url));
const projectDirectory = path.resolve(scriptsDirectory, "..");
const wranglerCli = path.join(projectDirectory, "node_modules", "wrangler", "bin", "wrangler.js");
const wranglerConfig = path.join(projectDirectory, "wrangler.local.jsonc");
const persistenceDirectory = path.join(projectDirectory, ".wrangler", "state");
const databaseDirectory = path.join(persistenceDirectory, "v3", "d1");

function d1(...args) {
  return spawnSync(process.execPath, [
    wranglerCli, "d1", "execute", "DB", "--local", "--config", wranglerConfig, "--persist-to", persistenceDirectory, ...args, "--yes",
  ], {
    cwd: projectDirectory,
    encoding: "utf8",
    env: {
      ...process.env,
      WRANGLER_LOG_PATH: path.join(projectDirectory, ".wrangler", "prepare-local-db.log"),
      MINIFLARE_REGISTRY_PATH: path.join(projectDirectory, ".wrangler", "registry"),
    },
  });
}
function stop(message, result) {
  console.error(message);
  if (result?.stderr) console.error(result.stderr.trim());
  process.exit(result?.status || 1);
}

// A .dev.vars saved partly as UTF-16 (PowerShell's >> does this) makes the server fail with an unclear error.
const devVars = path.join(projectDirectory, ".dev.vars");
if (existsSync(devVars) && readFileSync(devVars).includes(0)) {
  stop("Tệp .dev.vars bị lẫn hai kiểu mã hóa nên web local không chạy được.\n"
    + "Mở tệp bằng VS Code, xóa dòng có ký tự lạ (hoặc gõ lại dòng đó), lưu với mã UTF-8 rồi chạy lại.");
}

// Migration 0018 adds columns, so it runs exactly once, on a database that already has data.
if (existsSync(databaseDirectory)) {
  const check = d1("--json", "--command", "SELECT name FROM pragma_table_info('courses')");
  if (check.status !== 0) stop("Không đọc được cơ sở dữ liệu local.", check);
  const columns = JSON.parse(check.stdout.slice(check.stdout.indexOf("[")))[0].results.map((row) => row.name);
  if (columns.length && !columns.includes("sharing")) {
    const backup = path.join(projectDirectory, ".wrangler", `d1-truoc-0018-${new Date().toISOString().replace(/[:.]/g, "-")}`);
    cpSync(databaseDirectory, backup, { recursive: true });
    console.log(`Đã sao lưu cơ sở dữ liệu local vào ${path.relative(projectDirectory, backup)}`);
    const upgrade = d1("--file", path.join(projectDirectory, "drizzle", "0018_ownership_sharing_signup.sql"));
    if (upgrade.status !== 0) stop("Chưa nâng cấp được cơ sở dữ liệu local. Bản sao lưu ở trên vẫn còn nguyên.", upgrade);
  }
}

const result = d1("--file", path.join(scriptsDirectory, "local-schema.sql"));
if (result.status !== 0) stop("Không thể nâng cấp cơ sở dữ liệu local của StudyFlow.", result);

console.log("Cơ sở dữ liệu local đã sẵn sàng.");
