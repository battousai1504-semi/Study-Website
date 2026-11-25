"use client";

import { authenticatedFetch as fetch } from "@/app/lib/api-client";

import { useState, useRef, useEffect, DragEvent } from "react";
import { extractText } from "unpdf";
import { reorderVisibleCards } from "@/app/lib/flashcard-order";

type Flashcard = {
  id: number;
  front: string;
  back: string;
  status: "draft" | "published";
  position: number;
};

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, init);
  const payload = await response.json().catch(() => ({})) as T & { error?: string };
  if (!response.ok) throw new Error(payload.error ?? "Đã có lỗi xảy ra.");
  return payload;
}

export default function FlashcardManager({ courseId, onBack, onNotice }: { 
  courseId: number; 
  onBack: () => void;
  onNotice: (msg: string) => void;
}) {
  const [flashcards, setFlashcards] = useState<Flashcard[]>([]);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);
  const pdfInputRef = useRef<HTMLInputElement>(null);
  
  // AI generation modals
  const [showAiModal, setShowAiModal] = useState(false);
  const [aiText, setAiText] = useState("");
  const [progressMsg, setProgressMsg] = useState("");

  // Edit / Add modal state
  const [editingCard, setEditingCard] = useState<Flashcard | null>(null);
  const [isAddingNew, setIsAddingNew] = useState(false);
  const [modalFront, setModalFront] = useState("");
  const [modalBack, setModalBack] = useState("");
  const [modalStatus, setModalStatus] = useState<"draft" | "published">("published");

  // Filtering & search
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "published" | "draft">("all");

  // Drag and Drop state
  const [draggedId, setDraggedId] = useState<number | null>(null);
  const [dragOverId, setDragOverId] = useState<number | null>(null);
  const reorderPending = useRef(false);

  async function loadCards() {
    try {
      setBusy(true);
      const res = await request<{ flashcards: Flashcard[] }>(`/api/admin/flashcards?courseId=${courseId}`);
      setFlashcards(res.flashcards);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Lỗi tải flashcards");
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await request<{ flashcards: Flashcard[] }>(`/api/admin/flashcards?courseId=${courseId}`);
        if (!cancelled) setFlashcards(res.flashcards);
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : "Lỗi tải flashcards");
      } finally {
        if (!cancelled) setBusy(false);
      }
    })();
    return () => { cancelled = true; };
  }, [courseId]);

  async function handleDelete(id: number) {
    if (!confirm("Bạn có chắc chắn muốn xóa thẻ này?")) return;
    try {
      setBusy(true);
      await request("/api/admin/flashcards", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "delete", flashcardId: id })
      });
      onNotice("Đã xóa thẻ");
      loadCards();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Lỗi xóa thẻ");
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleStatus(card: Flashcard) {
    const nextStatus = card.status === "published" ? "draft" : "published";
    try {
      setBusy(true);
      await request("/api/admin/flashcards", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "status", flashcardId: card.id, status: nextStatus })
      });
      setFlashcards(prev => prev.map(c => c.id === card.id ? { ...c, status: nextStatus } : c));
      onNotice(nextStatus === "published" ? "Thẻ đã được mở cho learner." : "Thẻ đã được chuyển về bản nháp.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Lỗi đổi trạng thái thẻ");
    } finally {
      setBusy(false);
    }
  }

  function openEditModal(card: Flashcard) {
    setEditingCard(card);
    setIsAddingNew(false);
    setModalFront(card.front);
    setModalBack(card.back);
    setModalStatus(card.status);
  }

  function openAddModal() {
    setEditingCard(null);
    setIsAddingNew(true);
    setModalFront("");
    setModalBack("");
    setModalStatus("published");
  }

  async function handleSaveCard(e: React.FormEvent) {
    e.preventDefault();
    if (!modalFront.trim() || !modalBack.trim()) {
      setError("Vui lòng điền đầy đủ mặt trước và mặt sau.");
      return;
    }

    setBusy(true);
    setError("");
    try {
      if (isAddingNew) {
        await request("/api/admin/flashcards", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            action: "create",
            courseId,
            front: modalFront.trim(),
            back: modalBack.trim(),
            status: modalStatus,
          })
        });
        onNotice("Đã tạo thẻ mới thành công.");
      } else if (editingCard) {
        await request("/api/admin/flashcards", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            action: "edit",
            flashcardId: editingCard.id,
            front: modalFront.trim(),
            back: modalBack.trim(),
            status: modalStatus,
          })
        });
        onNotice("Đã cập nhật nội dung thẻ.");
      }
      setEditingCard(null);
      setIsAddingNew(false);
      loadCards();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Lỗi lưu thẻ.");
    } finally {
      setBusy(false);
    }
  }

  // Drag and drop reordering
  function handleDragStart(e: DragEvent<HTMLDivElement>, cardId: number) {
    if (busy) { e.preventDefault(); return; }
    setDraggedId(cardId);
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", String(cardId));
  }

  function handleDragOver(e: DragEvent<HTMLDivElement>, cardId: number) {
    if (busy) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    if (dragOverId !== cardId) {
      setDragOverId(cardId);
    }
  }

  async function handleDrop(e: DragEvent<HTMLDivElement>, targetId: number) {
    e.preventDefault();
    const movedId = draggedId;
    handleDragEnd();
    if (movedId !== null) await persistCardOrder(movedId, targetId);
  }

  function handleDragEnd() {
    setDraggedId(null);
    setDragOverId(null);
  }

  async function persistCardOrder(movedId: number, targetId: number) {
    if (busy || reorderPending.current) return;
    const reordered = reorderVisibleCards(flashcards, filteredCards.map((card) => card.id), movedId, targetId);
    if (reordered === flashcards) return;
    reorderPending.current = true;
    setBusy(true);
    setError("");
    setFlashcards(reordered);

    try {
      await request("/api/admin/flashcards", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          action: "reorder",
          reorderedIds: reordered.map(c => c.id),
        })
      });
      onNotice("Đã lưu thứ tự thẻ.");
    } catch {
      setError("Không thể lưu thứ tự thẻ.");
      setFlashcards(flashcards);
    } finally {
      reorderPending.current = false;
      setBusy(false);
    }
  }

  async function moveCard(cardId: number, direction: -1 | 1) {
    const index = filteredCards.findIndex((card) => card.id === cardId);
    const target = filteredCards[index + direction];
    if (index >= 0 && target) await persistCardOrder(cardId, target.id);
  }

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const lines = text.split('\n');
    const newCards: { front: string; back: string }[] = [];
    
    for (const line of lines) {
      if (!line.trim()) continue;
      const parts = line.split(/[:|\t]/);
      if (parts.length >= 2) {
        newCards.push({
          front: parts[0].trim(),
          back: parts.slice(1).join(":").trim()
        });
      }
    }

    if (newCards.length === 0) {
      setError("Không tìm thấy dữ liệu hợp lệ trong file. Vui lòng định dạng kiểu: [Từ khóa] : [Định nghĩa]");
      return;
    }

    try {
      setBusy(true);
      await request("/api/admin/flashcards", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ courseId, flashcards: newCards })
      });
      onNotice(`Đã thêm ${newCards.length} thẻ từ file`);
      loadCards();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Lỗi thêm thẻ");
    } finally {
      setBusy(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  async function generateInChunks(text: string) {
    const CHUNK_SIZE = 8000;
    const allFlashcards: { front: string; back: string }[] = [];
    
    const paragraphs = text.split('\n');
    let currentChunk = "";
    const chunks: string[] = [];
    
    for (const p of paragraphs) {
      if ((currentChunk.length + p.length) > CHUNK_SIZE && currentChunk.length > 0) {
        chunks.push(currentChunk);
        currentChunk = "";
      }
      currentChunk += p + "\n";
    }
    if (currentChunk.trim()) chunks.push(currentChunk);

    if (chunks.length > 20) {
      chunks.length = 20;
    }

    for (let i = 0; i < chunks.length; i++) {
      setProgressMsg(`Đang phân tích đoạn ${i + 1}/${chunks.length}... (Đã có ${allFlashcards.length} thẻ)`);
      try {
        const res = await request<{ flashcards: { front: string; back: string }[] }>("/api/admin/ai/generate-flashcards", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ content: chunks[i] })
        });
        if (res.flashcards?.length > 0) {
          allFlashcards.push(...res.flashcards);
        }
      } catch (err) {
        console.warn(`Lỗi chunk ${i+1}:`, err);
      }
    }
    
    if (allFlashcards.length === 0) {
      throw new Error("Không thể trích xuất Flashcard từ nội dung này.");
    }
    
    setProgressMsg(`Đang lưu ${allFlashcards.length} thẻ...`);
    await request("/api/admin/flashcards", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ courseId, flashcards: allFlashcards })
    });
    
    return allFlashcards.length;
  }

  async function handleAiGenerate() {
    if (!aiText || aiText.length < 50) {
      setError("Nội dung quá ngắn (cần ít nhất 50 ký tự).");
      return;
    }
    try {
      setBusy(true); setError(""); setProgressMsg("Bắt đầu xử lý...");
      const count = await generateInChunks(aiText);
      onNotice(`AI đã tạo và thêm ${count} thẻ`);
      setShowAiModal(false);
      setAiText("");
      loadCards();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Lỗi tạo thẻ bằng AI");
    } finally {
      setBusy(false); setProgressMsg("");
    }
  }

  async function handlePdfUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      setBusy(true); setError(""); setProgressMsg("Đang đọc nội dung PDF...");
      const arrayBuffer = await file.arrayBuffer();
      const data = new Uint8Array(arrayBuffer);
      const { text } = await extractText(data);
      const cleanText = typeof text === "string" ? text : Array.isArray(text) ? text.join("\n") : "";
      if (!cleanText || cleanText.length < 50) {
        throw new Error("Không trích xuất được đủ chữ từ PDF.");
      }
      
      const count = await generateInChunks(cleanText);
      onNotice(`AI đã phân tích tài liệu và tạo thành công ${count} thẻ!`);
      loadCards();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Lỗi tạo thẻ từ PDF");
    } finally {
      setBusy(false); setProgressMsg("");
      if (pdfInputRef.current) pdfInputRef.current.value = "";
    }
  }

  const needle = search.trim().toLowerCase();
  const filteredCards = flashcards.filter(c => {
    const matchStatus = statusFilter === "all" || c.status === statusFilter;
    const matchSearch = !needle || c.front.toLowerCase().includes(needle) || c.back.toLowerCase().includes(needle);
    return matchStatus && matchSearch;
  });

  const publishedCount = flashcards.filter(c => c.status === "published").length;
  const draftCount = flashcards.filter(c => c.status === "draft").length;

  return (
    <div className="flashcard-manager">
      <button className="back-button" onClick={onBack}>← Trở về khóa học</button>
      <section className="editor-heading" style={{ flexWrap: 'wrap', gap: '1rem', alignItems: 'center' }}>
        <div>
          <span className="eyebrow">QUẢN TRỊ FLASHCARDS</span>
          <h2>Thẻ ghi nhớ Spaced Repetition <span style={{ fontSize: '1rem', color: 'var(--muted)', fontWeight: 'normal' }}>({flashcards.length} thẻ · {publishedCount} đang mở)</span></h2>
        </div>
        <div className="editor-actions" style={{ flexWrap: 'wrap' }}>
          <button className="primary" disabled={busy} onClick={openAddModal}>＋ Thêm thẻ mới</button>
          <input type="file" accept=".txt,.csv" hidden ref={fileInputRef} onChange={handleFileUpload} />
          <input type="file" accept=".pdf" hidden ref={pdfInputRef} onChange={handlePdfUpload} />
          <button className="secondary" disabled={busy} onClick={() => fileInputRef.current?.click()}>Tải lên TXT/CSV</button>
          <button className="secondary" style={{ color: "var(--orange)", borderColor: "var(--orange)" }} disabled={busy} onClick={() => setShowAiModal(true)}>✨ Tạo từ Text (AI)</button>
          <button className="secondary" style={{ color: "var(--purple)", borderColor: "var(--purple)" }} disabled={busy} onClick={() => pdfInputRef.current?.click()}>📑 Tạo từ PDF (AI)</button>
        </div>
      </section>

      {progressMsg && (
        <div className="quiz-status draft" style={{ marginBottom: '1rem', textAlign: 'center', padding: '12px' }}>
          ⏳ {progressMsg}
        </div>
      )}

      {error && <div className="form-error">{error}</div>}

      {/* Filter and Search Bar */}
      <div style={{ display: 'flex', gap: '0.75rem', marginTop: '1.25rem', marginBottom: '1rem', flexWrap: 'wrap', alignItems: 'center' }}>
        <input
          type="text"
          placeholder="Tìm từ khóa ở mặt trước hoặc mặt sau..."
          value={search}
          onChange={e => setSearch(e.target.value)}
          style={{ flex: 1, minWidth: '240px' }}
        />
        <div style={{ display: 'flex', gap: '0.5rem' }}>
          <button
            type="button"
            className={statusFilter === "all" ? "primary" : "secondary"}
            style={{ fontSize: '0.85rem', padding: '6px 14px' }}
            onClick={() => setStatusFilter("all")}
          >
            Tất cả ({flashcards.length})
          </button>
          <button
            type="button"
            className={statusFilter === "published" ? "primary" : "secondary"}
            style={{ fontSize: '0.85rem', padding: '6px 14px' }}
            onClick={() => setStatusFilter("published")}
          >
            Đang mở ({publishedCount})
          </button>
          <button
            type="button"
            className={statusFilter === "draft" ? "primary" : "secondary"}
            style={{ fontSize: '0.85rem', padding: '6px 14px' }}
            onClick={() => setStatusFilter("draft")}
          >
            Bản nháp ({draftCount})
          </button>
        </div>
      </div>

      <div style={{ fontSize: '0.85rem', color: 'var(--text-light)', marginBottom: '0.75rem' }}>
        💡 Mẹo: Bạn có thể <strong>kéo-thả</strong> các thẻ để sắp xếp lại thứ tự học, hoặc dùng các nút <strong>↑ / ↓</strong>.
      </div>

      {/* Flashcards Grid with Drag & Drop */}
      <div
        className="flashcard-list"
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))',
          gap: '1rem',
          maxHeight: '680px',
          overflowY: 'auto',
          paddingRight: '0.5rem'
        }}
      >
        {filteredCards.map((fc, index) => {
          const isDragging = draggedId === fc.id;
          const isOver = dragOverId === fc.id;

          return (
            <div
              key={fc.id}
              draggable={!busy}
              onDragStart={(e) => handleDragStart(e, fc.id)}
              onDragOver={(e) => handleDragOver(e, fc.id)}
              onDrop={(e) => handleDrop(e, fc.id)}
              onDragEnd={handleDragEnd}
              className="flashcard-item"
              style={{
                padding: '1.25rem',
                border: isOver ? '2px dashed var(--brand)' : '1px solid var(--border)',
                borderRadius: '8px',
                background: 'var(--surface)',
                display: 'flex',
                flexDirection: 'column',
                opacity: isDragging ? 0.4 : 1,
                cursor: 'grab',
                transition: 'border 0.2s, box-shadow 0.2s',
                boxShadow: isOver ? '0 4px 12px rgba(139, 92, 246, 0.2)' : 'none',
              }}
            >
              {/* Header with drag handle and position */}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
                <span style={{ fontSize: '0.8rem', color: 'var(--text-light)', display: 'flex', alignItems: 'center', gap: '4px' }}>
                  <span style={{ cursor: 'grab', fontSize: '1rem' }}>⋮⋮</span> #{index + 1}
                </span>
                <div style={{ display: 'flex', gap: '4px' }}>
                  <button
                    type="button"
                    className="secondary"
                    style={{ padding: '2px 6px', fontSize: '0.75rem' }}
                    disabled={busy || index === 0}
                    title="Chuyển lên trước"
                    onClick={() => moveCard(fc.id, -1)}
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    className="secondary"
                    style={{ padding: '2px 6px', fontSize: '0.75rem' }}
                    disabled={busy || index === filteredCards.length - 1}
                    title="Chuyển xuống sau"
                    onClick={() => moveCard(fc.id, 1)}
                  >
                    ↓
                  </button>
                </div>
              </div>

              {/* Front side */}
              <div style={{ fontWeight: '600', fontSize: '1.05rem', marginBottom: '0.5rem', wordBreak: 'break-word' }}>
                {fc.front}
              </div>

              {/* Back side */}
              <div style={{ color: 'var(--text-light)', fontSize: '0.9rem', marginBottom: '1.25rem', flex: 1, wordBreak: 'break-word', whiteSpace: 'pre-wrap' }}>
                {fc.back}
              </div>

              {/* Actions footer */}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderTop: '1px solid var(--border)', paddingTop: '0.75rem' }}>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleToggleStatus(fc)}
                  style={{
                    background: 'none',
                    border: 'none',
                    cursor: 'pointer',
                    padding: 0,
                  }}
                  title="Bấm để đổi trạng thái"
                >
                  <span className={`quiz-status ${fc.status}`}>
                    {fc.status === "published" ? "Đang mở" : "Bản nháp"}
                  </span>
                </button>
                <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                  <button
                    type="button"
                    className="secondary"
                    style={{ padding: '4px 10px', fontSize: '0.8rem' }}
                    disabled={busy}
                    onClick={() => openEditModal(fc)}
                  >
                    Sửa
                  </button>
                  <button
                    type="button"
                    className="danger-link"
                    style={{ fontSize: '0.8rem' }}
                    disabled={busy}
                    onClick={() => handleDelete(fc.id)}
                  >
                    Xóa
                  </button>
                </div>
              </div>
            </div>
          );
        })}

        {filteredCards.length === 0 && !busy && (
          <div className="empty-state" style={{ gridColumn: '1 / -1' }}>
            <span>📇</span>
            <strong>{search ? "Không tìm thấy thẻ phù hợp" : "Chưa có thẻ ghi nhớ nào"}</strong>
            <p>{search ? "Thử tìm kiếm với từ khóa khác" : "Thêm thẻ thủ công hoặc dùng AI để trích xuất từ tài liệu"}</p>
          </div>
        )}
      </div>

      {/* Modal: Thêm / Sửa Flashcard */}
      {(isAddingNew || editingCard) && (
        <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) { setEditingCard(null); setIsAddingNew(false); } }}>
          <form className="modal" onSubmit={handleSaveCard} style={{ maxWidth: '540px' }}>
            <div className="modal-head">
              <div>
                <span className="eyebrow">FLASHCARD EDITOR</span>
                <h2>{isAddingNew ? "Thêm thẻ ghi nhớ mới" : "Chỉnh sửa nội dung thẻ"}</h2>
              </div>
              <button type="button" onClick={() => { setEditingCard(null); setIsAddingNew(false); }}>×</button>
            </div>

            <label>
              Mặt trước (Khái niệm / Câu hỏi / Từ khóa)
              <textarea
                rows={3}
                value={modalFront}
                onChange={e => setModalFront(e.target.value)}
                placeholder="Nhập khái niệm hoặc câu hỏi ở mặt trước..."
                required
                autoFocus
              />
            </label>

            <label>
              Mặt sau (Giải nghĩa / Định nghĩa / Đáp án)
              <textarea
                rows={5}
                value={modalBack}
                onChange={e => setModalBack(e.target.value)}
                placeholder="Nhập câu trả lời hoặc định nghĩa chi tiết ở mặt sau..."
                required
              />
            </label>

            <label>
              Trạng thái hiển thị
              <select value={modalStatus} onChange={e => setModalStatus(e.target.value as "draft" | "published")}>
                <option value="published">Đang mở (Học viên có thể học ngay)</option>
                <option value="draft">Bản nháp (Tạm ẩn khỏi học viên)</option>
              </select>
            </label>

            <div className="modal-actions">
              <button type="button" className="secondary" onClick={() => { setEditingCard(null); setIsAddingNew(false); }}>Hủy</button>
              <button className="primary" disabled={busy}>{busy ? "Đang lưu..." : "Lưu thẻ"}</button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Tạo Flashcard bằng AI từ Text */}
      {showAiModal && (
        <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) setShowAiModal(false); }}>
          <div className="modal" style={{ maxWidth: '600px' }}>
            <div className="modal-head">
              <div>
                <span className="eyebrow">TRÍ TUỆ NHÂN TẠO</span>
                <h2>Tạo Flashcard bằng Gemini AI</h2>
              </div>
              <button type="button" onClick={() => setShowAiModal(false)}>×</button>
            </div>
            <p style={{ marginBottom: '1rem', color: 'var(--text-light)', fontSize: '0.9rem' }}>
              Dán nội dung bài học. Hệ thống sẽ phân tích văn bản để tự động tạo ra các cặp thẻ ghi nhớ chất lượng cao.
            </p>
            <textarea 
              rows={10} 
              value={aiText} 
              onChange={e => setAiText(e.target.value)} 
              placeholder="Dán nội dung kiến thức vào đây (tối thiểu 50 ký tự)..."
              style={{ width: '100%', marginBottom: '1rem' }}
              disabled={busy}
            />
            <div className="modal-actions">
              <button type="button" className="secondary" disabled={busy} onClick={() => setShowAiModal(false)}>Hủy</button>
              <button type="button" className="primary" disabled={busy} onClick={handleAiGenerate}>{busy ? "Đang xử lý..." : "Tạo thẻ"}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
