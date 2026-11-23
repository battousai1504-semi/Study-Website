"use client";

import { FormEvent, useEffect, useState } from "react";
import type { Theme, User } from "@/app/types";
import { api, ApiError } from "@/app/lib/api-client";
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
  const [retrySeconds, setRetrySeconds] = useState(0);
  useEffect(() => { if (!retrySeconds) return; const timer = window.setInterval(() => setRetrySeconds((s) => Math.max(0, s - 1)), 1000); return () => window.clearInterval(timer); }, [retrySeconds]);
  const [visible, setVisible] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    if (busy || retrySeconds) return;
    setBusy(true);
    setError("");
    try {
      const payload = await api<{ user: User }>("/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ username: form.get("username"), password: form.get("password") }),
      });
      await onLogin(payload.user);
    } catch (caught) {
      if (caught instanceof ApiError && caught.status === 429) setRetrySeconds(caught.retryAfter ?? 60);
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
          <p>Dùng tài khoản được cấp. StudyFlow tự mở đúng không gian của bạn.</p>
          <label>Tên đăng nhập<input name="username" autoComplete="username" autoCapitalize="none" spellCheck={false} maxLength={80} placeholder="Nhập tên đăng nhập" required /></label>
          <label>Mật khẩu<input name="password" type={visible ? "text" : "password"} autoComplete="current-password" maxLength={1024} placeholder="Nhập mật khẩu" required /></label>
          <button type="button" className="text-button" aria-pressed={visible} onClick={() => setVisible((v) => !v)}>{visible ? "Ẩn mật khẩu" : "Hiện mật khẩu"}</button>
          {(error || initialError) && <div className="form-error" role="alert">{error || initialError}</div>}
          <button className="primary wide" disabled={busy || retrySeconds > 0}>
            {busy ? "Đang xác thực..." : retrySeconds ? `Thử lại sau ${retrySeconds}s` : "Đăng nhập"} <span>→</span>
          </button>
          <div className="login-help"><strong>Quên mật khẩu hoặc chưa có tài khoản?</strong><span>Liên hệ người quản lý khóa học để cấp tài khoản hoặc đặt lại mật khẩu. Không gửi mật khẩu hiện tại cho người khác.</span></div>
        </form>
      </section>
    </main>
  );
}
