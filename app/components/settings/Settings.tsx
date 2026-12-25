"use client";
import { useState, type FormEvent } from "react";
import type { Theme, User } from "@/app/types";
import PageHeading from "@/app/components/ui/PageHeading";
import { api } from "@/app/lib/api-client";

export default function Settings({ user, theme, onTheme, onNotice, onLogout }: { user: User; theme: Theme; onTheme: () => void; onNotice: (message: string) => void; onLogout: () => void }) {
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const element = event.currentTarget, form = new FormData(element), newPassword = String(form.get("newPassword"));
    if (newPassword !== String(form.get("confirmPassword"))) { setError("Hai lần nhập mật khẩu mới chưa khớp."); return; }
    setBusy(true); setError("");
    try {
      await api("/api/auth/change-password", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ currentPassword: form.get("currentPassword"), newPassword }) });
      element.reset(); onNotice("Đã đổi mật khẩu. Các máy khác đã bị đăng xuất.");
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Chưa đổi được mật khẩu."); }
    finally { setBusy(false); }
  }
  return <>
    <PageHeading title="Cài đặt" />
    <div className="settings-stack">
      <section className="panel"><div className="member-name"><span className="avatar" aria-hidden="true">{user.displayName.slice(0, 1).toUpperCase()}</span><div><strong>{user.displayName}</strong><small>@{user.username}</small></div></div>
        <div className="card-buttons"><button className="secondary" onClick={onTheme}>{theme === "dark" ? "Dùng giao diện sáng" : "Dùng giao diện tối"}</button><button className="secondary" onClick={onLogout}>Đăng xuất</button></div></section>
      <section className="panel"><h2>Mật khẩu</h2>
        {user.hasPassword === false ? <p>Bạn đăng nhập bằng Google nên không cần mật khẩu riêng.</p> : <form className="dialog-form" onSubmit={submit}>
          <input type="text" name="username" autoComplete="username" value={user.username} readOnly hidden />
          <label>Mật khẩu hiện tại<input name="currentPassword" type="password" autoComplete="current-password" required disabled={busy} /></label>
          <label>Mật khẩu mới<input name="newPassword" type="password" autoComplete="new-password" minLength={8} required disabled={busy} /><small>Ít nhất 8 ký tự, có chữ hoa, chữ thường và chữ số.</small></label>
          <label>Nhập lại mật khẩu mới<input name="confirmPassword" type="password" autoComplete="new-password" minLength={8} required disabled={busy} /></label>
          {error && <p className="form-error" role="alert">{error}</p>}
          <button className="primary" disabled={busy}>{busy ? "Đang lưu…" : "Đổi mật khẩu"}</button>
        </form>}
      </section>
    </div>
  </>;
}
