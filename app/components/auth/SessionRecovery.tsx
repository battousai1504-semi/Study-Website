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
      if (result.user.id !== user.id || result.user.mustChangePassword) { setError("Tài khoản cần đăng nhập lại từ đầu để cập nhật quyền. Sao chép nội dung chưa lưu trước khi rời phiên."); return; }
      onRecovered();
    } catch (e) { setError(e instanceof Error ? e.message : "Chưa thể đăng nhập lại."); } finally { setBusy(false); }
  }
  return <AppDialog title="Phiên đăng nhập đã hết hạn" busy={busy}><p>Nội dung đang mở được giữ trong phiên này. Đăng nhập lại cùng tài khoản rồi <strong>thử lại thao tác chưa lưu</strong>. Không tự gửi lại thay đổi.</p><form onSubmit={submit}><label>Tài khoản<input value={user.username} readOnly autoComplete="username" /></label><label>Mật khẩu<input name="password" type="password" autoComplete="current-password" required /></label>{error && <p className="form-error" role="alert">{error}</p>}<footer className="dialog-actions"><button type="button" className="secondary" disabled={busy} onClick={() => setLeave(true)}>Về trang đăng nhập</button><button className="primary" disabled={busy}>{busy ? "Đang xác thực…" : "Đăng nhập lại"}</button></footer></form>
    {leave && <AppDialog title="Rời phiên làm việc?" onClose={() => setLeave(false)}><p>Nội dung chưa lưu trong biểu mẫu/editor có thể mất. Tiến độ đã đồng bộ vẫn được giữ.</p><footer className="dialog-actions"><button className="secondary" onClick={() => setLeave(false)}>Ở lại</button><button className="primary" onClick={onLeave}>Rời phiên</button></footer></AppDialog>}
  </AppDialog>;
}
