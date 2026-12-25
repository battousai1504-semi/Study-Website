"use client";
import Icon from "@/app/components/ui/Icon";
import { useEffect, useId, useRef, type ReactNode } from "react";
export default function AppDialog({ title, children, onClose, busy = false, className = "" }: { title: string; children: ReactNode; onClose?: () => void; busy?: boolean; className?: string }) {
  const ref = useRef<HTMLDialogElement>(null), id = useId();
  useEffect(() => {
    const el = ref.current, previous = document.activeElement, overflow = document.body.style.overflow;
    el?.showModal(); el?.querySelector<HTMLElement>("input:not([readonly]):not([type=hidden]), textarea, select")?.focus(); document.body.style.overflow = "hidden";
    return () => { el?.close(); document.body.style.overflow = overflow; if (previous instanceof HTMLElement && previous.isConnected) previous.focus(); };
  }, []);
  return <dialog ref={ref} className={`app-dialog ${className}`} aria-labelledby={id} aria-busy={busy} onKeyDown={(event) => {
    const element = event.currentTarget;
    if (event.key !== "Tab" || event.ctrlKey || event.metaKey || event.altKey || (event.target as HTMLElement).closest("dialog[open]") !== element) return;
    const fields = [...element.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled):not([type=hidden]), select:not(:disabled), textarea:not(:disabled), a[href], [tabindex="0"]')].filter((field) => field.getClientRects().length && field.closest("dialog[open]") === element);
    const first = fields[0], last = fields.at(-1);
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
  }} onCancel={(e) => { e.preventDefault(); if (!busy) onClose?.(); }}>
    <header className="app-dialog-head"><h2 id={id}>{title}</h2>{onClose && <button autoFocus type="button" className="icon-button" aria-label="Đóng hộp thoại" disabled={busy} onClick={onClose}><Icon name="close" size={18} /></button>}</header>
    {children}
  </dialog>;
}
