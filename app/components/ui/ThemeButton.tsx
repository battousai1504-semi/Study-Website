"use client";

import type { Theme } from "@/app/types";
import Icon from "./Icon";

export default function ThemeButton({ theme, onClick }: { theme: Theme; onClick: () => void }) {
  return (
    <button
      className="theme-button"
      type="button"
      onClick={onClick}
      aria-label={theme === "dark" ? "Chuyển sang giao diện sáng" : "Chuyển sang giao diện tối"}
    >
      <Icon name={theme === "dark" ? "sun" : "moon"} size={18} />
      <span>{theme === "dark" ? "Sáng" : "Tối"}</span>
    </button>
  );
}
