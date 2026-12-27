"use client";

import { FormEvent, useEffect, useState } from "react";
import type { Theme, User } from "@/app/types";
import { api, ApiError } from "@/app/lib/api-client";
import StudyFlowBrand from "@/app/components/ui/StudyFlowBrand";
import ThemeButton from "@/app/components/ui/ThemeButton";

type Notice = { tone: "info" | "error"; text: string };
/** Results the Google sign-in sends back in ?auth=. */
export const AUTH_NOTICES: Record<string, Notice> = {
  pending: { tone: "info", text: "Đã gửi yêu cầu. Chủ web duyệt xong là bạn đăng nhập được bằng Google." },
  rejected: { tone: "error", text: "Yêu cầu tạo tài khoản này không được duyệt." },
  locked: { tone: "error", text: "Tài khoản của bạn đang bị khóa. Hãy liên hệ chủ web." },
  busy: { tone: "error", text: "Hiện có quá nhiều yêu cầu tạo tài khoản. Hãy thử lại sau." },
  google_off: { tone: "error", text: "Đăng nhập Google chưa được bật. Hãy dùng tên đăng nhập và mật khẩu." },
  google_cancelled: { tone: "info", text: "Bạn đã hủy đăng nhập bằng Google." },
  google_failed: { tone: "error", text: "Chưa đăng nhập được bằng Google. Hãy thử lại." },
};

function readAuthNotice(): Notice | null {
  if (typeof window === "undefined") return null;
  return AUTH_NOTICES[new URLSearchParams(window.location.search).get("auth") ?? ""] ?? null;
}

