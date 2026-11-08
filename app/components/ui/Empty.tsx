"use client";

export default function Empty({ title, copy }: { title: string; copy: string }) {
  return (
    <div className="empty-state">
      <span>✦</span>
      <strong>{title}</strong>
      <p>{copy}</p>
    </div>
  );
}
