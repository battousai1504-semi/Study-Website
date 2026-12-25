"use client";
import { useState, type FormEvent } from "react";
import AppDialog from "@/app/components/ui/AppDialog";
import { api } from "@/app/lib/api-client";
import type { User } from "@/app/types";
export default function SessionRecovery({ user, onRecovered, onLeave }: { user: User; onRecovered: () => void; onLeave: () => void }) {
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [leave, setLeave] = useState(false);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); const form = e.currentTarget; setBusy(true); setError("");
    try {
      const result = await api<{ user: User }>("/api/auth/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ username: user.username, password: new FormData(form).get("password") }) });
      if (result.user.id !== user.id || result.user.mustChangePassword) { setError("Hãy sao chép nội dung chưa lưu, rồi về trang đăng nhập."); return; }
      onRecovered();
    } catch (e) { setError(e instanceof Error ? e.message : "Chưa thể đăng nhập lại."); } finally { setBusy(false); }
  }
  const leaveDialog = leave && <AppDialog title="Về trang đăng nhập?" onClose={() => setLeave(false)}><p>Phần đang nhập dở và chưa lưu sẽ mất.</p><footer className="dialog-actions"><button className="secondary" onClick={() => setLeave(false)}>Ở lại</button><button className="primary" onClick={onLeave}>Về trang đăng nhập</button></footer></AppDialog>;
  // Google sign-in has to leave the page, so there is no way to keep unsaved text for these accounts.
  if (user.hasPassword === false) return <AppDialog title="Bạn cần đăng nhập lại"><p>Phiên đăng nhập đã hết hạn. Nếu đang soạn dở, hãy sao chép nội dung chưa lưu trước.</p><footer className="dialog-actions"><button className="secondary" onClick={() => setLeave(true)}>Về trang đăng nhập</button><a className="primary" href="/api/auth/google/start">Đăng nhập bằng Google</a></footer>{leaveDialog}</AppDialog>;
  return <AppDialog title="Bạn cần đăng nhập lại" busy={busy}><p>Phiên đăng nhập đã hết hạn. Nội dung trên màn hình vẫn còn; đăng nhập xong hãy bấm lại nút vừa rồi.</p><form className="dialog-form" onSubmit={submit}><label>Tên đăng nhập<input value={user.username} readOnly autoComplete="username" /></label><label>Mật khẩu<input name="password" type="password" autoComplete="current-password" required /></label>{error && <p className="form-error" role="alert">{error}</p>}<footer className="dialog-actions"><button type="button" className="secondary" disabled={busy} onClick={() => setLeave(true)}>Về trang đăng nhập</button><button className="primary" disabled={busy}>{busy ? "Đang đăng nhập…" : "Đăng nhập lại"}</button></footer></form>
    {leaveDialog}
  </AppDialog>;
}
