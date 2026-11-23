"use client";

import { useEffect, useRef } from "react";

export default function DeleteQuestionsDialog({ questions, hiddenCount, dirtyCount, published, busy, error, onCancel, onConfirm }: {
  questions: { id: number; prompt: string; sourceNumber?: number | null }[];
  hiddenCount: number; dirtyCount: number; published: boolean; busy: boolean; error: string;
  onCancel: () => void; onConfirm: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const element = dialog.current;
    const previousFocus = document.activeElement;
    element?.showModal();
    cancel.current?.focus();
    return () => {
      element?.close();
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus();
    };
  }, []);

  return <dialog ref={dialog} className="question-delete-dialog" aria-labelledby="delete-questions-title" aria-describedby="delete-questions-description"
    onCancel={(event) => { event.preventDefault(); if (!busy) onCancel(); }}>
    <h2 id="delete-questions-title">Xóa {questions.length} câu khỏi quiz?</h2>
    <p id="delete-questions-description">Câu hỏi sẽ bị gỡ khỏi quiz này. Thao tác không thể hoàn tác trong quiz; câu gốc trong ngân hàng vẫn được giữ.</p>
    {published && <p>Quiz sẽ chuyển về bản nháp. Bạn cần xuất bản lại sau khi kiểm tra.</p>}
    {hiddenCount > 0 && <p className="delete-warning">Có {hiddenCount} câu đã chọn đang nằm ngoài bộ lọc hiện tại.</p>}
    {dirtyCount > 0 && <p className="delete-warning">Có {dirtyCount} câu có thay đổi chưa lưu. Xóa câu sẽ bỏ các thay đổi đó.</p>}
    <ul>{questions.slice(0, 6).map((question) => <li key={question.id}>{question.sourceNumber ? `Câu ${question.sourceNumber}: ` : ""}{question.prompt}</li>)}</ul>
    {questions.length > 6 && <p>Và {questions.length - 6} câu đã chọn khác.</p>}
    {error && <p className="form-error" role="alert">{error}</p>}
    <div className="modal-actions">
      <button ref={cancel} type="button" className="secondary" disabled={busy} onClick={onCancel}>Hủy</button>
      <button type="button" className="danger-button" disabled={busy} onClick={onConfirm}>{busy ? "Đang xóa…" : `Xóa ${questions.length} câu`}</button>
    </div>
  </dialog>;
}
