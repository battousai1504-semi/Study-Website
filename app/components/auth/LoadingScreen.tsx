"use client";

import type { Theme } from "@/app/types";
import ThemeButton from "@/app/components/ui/ThemeButton";
import Skeleton from "@/app/components/ui/Skeleton";

export default function LoadingScreen({ theme, onTheme }: { theme: Theme; onTheme: () => void }) {
  return (
    <div className="app-shell" style={{ display: "flex" }}>
      <aside className="sidebar" style={{ position: "static", minWidth: 248 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 11, marginBottom: 40 }}>
          <Skeleton width="36px" height="36px" />
          <Skeleton width="100px" height="24px" />
        </div>
        <div style={{ display: "grid", gap: 10 }}>
          <Skeleton width="100%" height="40px" />
          <Skeleton width="100%" height="40px" />
          <Skeleton width="100%" height="40px" />
        </div>
      </aside>
      <main className="main" style={{ flex: 1, margin: 0 }}>
        <div className="topbar">
          <ThemeButton theme={theme} onClick={onTheme} />
        </div>
        <div className="page-wrap" style={{ display: "grid", gap: 20 }}>
          <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 20 }}>
            <div>
              <Skeleton width="200px" height="40px" className="mb-4" />
              <Skeleton width="400px" height="16px" />
            </div>
            <Skeleton width="120px" height="40px" />
          </div>
          <div className="stats-grid">
             <Skeleton height="106px" />
             <Skeleton height="106px" />
             <Skeleton height="106px" />
             <Skeleton height="106px" />
          </div>
        </div>
      </main>
    </div>
  );
}
