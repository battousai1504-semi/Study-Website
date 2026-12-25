"use client";
import Icon from "@/app/components/ui/Icon";
import { useEffect, useState } from "react";
export type Toast = { id: string; message: string; type?: "success" | "warning" | "error" | "info" };
function ToastItem({ toast, onDismiss }: { toast: Toast; onDismiss: (id: string) => void }) {
  const [paused, setPaused] = useState(false);
  useEffect(() => { if (paused) return; const timer = window.setTimeout(() => onDismiss(toast.id), toast.type === "error" || toast.type === "warning" ? 8000 : 4200); return () => window.clearTimeout(timer); }, [toast.id, toast.type, onDismiss, paused]);
  return <div className={`toast-item toast-${toast.type ?? "info"}`} role={toast.type === "error" ? "alert" : "status"} onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)} onFocus={() => setPaused(true)} onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setPaused(false); }}><span>{toast.message}</span><button type="button" aria-label="Đóng thông báo" onClick={() => onDismiss(toast.id)}><Icon name="close" size={18} /></button></div>;
}
export default function ToastContainer({ toasts, onDismiss }: { toasts: Toast[]; onDismiss: (id: string) => void }) {
  return <div className="toast-stack">{toasts.slice(-2).map((toast) => <ToastItem key={toast.id} toast={toast} onDismiss={onDismiss} />)}</div>;
}
