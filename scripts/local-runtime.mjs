import { createRequire } from "node:module";

const require = createRequire(import.meta.url);

export function configureLocalRuntime(environment = process.env) {
  // Wrangler's bundled workerd predates our compatibility date. The project already pins a newer Linux runtime.
  if (process.platform === "linux" && process.arch === "x64" && !environment.MINIFLARE_WORKERD_PATH) {
    environment.MINIFLARE_WORKERD_PATH = require.resolve("@cloudflare/workerd-linux-64/bin/workerd");
  }
}
