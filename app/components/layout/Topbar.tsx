"use client";
import type { Theme } from "@/app/types";
import Icon from "@/app/components/ui/Icon";
import StudyFlowBrand from "@/app/components/ui/StudyFlowBrand";
import ThemeButton from "@/app/components/ui/ThemeButton";
import { useNavigation } from "./NavigationShell";

export default function Topbar({ theme, onTheme, onSearch }: { theme: Theme; onTheme: () => void; onSearch: () => void }) {
  const { expanded, toggle } = useNavigation();
  return <header className="topbar">
    <div className="topbar-navigation"><button id="sidebar-toggle" className="icon-button" type="button" onClick={toggle} aria-controls="studyflow-sidebar" aria-expanded={expanded} aria-label={expanded ? "Ẩn thanh điều hướng" : "Hiện thanh điều hướng"}><Icon name="menu" /></button>{!expanded && <StudyFlowBrand size={32} />}</div>
    <div className="topbar-actions"><button className="search-button" onClick={onSearch} aria-label="Tìm kiếm" title="Tìm kiếm (Ctrl+K)"><Icon name="search" size={18} /><span>Tìm kiếm</span></button><ThemeButton theme={theme} onClick={onTheme} /></div>
  </header>;
}
