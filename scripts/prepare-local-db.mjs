import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { configureLocalRuntime } from "./local-runtime.mjs";

configureLocalRuntime();

const scriptsDirectory = path.dirname(fileURLToPath(import.meta.url));
const projectDirectory = path.resolve(scriptsDirectory, "..");
const wranglerCli = path.join(projectDirectory, "node_modules", "wrangler", "bin", "wrangler.js");
const wranglerConfig = path.join(projectDirectory, "wrangler.local.jsonc");
const localSchema = path.join(scriptsDirectory, "local-schema.sql");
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
  "--file",
  localSchema,
  "--yes",
], {
  cwd: projectDirectory,
  encoding: "utf8",
  env: {
    ...process.env,
    WRANGLER_LOG_PATH: path.join(projectDirectory, ".wrangler", "prepare-local-db.log"),
    MINIFLARE_REGISTRY_PATH: path.join(projectDirectory, ".wrangler", "registry"),
  },
});

if (result.status !== 0) {
  console.error("Không thể nâng cấp cơ sở dữ liệu local của StudyFlow.");
  if (result.stderr) console.error(result.stderr.trim());
  process.exit(result.status ?? 1);
}

console.log("Cơ sở dữ liệu local đã sẵn sàng.");
