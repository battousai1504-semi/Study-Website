"use client";
import { useState } from "react";
import AppDialog from "@/app/components/ui/AppDialog";
export default function CredentialsDialog({ username, password, onClose }: { username: string; password: string; onClose: () => void }) {
  const [message, setMessage] = useState("");
  return <AppDialog title="Thông tin bàn giao học viên" onClose={onClose}>
    <p>Mật khẩu ngẫu nhiên này chỉ hiển thị trong lần bàn giao này. Gửi riêng cho học viên; học viên phải đổi ở lần đăng nhập kế tiếp.</p>
    <dl className="credentials"><dt>Tên đăng nhập</dt><dd>{username}</dd><dt>Mật khẩu tạm</dt><dd><code>{password}</code></dd></dl>
    <p role="status">{message}</p>
    <footer className="dialog-actions"><button className="secondary" onClick={async () => { try { await navigator.clipboard.writeText(`StudyFlow\nTên đăng nhập: ${username}\nMật khẩu tạm: ${password}`); setMessage("Đã sao chép. Hãy gửi qua kênh riêng."); } catch { setMessage("Chưa sao chép được. Bạn có thể chọn nội dung ở trên để sao chép thủ công."); } }}>Sao chép thông tin</button><button className="primary" onClick={onClose}>Đã lưu thông tin</button></footer>
  </AppDialog>;
}
