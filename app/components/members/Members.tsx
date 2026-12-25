"use client";
import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react";
import type { Member } from "@/app/types";
import AppDialog from "@/app/components/ui/AppDialog";
import ConfirmDialog from "@/app/components/ui/ConfirmDialog";
import CredentialsDialog from "@/app/components/admin/CredentialsDialog";
import MoreMenu from "@/app/components/ui/MoreMenu";
import Empty from "@/app/components/ui/Empty";
import PageHeading from "@/app/components/ui/PageHeading";
import { api } from "@/app/lib/api-client";
import { formatAgo } from "@/app/lib/format";

type Confirm = { title: string; copy: string; label: string; danger?: boolean; run: () => Promise<void> };
const send = <T,>(method: string, body: unknown) => api<T>("/api/admin/users", { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

export default function Members({ onNotice, onChanged }: { onNotice: (message: string) => void; onChanged: () => Promise<void> }) {
  const [members, setMembers] = useState<Member[] | null>(null), [error, setError] = useState(""), [busyId, setBusyId] = useState("");
  const [editing, setEditing] = useState<Member | "new" | null>(null), [confirm, setConfirm] = useState<Confirm | null>(null);
  const [credentials, setCredentials] = useState<{ username: string; temporaryPassword: string } | null>(null);

  const load = useCallback(() => api<{ members: Member[] }>("/api/admin/users").then((result) => { setMembers(result.members); setError(""); })
    .catch((caught) => setError(caught instanceof Error ? caught.message : "Không tải được danh sách bạn học.")), []);
  useEffect(() => { void load(); }, [load]);
  const changed = async (message: string) => { onNotice(message); await Promise.all([load(), onChanged().catch(() => undefined)]); };

  async function decide(member: Member, action: "approve" | "reject") {
    setBusyId(member.id); setError("");
    try { await send("PATCH", { userId: member.id, action }); await changed(action === "approve" ? `${member.displayName} đã có thể đăng nhập.` : `Đã từ chối ${member.displayName}.`); }
    catch (caught) { setError(caught instanceof Error ? caught.message : "Chưa lưu được."); }
    finally { setBusyId(""); }
  }
  const askReset = (member: Member) => setConfirm({ title: `Đặt lại mật khẩu cho ${member.displayName}?`, label: "Tạo mật khẩu tạm",
    copy: "Bạn sẽ nhận một mật khẩu tạm để gửi cho người này. Các máy đang đăng nhập sẽ bị đăng xuất.",
    run: async () => { setCredentials(await send<{ username: string; temporaryPassword: string }>("PATCH", { userId: member.id, action: "reset-password" })); await load(); } });
  const askLock = (member: Member) => setConfirm({ title: `${member.isActive ? "Khóa" : "Mở lại"} tài khoản ${member.displayName}?`, label: member.isActive ? "Khóa tài khoản" : "Mở lại",
    copy: member.isActive ? "Người này không vào được web nữa. Kết quả học vẫn được giữ, bạn mở lại lúc nào cũng được." : "Người này đăng nhập lại được với mật khẩu cũ.",
    run: async () => { await send("PATCH", { userId: member.id, action: "set-active", isActive: !member.isActive }); await changed(member.isActive ? "Đã khóa tài khoản." : "Đã mở lại tài khoản."); } });
  const askDelete = (member: Member) => setConfirm({ title: `Xóa tài khoản ${member.displayName}?`, label: "Xóa tài khoản", danger: true, copy: "Tài khoản này chưa có bài làm hay nội dung nào. Xóa rồi không khôi phục được.",
    run: async () => { await send("DELETE", { userId: member.id }); await changed("Đã xóa tài khoản."); } });

  const pending = members?.filter((member) => member.approval === "pending") ?? [], approved = members?.filter((member) => member.approval === "approved") ?? [], rejected = members?.filter((member) => member.approval === "rejected") ?? [];
  const identity = (member: Member, tags?: ReactNode) => <div className="member-name"><span className="avatar" aria-hidden="true">{member.displayName.slice(0, 1).toUpperCase()}</span><div><strong>{member.displayName}</strong><small>@{member.username}{member.email ? ` · ${member.email} (Google)` : ""}</small>{tags}</div></div>;

  return <>
    <PageHeading title="Bạn học" copy="Bạn chỉ thấy lần học gần nhất và số quiz đã làm của mỗi người." action={<button className="secondary" onClick={() => setEditing("new")}>＋ Tạo tài khoản hộ</button>} />
    {error && <p className="form-error" role="alert">{error} <button type="button" onClick={() => void load()}>Tải lại</button></p>}
    {!members && !error && <p role="status">Đang tải…</p>}
    {pending.length > 0 && <section className="home-block"><h2>Chờ duyệt ({pending.length})</h2><ul className="member-list">{pending.map((member) => <li key={member.id} className="member-row member-request">
      {identity(member, <small>Đăng ký {formatAgo(member.createdAt).toLowerCase()}</small>)}
      {member.requestNote && <p>“{member.requestNote}”</p>}
      <div className="card-buttons"><button className="primary" disabled={Boolean(busyId)} onClick={() => void decide(member, "approve")}>Duyệt</button><button className="secondary" disabled={Boolean(busyId)} onClick={() => void decide(member, "reject")}>Từ chối</button></div>
    </li>)}</ul></section>}
    {members && <section className="home-block"><h2>Đang dùng ({approved.length})</h2>
      {approved.length ? <ul className="member-list">{approved.map((member) => <li key={member.id} className="member-row">
        {identity(member, <span className="tags">{!member.isActive && <span className="tag warning">Đang khóa</span>}{member.mustChangePassword && <span className="tag">Chưa đổi mật khẩu tạm</span>}</span>)}
        <dl className="member-stats"><div><dt>Học gần nhất</dt><dd>{member.lastStudyAt ? formatAgo(member.lastStudyAt) : "Chưa học"}</dd></div><div><dt>Quiz đã làm</dt><dd>{member.attemptCount}</dd></div></dl>
        <MoreMenu label={`Quản lý tài khoản ${member.displayName}`}><button type="button" onClick={() => setEditing(member)}>Đổi tên</button><button type="button" onClick={() => askReset(member)}>Đặt lại mật khẩu</button><button type="button" onClick={() => askLock(member)}>{member.isActive ? "Khóa tài khoản" : "Mở lại tài khoản"}</button>{!member.attemptCount && !member.lastStudyAt && <button type="button" className="danger" onClick={() => askDelete(member)}>Xóa tài khoản</button>}</MoreMenu>
      </li>)}</ul> : <Empty title="Chưa có bạn học nào" copy="Gửi địa chỉ web cho bạn của bạn. Họ bấm Tạo tài khoản, rồi bạn duyệt ở đây." />}
    </section>}
    {rejected.length > 0 && <details className="archived-courses"><summary>Đã từ chối ({rejected.length})</summary><ul>{rejected.map((member) => <li key={member.id}><span>{member.displayName} · @{member.username}</span><span className="card-buttons"><button className="secondary" disabled={Boolean(busyId)} onClick={() => void decide(member, "approve")}>Duyệt lại</button><button className="text-button danger" onClick={() => askDelete(member)}>Xóa</button></span></li>)}</ul></details>}
    {confirm && <ConfirmDialog title={confirm.title} label={confirm.label} danger={confirm.danger} onClose={() => setConfirm(null)} onConfirm={confirm.run}>{confirm.copy}</ConfirmDialog>}
    {credentials && !confirm && <CredentialsDialog username={credentials.username} password={credentials.temporaryPassword} onClose={() => setCredentials(null)} />}
    {editing && <MemberDialog member={editing === "new" ? null : editing} onClose={() => setEditing(null)} onSaved={async (result) => { setEditing(null); if (result.temporaryPassword) setCredentials({ username: result.username!, temporaryPassword: result.temporaryPassword }); await changed("Đã lưu tài khoản."); }} />}
  </>;
}

function MemberDialog({ member, onClose, onSaved }: { member: Member | null; onClose: () => void; onSaved: (result: { username?: string; temporaryPassword?: string }) => Promise<void> }) {
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true); setError("");
    try { await onSaved(await send(member ? "PATCH" : "POST", { ...(member ? { userId: member.id } : {}), displayName: form.get("displayName"), username: form.get("username") })); }
    catch (caught) { setError(caught instanceof Error ? caught.message : "Chưa lưu được."); setBusy(false); }
  }
  return <AppDialog title={member ? "Đổi tên" : "Tạo tài khoản hộ"} onClose={onClose} busy={busy}><form className="dialog-form" onSubmit={submit}>
    <label>Tên hiển thị<input name="displayName" defaultValue={member?.displayName} minLength={2} maxLength={80} required disabled={busy} /></label>
    <label>Tên đăng nhập<input name="username" defaultValue={member?.username} minLength={4} maxLength={32} autoCapitalize="none" spellCheck={false} required disabled={busy} /><small>4–32 ký tự: chữ thường không dấu, số, dấu chấm, gạch ngang, gạch dưới.</small></label>
    {error && <p className="form-error" role="alert">{error}</p>}
    <footer className="dialog-actions"><button type="button" className="secondary" disabled={busy} onClick={onClose}>Hủy</button><button className="primary" disabled={busy}>{busy ? "Đang lưu…" : member ? "Lưu" : "Tạo tài khoản"}</button></footer>
  </form></AppDialog>;
}
