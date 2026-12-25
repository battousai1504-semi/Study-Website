"use client";
import { useState, type FormEvent } from "react";
import type { DocumentItem } from "@/app/types";
import AppDialog from "@/app/components/ui/AppDialog";
import { formatBytes } from "@/app/lib/api-client";
import { pdfProblem, uploadPdf } from "@/app/lib/upload-pdf";

export default function UploadDialog({ courseId, onClose, onUploaded, onCreateQuiz }: {
  courseId: number; onClose: () => void; onUploaded: () => Promise<void>; onCreateQuiz: (document: Pick<DocumentItem, "id" | "name">) => void;
}) {
  const [file, setFile] = useState<File | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const [done, setDone] = useState<{ id: string; name: string } | null>(null);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const problem = pdfProblem(file);
    if (problem || !file) { setError(problem); return; }
    setBusy(true); setError("");
    try {
      const { id } = await uploadPdf(courseId, file);
      setDone({ id, name: file.name });
      await onUploaded();
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Chưa tải lên được."); }
    finally { setBusy(false); }
  }
  if (done) return <AppDialog title="Đã tải tài liệu lên" onClose={onClose}>
    <p><strong>{done.name}</strong> đã nằm trong khóa học. Bạn muốn tạo quiz từ tài liệu này luôn không?</p>
    <footer className="dialog-actions"><button className="secondary" onClick={onClose}>Để sau</button><button className="primary" onClick={() => onCreateQuiz(done)}>Tạo quiz từ PDF này</button></footer>
  </AppDialog>;
  return <AppDialog title="Tải tài liệu lên" onClose={onClose} busy={busy}>
    <form className="dialog-form" onSubmit={submit}>
      <label className="file-drop">Tệp PDF, tối đa 20 MB<input type="file" accept="application/pdf,.pdf" disabled={busy} onChange={(event) => { const next = event.target.files?.[0] ?? null; setFile(next); setError(next ? pdfProblem(next) : ""); }} />
        {file && <small>{file.name} · {formatBytes(file.size)}</small>}</label>
      {error && <p className="form-error" role="alert">{error}</p>}
      <footer className="dialog-actions"><button type="button" className="secondary" disabled={busy} onClick={onClose}>Hủy</button><button className="primary" disabled={busy || !file || Boolean(pdfProblem(file))}>{busy ? "Đang tải lên…" : "Tải lên"}</button></footer>
    </form>
  </AppDialog>;
}
