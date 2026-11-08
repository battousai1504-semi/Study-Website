"use client";

import { useEffect } from "react";

export type Toast = {
  id: string;
  message: string;
  type?: "success" | "warning" | "error" | "info";
};

export default function ToastContainer({
  toasts,
  onDismiss,
}: {
  toasts: Toast[];
  onDismiss: (id: string) => void;
}) {
  useEffect(() => {
    if (toasts.length === 0) return;
    const latest = toasts[toasts.length - 1];
    const timer = setTimeout(() => {
      onDismiss(latest.id);
    }, 4200);
    return () => clearTimeout(timer);
  }, [toasts, onDismiss]);

  if (toasts.length === 0) return null;

  return (
    <div
      style={{
        position: "fixed",
        bottom: "24px",
        right: "24px",
        zIndex: 9999,
        display: "flex",
        flexDirection: "column",
        gap: "8px",
        maxWidth: "400px",
        width: "90%",
        pointerEvents: "none",
      }}
    >
      {toasts.map((toast) => {
        const bg =
          toast.type === "error"
            ? "#dc2626"
            : toast.type === "warning"
            ? "#d97706"
            : toast.type === "success"
            ? "#16a34a"
            : "var(--surface-3, #2e2450)";

        const icon =
          toast.type === "error"
            ? "✕"
            : toast.type === "warning"
            ? "⚠"
            : toast.type === "success"
            ? "✓"
            : "ℹ";

        return (
          <div
            key={toast.id}
            role="status"
            style={{
              pointerEvents: "auto",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: "12px",
              padding: "12px 16px",
              background: bg,
              color: "#ffffff",
              borderRadius: "10px",
              boxShadow: "0 10px 30px rgba(0,0,0,0.35)",
              fontSize: "13px",
              fontWeight: 600,
              animation: "slideIn 0.25s ease-out",
              border: "1px solid rgba(255,255,255,0.15)",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
              <span
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  width: "20px",
                  height: "20px",
                  borderRadius: "50%",
                  background: "rgba(255,255,255,0.25)",
                  fontSize: "11px",
                  fontWeight: "bold",
                }}
              >
                {icon}
              </span>
              <span>{toast.message}</span>
            </div>
            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              style={{
                background: "transparent",
                border: "none",
                color: "#ffffff",
                cursor: "pointer",
                padding: "2px 6px",
                fontSize: "16px",
                opacity: 0.8,
                borderRadius: "4px",
              }}
              title="Đóng"
            >
              ×
            </button>
          </div>
        );
      })}
    </div>
  );
}
