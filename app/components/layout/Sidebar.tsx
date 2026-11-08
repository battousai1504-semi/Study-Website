"use client";

import type { User, View } from "@/app/types";

type NavItem = readonly [string, string, string];

const ADMIN_NAV: readonly NavItem[] = [
  ["home", "⌂", "Tổng quan"],
  ["courses", "▤", "Khóa học"],
  ["learners", "♙", "Học viên"],
  ["progress", "↗", "Báo cáo"],
  ["settings", "⚙", "Cài đặt"],
] as const;

const LEARNER_NAV: readonly NavItem[] = [
  ["home", "⌂", "Tổng quan"],
  ["courses", "▤", "Khóa học"],
  ["progress", "↗", "Tiến độ"],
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
  const nav: readonly NavItem[] = isAdmin ? ADMIN_NAV : LEARNER_NAV;

  return (
    <aside className="sidebar">
      <button className="brand" type="button" onClick={() => onNav("home")}>
        <span className="brand-mark">S</span>
        <span>study<b>flow</b></span>
      </button>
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
              onClick={() => onNav(id as View)}
            >
              <span>{icon}</span>
              <span style={{ flex: 1, textAlign: "left" }}>{label}</span>
              {badgeStr && (
                <span className={`nav-badge ${isWarning ? "warning" : ""}`}>
                  {badgeStr}
                </span>
              )}
            </button>
          );
        })}
      </nav>
      <div className="sidebar-grow" />
      <div className="sidebar-note">
        <span>✦</span>
        <p><strong>Tập trung vào điều cần học.</strong><br />Tài liệu và quiz, không có phần thừa.</p>
      </div>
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
