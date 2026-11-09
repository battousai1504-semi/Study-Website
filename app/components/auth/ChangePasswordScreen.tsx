"use client";

import { FormEvent, useState } from "react";
import type { Theme, User } from "@/app/types";
import { api } from "@/app/lib/api-client";
import StudyFlowBrand from "@/app/components/ui/StudyFlowBrand";
import ThemeButton from "@/app/components/ui/ThemeButton";

export default function ChangePasswordScreen({
  user,
  theme,
  onTheme,
  onChanged,
}: {
  user: User;
  theme: Theme;
  onTheme: () => void;
  onChanged: () => Promise<void>;
}) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const newPassword = String(form.get("newPassword"));
    if (newPassword !== String(form.get("confirmPassword"))) {
      return setError("Mật khẩu xác nhận chưa khớp.");
    }
    setBusy(true);
    setError("");
    try {
      await api("/api/auth/change-password", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ currentPassword: form.get("currentPassword"), newPassword }),
      });
      await onChanged();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Không thể đổi mật khẩu.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="password-shell">
      <div className="password-top">
        <div className="login-brand">
          <StudyFlowBrand />
        </div>
        <ThemeButton theme={theme} onClick={onTheme} />
      </div>
      <form className="password-card" onSubmit={submit}>
        <span className="security-icon">⌁</span>
        <span className="eyebrow">BƯỚC BẢO MẬT BẮT BUỘC</span>
        <h1>Chào {user.displayName},<br />hãy tạo mật khẩu riêng.</h1>
        <p>Đây là lần đăng nhập đầu tiên. Mật khẩu tạm chỉ dùng một lần và sẽ được thay thế sau bước này.</p>
        <label>Mật khẩu tạm<input name="currentPassword" type="password" autoComplete="current-password" required /></label>
        <label>
          Mật khẩu mới
          <input name="newPassword" type="password" autoComplete="new-password" required />
          <small>Ít nhất 8 ký tự, có chữ hoa, chữ thường và chữ số.</small>
        </label>
        <label>Xác nhận mật khẩu mới<input name="confirmPassword" type="password" autoComplete="new-password" required /></label>
        {error && <div className="form-error">{error}</div>}
        <button className="primary wide" disabled={busy}>
          {busy ? "Đang bảo vệ tài khoản..." : "Đổi mật khẩu và tiếp tục"}
        </button>
      </form>
    </main>
  );
}
