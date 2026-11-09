"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";

const NavigationContext = createContext({ expanded: true, isMobile: false, toggle: () => {}, closeMobile: () => {} });
export const useNavigation = () => useContext(NavigationContext);
const mobileQuery = "(max-width: 780px)";
function subscribe(onChange: () => void) {
  const query = window.matchMedia(mobileQuery); query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}
const getMobile = () => window.matchMedia(mobileQuery).matches;

export default function NavigationShell({ children }: { children: ReactNode }) {
  const isMobile = useSyncExternalStore(subscribe, getMobile, () => false);
  const [hidden, setHidden] = useState(() => {
    try { return localStorage.getItem("studyflow-sidebar") === "hidden"; } catch { return false; }
  });
  const [mobileOpen, setMobileOpen] = useState(false);
  const expanded = isMobile ? mobileOpen : !hidden;
  const shellRef = useRef<HTMLDivElement>(null);
  const closeMobile = useCallback(() => setMobileOpen(false), []);

  function toggle() {
    if (isMobile) setMobileOpen((open) => !open);
    else {
      if (!hidden) requestAnimationFrame(() => document.getElementById("sidebar-toggle")?.focus());
      setHidden((previous) => {
      const next = !previous;
      try { localStorage.setItem("studyflow-sidebar", next ? "hidden" : "visible"); } catch { /* Navigation works without storage. */ }
      return next;
      });
    }
  }

  useEffect(() => {
    const query = window.matchMedia(mobileQuery);
    const onChange = (event: MediaQueryListEvent) => { if (!event.matches) closeMobile(); };
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, [closeMobile]);

  useEffect(() => {
    if (!isMobile || !mobileOpen) return;
    const sidebar = shellRef.current?.querySelector<HTMLElement>("#studyflow-sidebar");
    const main = shellRef.current?.querySelector<HTMLElement>("main");
    const previousFocus = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    if (main) main.inert = true;
    const focusable = () => Array.from(sidebar?.querySelectorAll<HTMLElement>('button:not(:disabled), a[href], input:not(:disabled), [tabindex="0"]') ?? []).filter((element) => element.getClientRects().length);
    focusable()[0]?.focus();
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") { event.preventDefault(); closeMobile(); }
      if (event.key === "Tab") {
        const elements = focusable(), first = elements[0], last = elements.at(-1);
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
      }
    }
    document.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = previousOverflow;
      if (main) main.inert = false;
      document.removeEventListener("keydown", onKey);
      const toggleButton = document.getElementById("sidebar-toggle");
      if (toggleButton) toggleButton.focus();
      else if (previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus();
    };
  }, [isMobile, mobileOpen, closeMobile]);

  return <NavigationContext.Provider value={{ expanded, isMobile, toggle, closeMobile }}>
    <div ref={shellRef} className="app-shell" data-sidebar-hidden={!expanded}>
      {isMobile && expanded && <button type="button" className="sidebar-backdrop" aria-label="Đóng thanh điều hướng" tabIndex={-1} onClick={closeMobile} />}
      {children}
    </div>
  </NavigationContext.Provider>;
}
