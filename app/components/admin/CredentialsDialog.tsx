"use client";
import { useState } from "react";
import AppDialog from "@/app/components/ui/AppDialog";
export default function CredentialsDialog({ username, password, onClose }: { username: string; password: string; onClose: () => void }) {
  const [message, setMessage] = useState("");
  async function copy() {
    try { await navigator.clipboard.writeText(`StudyFlow\nTên đăng nhập: ${username}\nMật khẩu tạm: ${password}`); setMessage("Đã sao chép."); }
    catch { setMessage("Chưa sao chép được. Hãy chọn và sao chép nội dung ở trên."); }
  }
  return <AppDialog title="Gửi thông tin này cho bạn của bạn" onClose={onClose}>
    <p>Mật khẩu tạm chỉ hiện một lần. Người nhận sẽ phải đổi mật khẩu khi đăng nhập.</p>
    <dl className="credentials"><dt>Tên đăng nhập</dt><dd>{username}</dd><dt>Mật khẩu tạm</dt><dd><code>{password}</code></dd></dl>
    <p role="status">{message}</p>
    <footer className="dialog-actions"><button className="primary" onClick={() => void copy()}>Sao chép</button><button className="secondary" onClick={onClose}>Đóng</button></footer>
  </AppDialog>;
}
