"use client";
import { useEffect, useState } from "react";
import type { Course, Sharing } from "@/app/types";
import AppDialog from "@/app/components/ui/AppDialog";
import { api } from "@/app/lib/api-client";

type State = { sharing: Sharing; hiddenQuizCount: number; people: { id: string; displayName: string; selected: boolean }[] };
const MODES: { value: Sharing; title: string; copy: string }[] = [
  { value: "private", title: "Chỉ mình tôi", copy: "Không ai khác thấy khóa này." },
  { value: "selected", title: "Chọn bạn", copy: "Chỉ những bạn được đánh dấu bên dưới." },
  { value: "everyone", title: "Mọi bạn học", copy: "Mọi tài khoản đã được duyệt, kể cả bạn mới sau này." },
];

export default function ShareDialog({ course, onClose, onSaved }: { course: Course; onClose: () => void; onSaved: (message: string) => Promise<void> }) {
  const [state, setState] = useState<State | null>(null), [mode, setMode] = useState<Sharing>(course.sharing);
  const [chosen, setChosen] = useState<Set<string>>(new Set()), [showAll, setShowAll] = useState(true);
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [retry, setRetry] = useState(0);
  useEffect(() => {
    let current = true;
    api<State>(`/api/library/sharing?courseId=${course.id}`).then((loaded) => {
      if (!current) return;
      setState(loaded); setMode(loaded.sharing); setChosen(new Set(loaded.people.filter((person) => person.selected).map((person) => person.id))); setError("");
    }).catch((caught) => { if (current) setError(caught instanceof Error ? caught.message : "Không tải được danh sách bạn học."); });
    return () => { current = false; };
  }, [course.id, retry]);

  async function save() {
    setBusy(true); setError("");
    try {
      await api("/api/library/sharing", { method: "PUT", headers: { "content-type": "application/json" },
        body: JSON.stringify({ courseId: course.id, sharing: mode, userIds: mode === "selected" ? [...chosen] : [], showAllQuizzes: mode !== "private" && showAll && Boolean(state?.hiddenQuizCount) }) });
      await onSaved(mode === "private" ? "Khóa học chỉ còn mình bạn thấy." : mode === "everyone" ? "Mọi bạn học đã thấy khóa này." : `Đã chia sẻ khóa học cho ${chosen.size} bạn.`);
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Chưa lưu được."); setBusy(false); }
  }
  const toggle = (id: string) => setChosen((previous) => { const next = new Set(previous); if (!next.delete(id)) next.add(id); return next; });

  return <AppDialog title={`Chia sẻ “${course.title}”`} onClose={onClose} busy={busy}>
    {!state ? error
      ? <div className="dialog-form"><p className="form-error" role="alert">{error}</p><button className="secondary" onClick={() => setRetry((n) => n + 1)}>Thử lại</button></div>
      : <p role="status">Đang tải…</p>
      : <div className="dialog-form">
        <fieldset className="choice-cards" disabled={busy}><legend>Ai được xem và làm quiz trong khóa này?</legend>
          {MODES.map((item) => <label key={item.value} className={mode === item.value ? "selected" : ""}><input type="radio" name="sharing" value={item.value} checked={mode === item.value} onChange={() => setMode(item.value)} /><span><strong>{item.title}</strong><small>{item.copy}</small></span></label>)}
        </fieldset>
        {mode === "selected" && <fieldset className="people-list" disabled={busy}><legend>Bạn học ({chosen.size} đã chọn)</legend>
          {state.people.map((person) => <label key={person.id}><input type="checkbox" checked={chosen.has(person.id)} onChange={() => toggle(person.id)} /><span className="avatar" aria-hidden="true">{person.displayName.slice(0, 1).toUpperCase()}</span>{person.displayName}</label>)}
          {!state.people.length && <p>Chưa có bạn học nào được duyệt.</p>}
        </fieldset>}
        {mode !== "private" && state.hiddenQuizCount > 0 && <label className="check-line"><input type="checkbox" checked={showAll} disabled={busy} onChange={(event) => setShowAll(event.target.checked)} /><span>Cho bạn học thấy cả {state.hiddenQuizCount} quiz đang ẩn<small>Quiz chưa có câu nào dùng được sẽ vẫn ẩn.</small></span></label>}
        {mode === "private" && course.sharing !== "private" && <p className="dialog-hint">Bạn học sẽ không mở được khóa nữa. Kết quả họ đã làm vẫn được giữ.</p>}
        {error && <p className="form-error" role="alert">{error}</p>}
        <footer className="dialog-actions"><button type="button" className="secondary" disabled={busy} onClick={onClose}>Hủy</button><button type="button" className="primary" disabled={busy || mode === "selected" && !chosen.size} onClick={() => void save()}>{busy ? "Đang lưu…" : "Lưu"}</button></footer>
      </div>}
  </AppDialog>;
}
