"use client";
import { useState, type ReactNode } from "react";
import AppDialog from "@/app/components/ui/AppDialog";
export default function ConfirmDialog({ title, children, label, danger = false, onClose, onConfirm }: { title: string; children: ReactNode; label: string; danger?: boolean; onClose: () => void; onConfirm: () => Promise<void> }) {
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  async function confirm() {
    setBusy(true); setError("");
    try { await onConfirm(); onClose(); }
    catch (e) { setError(e instanceof Error ? e.message : "Chưa hoàn tất. Hãy thử lại."); }
    finally { setBusy(false); }
  }
  return <AppDialog title={title} onClose={onClose} busy={busy}>
    <div className="admin-action-copy">{children}</div>
    {error && <p className="form-error" role="alert">{error}</p>}
    <footer className="dialog-actions"><button type="button" className="secondary" disabled={busy} onClick={onClose}>Hủy</button><button type="button" className={danger ? "danger-button" : "primary"} disabled={busy} onClick={() => void confirm()}>{busy ? "Đang xử lý…" : label}</button></footer>
  </AppDialog>;
}
