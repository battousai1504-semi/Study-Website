"use client";

import type { User, View } from "@/app/types";
import StudyFlowBrand from "@/app/components/ui/StudyFlowBrand";
import Icon, { type IconName } from "@/app/components/ui/Icon";
import { useNavigation } from "./NavigationShell";

type NavItem = readonly [View, IconName, string];

const NAV: readonly NavItem[] = [["home", "home", "Trang chủ"], ["courses", "book", "Khóa học"], ["progress", "chart", "Tiến độ"]];
const OWNER_NAV: readonly NavItem[] = [["members", "users", "Bạn học"]];
const SETTINGS: readonly NavItem[] = [["settings", "settings", "Cài đặt"]];

export default function Sidebar({ user, view, pendingMembers, onNav, onLogout }: {
  user: User; view: View; pendingMembers: number; onNav: (view: View) => void; onLogout: () => void;
}) {
  const { expanded, isMobile, toggle, closeMobile } = useNavigation();
  const nav = [...NAV, ...(user.role === "admin" ? OWNER_NAV : []), ...SETTINGS];
  const active = view === "course" || view === "reports" ? "courses" : view;

  return (
    <aside id="studyflow-sidebar" className="sidebar" hidden={!expanded} role={isMobile && expanded ? "dialog" : undefined} aria-modal={isMobile && expanded ? true : undefined} aria-label="Thanh điều hướng">
      <div className="sidebar-heading">
        <button className="brand" type="button" aria-label="StudyFlow, về trang chủ" onClick={() => { onNav("home"); closeMobile(); }}><StudyFlowBrand size={34} /></button>
        <button className="icon-button sidebar-close" type="button" aria-label="Ẩn thanh điều hướng" onClick={toggle}><Icon name="close" size={18} /></button>
      </div>
      <nav aria-label="Điều hướng chính">
        {nav.map(([id, icon, label]) => {
          const waiting = id === "members" ? pendingMembers : 0;
          return (
            <button type="button" key={id} className={`nav-item ${active === id ? "active" : ""}`} aria-current={active === id ? "page" : undefined}
              aria-label={waiting ? `${label}: ${waiting} người chờ duyệt` : label} onClick={() => { onNav(id); closeMobile(); }}>
              <span className="nav-icon"><Icon name={icon} /></span>
              <span className="nav-label">{label}</span>
              {waiting > 0 && <span className="nav-badge warning" aria-hidden="true">{waiting}</span>}
            </button>
          );
        })}
      </nav>
      <div className="sidebar-grow" />
      <div className="sidebar-user">
        <span className="avatar" aria-hidden="true">{user.displayName.slice(0, 1).toUpperCase()}</span>
        <strong>{user.displayName}</strong>
        <button className="text-button" type="button" onClick={onLogout}>Đăng xuất</button>
      </div>
    </aside>
  );
}
