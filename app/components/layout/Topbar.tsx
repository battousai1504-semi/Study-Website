"use client";

import { useState, useRef, useEffect } from "react";
import type { Role, Theme } from "@/app/types";
import ThemeButton from "@/app/components/ui/ThemeButton";
import StudyFlowBrand from "@/app/components/ui/StudyFlowBrand";
import Icon from "@/app/components/ui/Icon";
import { useNavigation } from "./NavigationShell";

export type TopbarNotification = {
  id: string;
  title: string;
  message: string;
  time?: string;
  type: "quiz" | "warning" | "result" | "info";
  unread?: boolean;
  onClick?: () => void;
};

export default function Topbar({
  role,
  theme,
  onTheme,
  notifications = [],
  onReadNotifications,
}: {
  role: Role;
  theme: Theme;
  onTheme: () => void;
  notifications?: TopbarNotification[];
  onReadNotifications?: (ids: string[]) => Promise<boolean>;
}) {
  const isAdmin = role === "admin";
  const { expanded, toggle } = useNavigation();
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);

  const unreadCount = notifications.filter(n => n.unread !== false).length;

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (panelRef.current && !panelRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    }
    if (open) {
      document.addEventListener("mousedown", handleClickOutside);
    }
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [open]);

  return (
    <header className="topbar">
      <div className="topbar-navigation">
        <button id="sidebar-toggle" className="icon-button" type="button" onClick={toggle} aria-controls="studyflow-sidebar" aria-expanded={expanded} aria-label={expanded ? "Ẩn thanh điều hướng" : "Hiện thanh điều hướng"} title={expanded ? "Ẩn thanh điều hướng" : "Hiện thanh điều hướng"}><Icon name="menu" /></button>
        {!expanded && <StudyFlowBrand />}
        <span className="topbar-context">{isAdmin ? "Không gian quản trị" : "Không gian học tập"}</span>
      </div>

      <div style={{ display: "flex", alignItems: "center", gap: "10px", marginLeft: "auto" }}>
        {/* Notification Bell */}
        <div style={{ position: "relative" }} ref={panelRef}>
          <button
            type="button"
            className="secondary"
            onClick={() => setOpen(!open)}
            aria-label="Thông báo"
            aria-expanded={open}
            aria-controls="notification-panel"
            style={{
              position: "relative",
              padding: "6px 12px",
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: "15px",
              borderRadius: "8px",
            }}
          >
            <Icon name="bell" />
            {unreadCount > 0 && (
              <span
                style={{
                  position: "absolute",
                  top: "-4px",
                  right: "-4px",
                  background: "#ef4444",
                  color: "#fff",
                  fontSize: "10px",
                  fontWeight: 700,
                  borderRadius: "999px",
                  padding: "1px 6px",
                  lineHeight: 1.2,
                  boxShadow: "0 0 0 2px var(--surface)",
                }}
              >
                {unreadCount > 9 ? "9+" : unreadCount}
              </span>
            )}
          </button>

          {/* Notification Dropdown Panel */}
          {open && (
            <div
              id="notification-panel"
              style={{
                position: "absolute",
                top: "calc(100% + 8px)",
                right: 0,
                width: "min(340px, calc(100vw - 32px))",
                maxHeight: "440px",
                background: "var(--surface)",
                border: "1px solid var(--line)",
                borderRadius: "12px",
                boxShadow: "0 16px 40px rgba(0,0,0,0.35)",
                zIndex: 1000,
                display: "flex",
                flexDirection: "column",
                overflow: "hidden",
                animation: "slideIn 0.15s ease-out",
              }}
            >
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  padding: "12px 16px",
                  borderBottom: "1px solid var(--line)",
                  background: "var(--surface-2)",
                }}
              >
                <div>
                  <strong style={{ fontSize: "14px" }}>Thông báo</strong>
                  <span style={{ fontSize: "12px", color: "var(--muted)", marginLeft: "6px" }}>
                    ({unreadCount} mới)
                  </span>
                </div>
                {notifications.length > 0 && onReadNotifications && (
                  <button
                    type="button"
                    disabled={saving || unreadCount === 0}
                    onClick={async () => {
                      setSaving(true);
                      try {
                        if (await onReadNotifications(notifications.filter((n) => n.unread !== false).map((n) => n.id))) setOpen(false);
                      } finally { setSaving(false); }
                    }}
                    style={{
                      background: "none",
                      border: "none",
                      color: "var(--purple-strong, #a78bfa)",
                      fontSize: "12px",
                      cursor: "pointer",
                      padding: 0,
                    }}
                  >
                    {saving ? "Đang lưu..." : "Đã đọc tất cả"}
                  </button>
                )}
              </div>

              <div style={{ overflowY: "auto", flex: 1, padding: "8px" }}>
                {notifications.length === 0 ? (
                  <div style={{ padding: "28px 16px", textAlign: "center", color: "var(--muted)", fontSize: "13px" }}>
                    <span>✦</span>
                    <p style={{ marginTop: "6px" }}>Không có thông báo mới.</p>
                  </div>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                    {notifications.map((n) => {
                      const icon =
                        n.type === "warning"
                          ? "⚠️"
                          : n.type === "quiz"
                          ? "📝"
                          : n.type === "result"
                          ? "🏆"
                          : "ℹ️";

                      return (
                        <button
                          type="button"
                          key={n.id}
                          disabled={saving}
                          onClick={async () => {
                            setSaving(true);
                            try {
                              if (n.unread !== false && onReadNotifications && !await onReadNotifications([n.id])) return;
                              n.onClick?.();
                              setOpen(false);
                            } finally { setSaving(false); }
                          }}
                          style={{
                            padding: "10px 12px",
                            width: "100%",
                            textAlign: "left",
                            font: "inherit",
                            borderRadius: "8px",
                            background: n.unread !== false ? "rgba(139, 92, 246, 0.08)" : "transparent",
                            border: "1px solid",
                            borderColor: n.unread !== false ? "rgba(139, 92, 246, 0.25)" : "transparent",
                            cursor: n.onClick ? "pointer" : "default",
                            transition: "background 0.15s ease",
                            display: "flex",
                            gap: "10px",
                            alignItems: "flex-start",
                          }}
                        >
                          <span style={{ fontSize: "16px", marginTop: "2px" }}>{icon}</span>
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
                              <strong style={{ fontSize: "13px", color: "var(--ink)" }}>{n.title}</strong>
                              {n.time && (
                                <small style={{ fontSize: "10px", color: "var(--muted)", whiteSpace: "nowrap" }}>
                                  {n.time}
                                </small>
                              )}
                            </div>
                            <p style={{ margin: "3px 0 0", fontSize: "12px", color: "var(--muted)", lineHeight: 1.4 }}>
                              {n.message}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        <ThemeButton theme={theme} onClick={onTheme} />
        <span className="role-pill">{isAdmin ? "ADMIN" : "LEARNER"}</span>
      </div>
    </header>
  );
}
