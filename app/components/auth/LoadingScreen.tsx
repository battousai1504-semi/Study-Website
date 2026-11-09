"use client";

import type { Theme } from "@/app/types";
import ThemeButton from "@/app/components/ui/ThemeButton";
import StudyFlowBrand from "@/app/components/ui/StudyFlowBrand";

export default function LoadingScreen({ theme, onTheme }: { theme: Theme; onTheme: () => void }) {
  return <main className="loading-screen">
    <div className="loading-theme"><ThemeButton theme={theme} onClick={onTheme} /></div>
    <StudyFlowBrand />
    <p role="status">Đang mở không gian học tập…</p>
  </main>;
}
