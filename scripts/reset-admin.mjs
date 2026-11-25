// Creates or resets the LOCAL administrator account (Wrangler's local D1 state only).
//
// The password is never stored in the repository:
//   STUDYFLOW_ADMIN_PASSWORD='YourPassw0rd' npm run admin:reset   # use your own
//   npm run admin:reset                                            # generate one and print it once
//
// The account must change the password at the next sign-in, and any existing
// sessions of the administrator are revoked. This script never touches production.
import { spawnSync } from "node:child_process";
import { pbkdf2Sync, randomBytes, randomUUID } from "node:crypto";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ADMIN_USERNAME = "minhthu";

function generatePassword() {
  return `Sf9!${randomBytes(12).toString("hex")}`;
}

// Same policy as db/password.ts validatePassword (Node cannot import that .ts file directly).
export function validatePassword(password) {
  if (password.length < 8) return "Mật khẩu phải có ít nhất 8 ký tự.";
  if (!/[A-Z]/.test(password) || !/[a-z]/.test(password) || !/\d/.test(password)) {
    return "Mật khẩu cần có chữ hoa, chữ thường và chữ số.";
  }
  return null;
}

// Same derivation as db/password.ts: PBKDF2-SHA256, 100,000 iterations, 16-byte salt, base64.
// tests/rendered-html.test.mjs checks that verifyPassword() accepts these hashes.
export function hashPassword(password, salt = randomBytes(16).toString("base64")) {
  const hash = pbkdf2Sync(password, Buffer.from(salt, "base64"), 100_000, 32, "sha256").toString("base64");
  return { hash, salt };
}

async function main() {
  const supplied = process.env.STUDYFLOW_ADMIN_PASSWORD;
  const password = supplied || generatePassword();
  const problem = validatePassword(password);
  if (problem) {
    console.error(`STUDYFLOW_ADMIN_PASSWORD không hợp lệ: ${problem}`);
    process.exit(1);
  }

  const { hash, salt } = hashPassword(password);
  const now = new Date().toISOString();
  const sql = [
    `INSERT OR IGNORE INTO users (id, email, username, display_name, role, password_hash, password_salt, must_change_password, is_active, created_at, updated_at) VALUES ('${randomUUID()}', '${ADMIN_USERNAME}@studyflow.local', '${ADMIN_USERNAME}', 'Minh Thu', 'admin', '${hash}', '${salt}', 1, 1, '${now}', '${now}')`,
    `UPDATE users SET password_hash = '${hash}', password_salt = '${salt}', must_change_password = 1, is_active = 1, updated_at = '${now}' WHERE username = '${ADMIN_USERNAME}' AND role = 'admin'`,
    `DELETE FROM sessions WHERE user_id IN (SELECT id FROM users WHERE username = '${ADMIN_USERNAME}')`,
  ].join("; ");

  const projectDirectory = path.resolve(__dirname, "..");
  const wranglerCli = path.join(projectDirectory, "node_modules", "wrangler", "bin", "wrangler.js");
  const wranglerConfig = path.join(projectDirectory, "wrangler.local.jsonc");
  const persistenceDirectory = path.join(projectDirectory, ".wrangler", "state");

  const result = spawnSync(process.execPath, [
    wranglerCli, "d1", "execute", "DB", "--local",
    "--config", wranglerConfig, "--persist-to", persistenceDirectory,
    "--command", sql,
  ], { cwd: projectDirectory, encoding: "utf8" });

  if (result.status !== 0) {
    console.error(result.stderr || result.stdout);
    process.exit(result.status ?? 1);
  }
  console.log(`Đã đặt lại tài khoản quản trị local "${ADMIN_USERNAME}". Bạn sẽ phải đổi mật khẩu ở lần đăng nhập tiếp theo.`);
  if (!supplied) console.log(`Mật khẩu tạm (chỉ hiển thị một lần): ${password}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