export default function LoginScreen({ theme, onTheme, onLogin, initialError = "" }: {
  theme: Theme; onTheme: () => void; onLogin: (user: User) => Promise<void>; initialError?: string;
}) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [retrySeconds, setRetrySeconds] = useState(0);
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [google, setGoogle] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(() => readAuthNotice() ?? (initialError ? { tone: "error", text: initialError } : null));
  const [field, setField] = useState("");

  useEffect(() => { if (!retrySeconds) return; const timer = window.setInterval(() => setRetrySeconds((s) => Math.max(0, s - 1)), 1000); return () => window.clearInterval(timer); }, [retrySeconds]);
  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.has("auth")) { url.searchParams.delete("auth"); window.history.replaceState({}, "", url); }
    let current = true;
    api<{ google: boolean }>("/api/auth/register").then((result) => { if (current) setGoogle(result.google); }).catch(() => undefined);
    return () => { current = false; };
  }, []);

  function change(next: typeof mode) { setMode(next); setNotice(null); setField(""); setVisible(false); }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || retrySeconds) return;
    const form = new FormData(event.currentTarget);
    setBusy(true); setNotice(null); setField("");
    try {
      if (mode === "register") {
        const response = await fetch("/api/auth/register", { method: "POST", headers: { "content-type": "application/json" },
          body: JSON.stringify({ displayName: form.get("displayName"), username: form.get("username"), password: form.get("password"), note: form.get("note") }) });
        const payload = await response.json().catch(() => ({})) as { error?: string; field?: string };
        if (!response.ok) { setField(payload.field ?? ""); throw new Error(payload.error ?? "Chưa gửi được yêu cầu."); }
        setMode("login"); setVisible(false);
        setNotice({ tone: "info", text: "Đã gửi yêu cầu. Chủ web duyệt xong là bạn đăng nhập được với tên và mật khẩu vừa tạo." });
        return;
      }
      const payload = await api<{ user: User }>("/api/auth/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ username: form.get("username"), password: form.get("password") }) });
      await onLogin(payload.user);
    } catch (caught) {
      if (caught instanceof ApiError && caught.status === 429) setRetrySeconds(caught.retryAfter ?? 60);
      setNotice({ tone: caught instanceof ApiError && caught.code === "ACCOUNT_PENDING" ? "info" : "error", text: caught instanceof Error ? caught.message : "Chưa kết nối được. Hãy thử lại." });
    } finally { setBusy(false); }
  }

  const registering = mode === "register";
  return (
    <main className="login-shell">
      <section className="login-story">
        <div className="login-brand"><StudyFlowBrand /></div>
        <div className="story-copy">
          <p className="story-title">Tải tài liệu lên,<br /><em>tạo quiz và ôn tập.</em></p>
          <p>Góc học tập của một nhóm bạn: mỗi người có khóa học riêng và chia sẻ cho nhau khi muốn.</p>
        </div>
      </section>
      <section className="login-panel">
        <div className="login-top"><ThemeButton theme={theme} onClick={onTheme} /></div>
        <form key={mode} className="login-card" onSubmit={submit}>
          <h1>{registering ? "Tạo tài khoản" : "Đăng nhập"}</h1>
          {registering && <p>Chủ web sẽ duyệt tài khoản trước khi bạn dùng được.</p>}
          {notice && <div className={notice.tone === "error" ? "form-error" : "form-notice"} role={notice.tone === "error" ? "alert" : "status"}>{notice.text}</div>}
          {google && <><a className="secondary wide google-button" href="/api/auth/google/start"><svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.2C12.4 13.7 17.7 9.5 24 9.5z" /><path fill="#4285F4" d="M47 24.6c0-1.6-.2-3.1-.4-4.6H24v9h12.9c-.6 3-2.3 5.5-4.8 7.2l7.7 6C44.4 38 47 31.9 47 24.6z" /><path fill="#FBBC05" d="M10.5 28.6a14.5 14.5 0 0 1 0-9.2l-7.9-6.2a24 24 0 0 0 0 21.6z" /><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.7-6c-2.2 1.4-4.9 2.3-8.2 2.3-6.3 0-11.6-4.2-13.5-9.9l-7.9 6.2C6.5 42.6 14.6 48 24 48z" /></svg>{registering ? "Đăng ký bằng Google" : "Tiếp tục với Google"}</a><p className="login-or"><span>hoặc</span></p></>}
          {registering && <label>Tên của bạn<input name="displayName" autoComplete="name" minLength={2} maxLength={80} aria-invalid={field === "displayName"} placeholder="Để chủ web nhận ra bạn" required disabled={busy} /></label>}
          <label>Tên đăng nhập<input name="username" autoComplete="username" autoCapitalize="none" spellCheck={false} maxLength={registering ? 32 : 80} aria-invalid={field === "username"} required disabled={busy} />{registering && <small>4–32 ký tự: chữ thường không dấu, số, dấu chấm hoặc gạch.</small>}</label>
          <label>Mật khẩu<input name="password" type={visible ? "text" : "password"} autoComplete={registering ? "new-password" : "current-password"} maxLength={1024} aria-invalid={field === "password"} required disabled={busy} />{registering && <small>Ít nhất 8 ký tự, có chữ hoa, chữ thường và chữ số.</small>}</label>
          <button type="button" className="text-button" aria-pressed={visible} onClick={() => setVisible((v) => !v)}>{visible ? "Ẩn mật khẩu" : "Hiện mật khẩu"}</button>
          {registering && <label>Lời nhắn cho chủ web <small>(không bắt buộc)</small><input name="note" maxLength={300} disabled={busy} /></label>}
          <button className="primary wide" disabled={busy || retrySeconds > 0}>{busy ? "Đang gửi…" : retrySeconds ? `Thử lại sau ${retrySeconds}s` : registering ? "Gửi yêu cầu" : "Đăng nhập"}</button>
          <p className="login-switch">{registering ? "Đã có tài khoản?" : "Chưa có tài khoản?"} <button type="button" className="text-button" onClick={() => change(registering ? "login" : "register")}>{registering ? "Đăng nhập" : "Tạo tài khoản"}</button></p>
          {!registering && <p className="login-switch muted">Quên mật khẩu? Nhắn chủ web đặt lại giúp bạn.</p>}
        </form>
      </section>
    </main>
  );
}
