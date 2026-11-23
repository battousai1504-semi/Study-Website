"use client";
import { useState } from "react";
import type { Role, Theme } from "@/app/types";
import ThemeButton from "@/app/components/ui/ThemeButton";
import StudyFlowBrand from "@/app/components/ui/StudyFlowBrand";
import Icon from "@/app/components/ui/Icon";
import AppDialog from "@/app/components/ui/AppDialog";
import { useNavigation } from "./NavigationShell";
export type TopbarNotification = { id: string; title: string; message: string; time?: string; type: "quiz" | "warning" | "result" | "info"; unread?: boolean; onClick?: () => void };
export default function Topbar({ role, theme, onTheme, notifications = [], onReadNotifications, onSearch }: { role: Role; theme: Theme; onTheme: () => void; notifications?: TopbarNotification[]; onReadNotifications?: (ids: string[]) => Promise<boolean | string>; onSearch?: () => void }) {
  const { expanded, toggle } = useNavigation();
  const [open, setOpen] = useState(false), [saving, setSaving] = useState(false), [filter, setFilter] = useState("all"), [error, setError] = useState("");
  const unread = notifications.filter((n) => n.unread !== false);
  async function read(ids: string[], next?: () => void) {
    setSaving(true); setError("");
    try { if (ids.length && onReadNotifications) { const result = await onReadNotifications(ids); if (result !== true) { setError(typeof result === "string" ? result : "Chưa lưu được trạng thái đã đọc. Thử lại ngay tại đây."); return; } } next?.(); }
    catch { setError("Chưa lưu được trạng thái đã đọc. Hãy thử lại."); } finally { setSaving(false); }
  }
  return <header className="topbar"><div className="topbar-navigation"><button id="sidebar-toggle" className="icon-button" type="button" onClick={toggle} aria-controls="studyflow-sidebar" aria-expanded={expanded} aria-label={expanded ? "Ẩn thanh điều hướng" : "Hiện thanh điều hướng"}><Icon name="menu" /></button>{!expanded && <StudyFlowBrand />}<span className="topbar-context">{role === "admin" ? "Không gian quản trị" : "Không gian học tập"}</span></div>
    <div className="topbar-actions">{onSearch && <button className="icon-button" onClick={onSearch} aria-label="Tìm kiếm (Ctrl+K)" title="Tìm kiếm (Ctrl+K)">⌕</button>}<button className="icon-button notification-trigger" onClick={() => { setOpen(true); setError(""); }} aria-label={`Thông báo${unread.length ? `: ${unread.length} chưa đọc` : ""}`} aria-haspopup="dialog"><Icon name="bell" />{!!unread.length && <span className="notification-count">{unread.length > 9 ? "9+" : unread.length}</span>}</button><ThemeButton theme={theme} onClick={onTheme} /><span className="role-pill">{role === "admin" ? "ADMIN" : "LEARNER"}</span></div>
    {open && <AppDialog title="Thông báo" onClose={() => setOpen(false)} busy={saving} className="notification-dialog"><div className="admin-filters"><label>Hiển thị<select aria-label="Hiển thị" value={filter} disabled={saving} onChange={(e) => setFilter(e.target.value)}><option value="all">Tất cả ({notifications.length})</option><option value="unread">Chưa đọc ({unread.length})</option></select></label><button className="secondary" disabled={saving || !unread.length} onClick={() => void read(unread.map((n) => n.id))}>{saving ? "Đang lưu…" : "Đánh dấu tất cả đã đọc"}</button></div><p className="admin-hint">Cập nhật khi tải lại dữ liệu hoặc thực hiện thao tác; chưa có thông báo đẩy tức thời.</p>{error && <p className="form-error" role="alert">{error}</p>}<div className="notification-list">{(filter === "unread" ? unread : notifications).map((n) => <article key={n.id} className={n.unread !== false ? "is-unread" : ""}><strong>{n.title}</strong><small>{n.unread !== false ? "Chưa đọc" : "Đã đọc"}{n.time ? ` · ${n.time}` : ""}</small><p>{n.message}</p><div className="admin-card-actions"><button className="secondary" disabled={saving} onClick={() => void read(n.unread !== false ? [n.id] : [], () => { setOpen(false); n.onClick?.(); })}>Mở nội dung</button>{n.unread !== false && <button className="text-button" disabled={saving} onClick={() => void read([n.id])}>Đánh dấu đã đọc</button>}</div></article>)}{!(filter === "unread" ? unread : notifications).length && <p>Không có thông báo {filter === "unread" ? "chưa đọc" : "nào"}.</p>}</div></AppDialog>}
  </header>;
}
