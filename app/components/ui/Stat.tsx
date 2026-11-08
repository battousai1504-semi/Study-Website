"use client";

export default function Stat({ value, label, icon }: { value: number; label: string; icon: string }) {
  return (
    <article className="stat-card">
      <span>{icon}</span>
      <div>
        <strong>{String(value).padStart(2, "0")}</strong>
        <small>{label}</small>
      </div>
    </article>
  );
}
