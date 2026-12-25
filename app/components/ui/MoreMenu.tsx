"use client";
import { useEffect, useRef, type ReactNode } from "react";
import Icon from "./Icon";

/** Actions used now and then, behind one "⋯" button so the main information stays easy to read. */
export default function MoreMenu({ label, children }: { label: string; children: ReactNode }) {
  const menu = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const close = (event: Event) => { if (menu.current?.open && !menu.current.contains(event.target as Node)) menu.current.open = false; };
    document.addEventListener("pointerdown", close); document.addEventListener("focusin", close);
    return () => { document.removeEventListener("pointerdown", close); document.removeEventListener("focusin", close); };
  }, []);
  return <details ref={menu} className="more-menu"
    onKeyDown={(event) => { if (event.key === "Escape" && menu.current?.open) { event.stopPropagation(); menu.current.open = false; menu.current.querySelector("summary")?.focus(); } }}>
    <summary className="icon-button" role="button" aria-label={label} title={label}><Icon name="more" /></summary>
    <div onClick={() => { if (menu.current) menu.current.open = false; }}>{children}</div>
  </details>;
}
