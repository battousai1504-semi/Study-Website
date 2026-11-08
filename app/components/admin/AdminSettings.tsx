"use client";

import { FormEvent, useState } from "react";
import type { User } from "@/app/types";
import { api } from "@/app/lib/api-client";
import PageHeading from "@/app/components/ui/PageHeading";

export default function AdminSettings({
  user,
  onNotice,
}: {
  user: User;
  onNotice: (message: string) => void;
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
      (event.target as HTMLFormElement).reset();
      onNotice("Đã đổi mật khẩu thành công.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Không thể đổi mật khẩu.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageHeading
        eyebrow="CÀI ĐẶT TÀI KHOẢN"
        title="Quản trị hệ thống"
        copy="Thay đổi mật khẩu đăng nhập Admin của bạn."
      />
      <div className="settings-layout">
        <section className="panel settings-panel">
          <div className="panel-head">
            <div>
              <span className="eyebrow">BẢO MẬT TÀI KHOẢN</span>
              <h2>Đổi mật khẩu Admin</h2>
            </div>
          </div>
          <div className="settings-info">
            <span className="avatar">{user.displayName.slice(0, 1).toUpperCase()}</span>
            <div>
              <strong>{user.displayName}</strong>
              <small>@{user.username} · Admin</small>
            </div>
          </div>
          <form className="settings-form" onSubmit={submit}>
            <label>
              Mật khẩu hiện tại
              <input name="currentPassword" type="password" autoComplete="current-password" placeholder="Nhập mật khẩu hiện tại" required />
            </label>
            <label>
              Mật khẩu mới
              <input name="newPassword" type="password" autoComplete="new-password" placeholder="Ít nhất 8 ký tự" required />
              <small>Ít nhất 8 ký tự, có chữ hoa, chữ thường và chữ số.</small>
            </label>
            <label>
              Xác nhận mật khẩu mới
              <input name="confirmPassword" type="password" autoComplete="new-password" placeholder="Nhập lại mật khẩu mới" required />
            </label>
            {error && <div className="form-error">{error}</div>}
            <div className="settings-actions">
              <button className="primary" disabled={busy}>
                {busy ? "Đang lưu..." : "Đổi mật khẩu"}
              </button>
            </div>
          </form>
        </section>
      </div>
    </>
  );
}
