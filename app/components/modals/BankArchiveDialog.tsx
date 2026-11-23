"use client";

import { useEffect, useRef } from "react";

type Source = { id: number; prompt: string; sourceNumber: number | null };
export default function BankArchiveDialog({ questions, hiddenCount, restore, busy, error, onCancel, onConfirm }: {
  questions: Source[]; hiddenCount: number; restore: boolean; busy: boolean; error: string;
  onCancel: () => void; onConfirm: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null), cancel = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const element = dialog.current, previous = document.activeElement;
    element?.showModal(); cancel.current?.focus();
    return () => { element?.close(); if (previous instanceof HTMLElement && previous.isConnected) previous.focus(); };
  }, []);
  return <dialog ref={dialog} className="question-delete-dialog" aria-labelledby="bank-archive-title" aria-describedby="bank-archive-help"
    onCancel={(event) => { event.preventDefault(); if (!busy) onCancel(); }}>
    <h2 id="bank-archive-title">{restore ? "Khôi phục" : "Xóa"} {questions.length} câu {restore ? "vào" : "khỏi"} ngân hàng?</h2>
    <p id="bank-archive-help">{restore ? "Câu nguồn sẽ có thể được chọn vào quiz mới. Trạng thái duyệt và các báo cáo còn mở vẫn được giữ." : "Câu nguồn chuyển sang mục Đã xóa và không được lấy vào đề mới. Bạn có thể khôi phục sau."}</p>
    <p>Các quiz đang dùng câu này, bài làm, điểm, tiến độ và báo cáo đã có được giữ nguyên.</p>
    {hiddenCount > 0 && <p className="delete-warning">Có {hiddenCount} câu đã chọn ngoài danh sách đang hiển thị.</p>}
    <ul>{questions.slice(0, 6).map((q) => <li key={q.id}>{q.sourceNumber != null ? `Câu gốc ${q.sourceNumber}: ` : ""}{q.prompt}</li>)}</ul>
    {questions.length > 6 && <p>Và {questions.length - 6} câu đã chọn khác.</p>}
    {error && <p className="form-error" role="alert">{error}</p>}
    <div className="modal-actions"><button ref={cancel} type="button" className="secondary" disabled={busy} onClick={onCancel}>Hủy</button><button type="button" className={restore ? "primary" : "danger-button"} disabled={busy} onClick={onConfirm}>{busy ? "Đang xử lý…" : `${restore ? "Khôi phục" : "Xóa khỏi ngân hàng"} ${questions.length} câu`}</button></div>
  </dialog>;
}
