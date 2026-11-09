import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { configureLocalRuntime } from "./local-runtime.mjs";

configureLocalRuntime();

const scriptsDirectory = path.dirname(fileURLToPath(import.meta.url));
const projectDirectory = path.resolve(scriptsDirectory, "..");
const serverDirectory = path.join(projectDirectory, "dist", "server");
const wranglerConfig = path.join(serverDirectory, "wrangler.json");
const wranglerCli = path.join(
  projectDirectory,
  "node_modules",
  "wrangler",
  "bin",
  "wrangler.js",
);

if (!existsSync(wranglerConfig)) {
  console.error("Chưa tìm thấy bản build. Hãy chạy `npm run build` trước.");
  process.exit(1);
}

const extraArguments = process.argv.slice(2);
const hasCustomPort = extraArguments.some(
  (argument) => argument === "--port" || argument.startsWith("--port="),
);
const argumentsForWrangler = [
  wranglerCli,
  "dev",
  "--config",
  path.relative(projectDirectory, wranglerConfig),
  "--persist-to",
  path.join(".wrangler", "state"),
  "--show-interactive-dev-session=false",
  ...(hasCustomPort ? [] : ["--port", process.env.PORT ?? "3000"]),
  ...extraArguments,
];

const child = spawn(process.execPath, argumentsForWrangler, {
  cwd: projectDirectory,
  stdio: "inherit",
  env: {
    ...process.env,
    WRANGLER_LOG_PATH:
      process.env.WRANGLER_LOG_PATH ??
      path.join(projectDirectory, ".wrangler", "start.log"),
    MINIFLARE_REGISTRY_PATH:
      process.env.MINIFLARE_REGISTRY_PATH ??
      path.join(projectDirectory, ".wrangler", "registry"),
  },
});

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => child.kill(signal));
}

child.on("error", (error) => {
  console.error("Không thể khởi động StudyFlow:", error.message);
  process.exit(1);
});

child.on("exit", (code) => process.exit(code ?? 0));
