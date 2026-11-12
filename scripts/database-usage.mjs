import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";

// Explicitly invoked, read-only operator command. Do not expose SQL literals or bindings.
const root = fileURLToPath(new URL("../", import.meta.url));
const result = spawnSync(process.execPath, [
  fileURLToPath(new URL("../node_modules/wrangler/bin/wrangler.js", import.meta.url)),
  "d1", "insights", "DB", "--config", "wrangler.studyflow.jsonc",
  "--time-period", "1d", "--sort-by", "reads", "--limit", "10", "--json",
], { cwd: root, encoding: "utf8", env: { ...process.env, WRANGLER_LOG_PATH: `${root}/.wrangler/database-usage.log` } });
if (result.status !== 0) {
  console.error("Không đọc được D1 Insights. Kiểm tra đăng nhập Wrangler hoặc xem D1 → Metrics trên Cloudflare Dashboard.");
  process.exitCode = 1;
} else {
  const start = result.stdout.indexOf("[\n");
  const rows = JSON.parse(start < 0 ? result.stdout : result.stdout.slice(start));
  console.log(JSON.stringify({
    window: "last 24 hours; historical queries may predate the fix",
    note: "Top 10 SQL shapes, not total account daily usage. View account D1 Metrics for quota usage.",
    queries: rows.map(row => {
      const shape = row.query.replace(/'(?:''|[^'])*'/g, "?").replace(/\s+/g, " ").trim();
      return {
        fingerprint: createHash("sha256").update(shape).digest("hex").slice(0, 12),
        operation: shape.split(" ")[0],
        tables: [...new Set([...shape.matchAll(/\b(?:FROM|JOIN|UPDATE|INTO)\s+([a-zA-Z_][a-zA-Z_0-9]*)/gi)].map(match => match[1]))],
        averageRowsRead: row.avgRowsRead, totalRowsRead: row.totalRowsRead,
        executions: row.numberOfTimesRun,
        investigate: row.avgRowsRead > 25_000,
      };
    }),
  }, null, 2));
}
