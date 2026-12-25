"use client";

import type { ReactNode } from "react";

export default function Empty({ title, copy, action }: { title: string; copy: string; action?: ReactNode }) {
  return (
    <div className="empty-state">
      <span aria-hidden="true">✦</span>
      <strong>{title}</strong>
      <p>{copy}</p>
      {action && <div className="empty-actions">{action}</div>}
    </div>
  );
}
