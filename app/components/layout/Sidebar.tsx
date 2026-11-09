"use client";

import type { User, View } from "@/app/types";
import StudyFlowBrand from "@/app/components/ui/StudyFlowBrand";
import Icon, { type IconName } from "@/app/components/ui/Icon";
import { useNavigation } from "./NavigationShell";

type NavItem = readonly [string, IconName, string];

const ADMIN_NAV: readonly NavItem[] = [
  ["home", "home", "Tổng quan"],
  ["courses", "book", "Khóa học"],
  ["learners", "users", "Học viên"],
  ["progress", "chart", "Báo cáo"],
  ["settings", "settings", "Cài đặt"],
] as const;

const LEARNER_NAV: readonly NavItem[] = [
  ["home", "home", "Tổng quan"],
  ["courses", "book", "Khóa học"],
  ["progress", "chart", "Tiến độ"],
] as const;

export default function Sidebar({
  user,
  view,
  badges,
  onNav,
  onLogout,
}: {
  user: User;
  view: View;
  badges?: Record<string, string | number>;
  onNav: (view: View) => void;
  onLogout: () => void;
}) {
  const isAdmin = user.role === "admin";
  const { expanded, isMobile, toggle, closeMobile } = useNavigation();
  const nav: readonly NavItem[] = isAdmin ? ADMIN_NAV : LEARNER_NAV;

  return (
    <aside id="studyflow-sidebar" className="sidebar" hidden={!expanded} role={isMobile && expanded ? "dialog" : undefined} aria-modal={isMobile && expanded ? true : undefined} aria-label="Thanh điều hướng">
      <div className="sidebar-heading">
        <button className="brand" type="button" aria-label="StudyFlow — Tổng quan" onClick={() => { onNav("home"); closeMobile(); }}><StudyFlowBrand /></button>
        <button className="icon-button sidebar-close" type="button" aria-label="Ẩn thanh điều hướng" onClick={toggle}><Icon name="close" size={18} /></button>
      </div>
      <p className="workspace-label">{isAdmin ? "KHÔNG GIAN QUẢN TRỊ" : "KHÔNG GIAN HỌC TẬP"}</p>
      <nav aria-label="Điều hướng chính">
        {nav.map(([id, icon, label]) => {
          const badge = badges?.[id];
          const badgeStr = badge !== undefined && badge !== "" && badge !== 0 ? String(badge) : null;
          const isWarning = badgeStr && (badgeStr.includes("duyệt") || badgeStr.includes("cần"));

          return (
            <button
              type="button"
              key={id}
              className={`nav-item ${view === id || (id === "courses" && view === "course") ? "active" : ""}`}
              aria-label={badgeStr ? `${label}: ${badgeStr}` : label}
              aria-current={view === id || (id === "courses" && view === "course") ? "page" : undefined}
              onClick={() => { onNav(id as View); closeMobile(); }}
            >
              <span className="nav-icon"><Icon name={icon} /></span>
              <span className="nav-label">{label}</span>
              {badgeStr && (
                <span className={`nav-badge ${isWarning ? "warning" : ""}`} title={badgeStr} aria-hidden="true">
                  {badgeStr.match(/^\d+/)?.[0] ?? badgeStr}
                </span>
              )}
            </button>
          );
        })}
      </nav>
      <div className="sidebar-grow" />
      <p className="sidebar-tagline">Học theo nhịp của bạn.</p>
      <button className="profile-button" type="button" onClick={onLogout}>
        <span className="avatar">{user.displayName.slice(0, 1).toUpperCase()}</span>
        <span>
          <strong>{user.displayName}</strong>
          <small>@{user.username} · Đăng xuất</small>
        </span>
      </button>
    </aside>
  );
}
