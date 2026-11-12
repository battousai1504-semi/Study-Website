"use client";

import { FormEvent, useState } from "react";
import type { Role, Theme, User } from "@/app/types";
import { api } from "@/app/lib/api-client";
import StudyFlowBrand from "@/app/components/ui/StudyFlowBrand";
import ThemeButton from "@/app/components/ui/ThemeButton";

export default function LoginScreen({
  theme,
  onTheme,
  onLogin,
  initialError = "",
}: {
  theme: Theme;
  onTheme: () => void;
  onLogin: (user: User) => Promise<void>;
  initialError?: string;
}) {
  const [role, setRole] = useState<Role>("admin");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      const payload = await api<{ user: User }>("/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ role, username: form.get("username"), password: form.get("password") }),
      });
      await onLogin(payload.user);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Không thể đăng nhập.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="login-shell">
      <section className="login-story">
        <div className="login-brand">
          <StudyFlowBrand />
        </div>
        <div className="story-copy">
          <span className="eyebrow">HỌC THEO NHỊP CỦA BẠN</span>
          <h1>
            Một nơi để học.<br />
            <em>Mỗi ngày tiến một bước.</em>
          </h1>
          <p>Vào khóa học, mở đúng tài liệu và kiểm tra kiến thức bằng quiz. Gọn gàng để bạn dành năng lượng cho việc học.</p>
          <div className="story-points">
            <span>01 <b>Tài liệu theo khóa học</b></span>
            <span>02 <b>Quiz đúng trọng tâm</b></span>
            <span>03 <b>Tài khoản được bảo vệ</b></span>
          </div>
        </div>
      </section>
      <section className="login-panel">
        <div className="login-top">
          <ThemeButton theme={theme} onClick={onTheme} />
        </div>
        <form className="login-card" onSubmit={submit}>
          <span className="eyebrow">CHÀO MỪNG TRỞ LẠI</span>
          <h2>Đăng nhập StudyFlow</h2>
          <p>Chọn đúng cổng đăng nhập dành cho tài khoản của bạn.</p>
          <div className="role-tabs">
            <button type="button" className={role === "admin" ? "active" : ""} onClick={() => { setRole("admin"); setError(""); }}>
              <span>◆</span><strong>Admin</strong><small>Quản trị hệ thống</small>
            </button>
            <button type="button" className={role === "learner" ? "active" : ""} onClick={() => { setRole("learner"); setError(""); }}>
              <span>●</span><strong>Learner</strong><small>Học và làm quiz</small>
            </button>
          </div>
          <label>Tên đăng nhập<input name="username" key={role} autoComplete="username" placeholder="Nhập tên đăng nhập" required /></label>
          <label>Mật khẩu<input name="password" type="password" autoComplete="current-password" placeholder="Nhập mật khẩu" required /></label>
          {(error || initialError) && <div className="form-error" role="alert">{error || initialError}</div>}
          <button className="primary wide" disabled={busy}>
            {busy ? "Đang xác thực..." : `Đăng nhập với vai trò ${role === "admin" ? "Admin" : "Learner"}`} <span>→</span>
          </button>
          {role === "learner" && (
            <div className="login-help">
              <strong>Learner không thể tự đăng ký</strong>
              <span>Vui lòng dùng tài khoản và mật khẩu tạm do Admin cung cấp.</span>
            </div>
          )}
        </form>
      </section>
    </main>
  );
}
