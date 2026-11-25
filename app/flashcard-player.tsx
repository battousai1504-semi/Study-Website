"use client";

import { authenticatedFetch as fetch } from "@/app/lib/api-client";

import { useState, useEffect } from "react";

type Flashcard = {
  id: number;
  front: string;
  back: string;
  nextReviewAt: string | null;
  intervalDays: number | null;
  easeFactor: number | null;
};

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, init);
  const payload = await response.json().catch(() => ({})) as T & { error?: string };
  if (!response.ok) throw new Error(payload.error ?? "Đã có lỗi xảy ra.");
  return payload;
}

export default function FlashcardPlayer({ courseId, onBack, onNotice }: { 
  courseId: number; 
  onBack: () => void;
  onNotice: (msg: string) => void;
}) {
  const [flashcards, setFlashcards] = useState<Flashcard[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isFlipped, setIsFlipped] = useState(false);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [completed, setCompleted] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await request<{ flashcards: Flashcard[] }>(`/api/learner/flashcards?courseId=${courseId}`);
        // Giữ các thẻ đến hạn (nextReviewAt <= now hoặc chưa từng ôn)
        const now = new Date();
        const due = res.flashcards.filter(fc => !fc.nextReviewAt || new Date(fc.nextReviewAt) <= now);
        if (cancelled) return;
        setFlashcards(due);
        if (due.length === 0) setCompleted(true);
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : "Lỗi tải flashcards");
      } finally {
        if (!cancelled) setBusy(false);
      }
    })();
    return () => { cancelled = true; };
  }, [courseId]);

  async function submitReview(difficulty: "again" | "hard" | "good" | "easy") {
    const currentCard = flashcards[currentIndex];
    if (!currentCard) return;

    try {
      setBusy(true);
      await request("/api/learner/flashcards", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ flashcardId: currentCard.id, difficulty })
      });
      
      // Chuyển sang thẻ tiếp theo
      setIsFlipped(false);
      if (currentIndex + 1 < flashcards.length) {
        setCurrentIndex(currentIndex + 1);
      } else {
        setCompleted(true);
        onNotice("Bạn đã hoàn thành phiên ôn tập hôm nay!");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Lỗi nộp kết quả");
    } finally {
      setBusy(false);
    }
  }

  if (busy && flashcards.length === 0 && !completed) {
    return <div className="loading-state">Đang tải flashcards...</div>;
  }

  if (completed) {
    return (
      <div className="flashcard-player" style={{ textAlign: 'center', padding: '4rem 0' }}>
        <button className="back-button" onClick={onBack} style={{ position: 'absolute', top: '1rem', left: '1rem' }}>← Trở về</button>
        <span style={{ fontSize: '4rem' }}>🎉</span>
        <h2 style={{ margin: '1rem 0' }}>Hoàn thành!</h2>
        <p style={{ color: 'var(--text-light)', marginBottom: '2rem' }}>Bạn đã ôn xong tất cả các thẻ đến hạn hôm nay.</p>
        <button className="primary" onClick={onBack}>Quay lại khóa học</button>
      </div>
    );
  }

  const currentCard = flashcards[currentIndex];

  return (
    <div className="flashcard-player" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', maxWidth: '600px', margin: '0 auto', paddingTop: '2rem' }}>
      <div style={{ width: '100%', display: 'flex', justifyContent: 'space-between', marginBottom: '2rem' }}>
        <button className="back-button" onClick={onBack}>← Trở về</button>
        <div style={{ color: 'var(--text-light)', fontWeight: 600 }}>{currentIndex + 1} / {flashcards.length}</div>
      </div>

      {error && <div className="form-error">{error}</div>}

      {currentCard && (
        <div 
          className={`flashcard ${isFlipped ? 'flipped' : ''}`} 
          onClick={() => setIsFlipped(true)}
          style={{ 
            width: '100%', 
            minHeight: '300px', 
            perspective: '1000px',
            cursor: isFlipped ? 'default' : 'pointer'
          }}
        >
          <div style={{
            position: 'relative',
            width: '100%',
            height: '100%',
            textAlign: 'center',
            transition: 'transform 0.6s',
            transformStyle: 'preserve-3d',
            transform: isFlipped ? 'rotateY(180deg)' : 'none'
          }}>
            <div style={{
              position: 'absolute',
              width: '100%',
              height: '100%',
              backfaceVisibility: 'hidden',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '2rem',
              background: 'var(--surface)',
              border: '2px solid var(--border)',
              borderRadius: '12px',
              boxShadow: '0 4px 12px rgba(0,0,0,0.05)'
            }}>
              <h2 style={{ fontSize: '1.5rem', fontWeight: 500, margin: 0 }}>{currentCard.front}</h2>
            </div>
            <div style={{
              position: 'absolute',
              width: '100%',
              height: '100%',
              backfaceVisibility: 'hidden',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '2rem',
              background: 'var(--surface)',
              border: '2px solid var(--primary)',
              borderRadius: '12px',
              transform: 'rotateY(180deg)',
              boxShadow: '0 4px 12px rgba(0,0,0,0.05)'
            }}>
              <p style={{ fontSize: '1.25rem', margin: 0 }}>{currentCard.back}</p>
            </div>
          </div>
        </div>
      )}

      {isFlipped && (
        <div className="flashcard-controls" style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '1rem', width: '100%', marginTop: '2rem' }}>
          <button className="secondary" disabled={busy} onClick={() => submitReview("again")} style={{ borderColor: 'var(--danger)', color: 'var(--danger)' }}>
            Lại<br/><small>&lt; 1 ngày</small>
          </button>
          <button className="secondary" disabled={busy} onClick={() => submitReview("hard")} style={{ borderColor: 'var(--orange)', color: 'var(--orange)' }}>
            Khó<br/><small>1.2x</small>
          </button>
          <button className="secondary" disabled={busy} onClick={() => submitReview("good")} style={{ borderColor: 'var(--success)', color: 'var(--success)' }}>
            Tốt<br/><small>Tiêu chuẩn</small>
          </button>
          <button className="secondary" disabled={busy} onClick={() => submitReview("easy")} style={{ borderColor: 'var(--primary)', color: 'var(--primary)' }}>
            Dễ<br/><small>1.3x</small>
          </button>
        </div>
      )}
      {!isFlipped && (
        <div style={{ marginTop: '2rem', color: 'var(--text-light)' }}>Nhấn vào thẻ để xem đáp án</div>
      )}
    </div>
  );
}
