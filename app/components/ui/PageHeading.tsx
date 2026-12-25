"use client";

import type { ReactNode } from "react";

export default function PageHeading({ title, copy, action }: { title: string; copy?: string; action?: ReactNode }) {
  return (
    <div className="page-heading">
      <div>
        <h1>{title}</h1>
        {copy && <p>{copy}</p>}
      </div>
      {action}
    </div>
  );
}
