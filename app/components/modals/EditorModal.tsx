"use client";

import { FormEvent, useEffect, useState } from "react";
import type { Course, Learner, Modal } from "@/app/types";
import AppDialog from "@/app/components/ui/AppDialog";

export default function EditorModal({
  type,
  course,
  learner,
  busy,
  onClose,
  onSubmit,
  error = "",
}: {
  type: Exclude<Modal, null>;
  course: Course | null;
  courses: Course[];
  learner: Learner | null;
  busy: boolean;
  onClose: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  error?: string;
}) {
  const [dirty, setDirty] = useState(false), [discard, setDiscard] = useState(false);
  useEffect(() => { if (!dirty) return; const guard = (e: BeforeUnloadEvent) => e.preventDefault(); window.addEventListener("beforeunload", guard); return () => window.removeEventListener("beforeunload", guard); }, [dirty]);
  const close = () => { if (!busy) { if (dirty) setDiscard(true); else onClose(); } };
  const titleMap: Record<Exclude<Modal, null>, string> = {
    "new-course": "Tạo khóa học",
    "edit-course": "Sửa khóa học",
    upload: "Tải tài liệu PDF",
    "new-quiz": "Tạo quiz",
    "new-learner": "Tạo tài khoản học viên",
    "edit-learner": "Sửa thông tin học viên",
    "learner-access": "Khóa học của learner",
  };
  const title = titleMap[type];

  return (
    <AppDialog title={title} onClose={close} busy={busy} className="editor-dialog">
      <form onChange={() => setDirty(true)} onSubmit={onSubmit}>
        <fieldset className="admin-fields" disabled={busy}>
        {/* Create / Edit Course */}
        {(type === "new-course" || type === "edit-course") && (
          <>
            <div className="field-row">
              <label>Mã khóa học<input name="code" maxLength={32} defaultValue={course?.code} placeholder="VD: TOAN12" required /></label>
              <label>Màu nhận diện<input className="color-input" name="color" type="color" defaultValue={course?.color ?? "#8b5cf6"} /></label>
            </div>
            <label>Tên khóa học<input name="title" maxLength={160} defaultValue={course?.title} placeholder="Ôn thi Toán 12" required /></label>
            <label>Mô tả<textarea name="description" maxLength={4000} defaultValue={course?.description} placeholder="Nội dung chính của khóa học" /></label>
            <label>Trạng thái
              <select aria-label="Trạng thái khóa học" name="status" defaultValue={course?.status ?? "draft"}>
                <option value="published">Đang mở cho học viên</option>
                <option value="draft">Bản nháp / tạm ẩn</option>
              </select>
            </label>
          </>
        )}

        {/* Upload PDF */}
        {type === "upload" && (
          <>
            <input type="hidden" name="courseId" value={course?.id ?? ""} />
            <div className="selected-course">Khóa học: <strong>{course?.title}</strong></div>
            <label className="upload-zone">
              <input name="file" type="file" accept="application/pdf" required />
              <span>⇧</span>
              <strong>Chọn tệp PDF</strong>
              <small>Tối đa 20 MB</small>
            </label>
            <label className="check-field document-visibility-check">
              <input name="isVisibleToLearners" type="checkbox" defaultChecked /> Cho learner xem tài liệu này sau khi tải lên
              <small>Bỏ chọn nếu PDF chỉ dùng để tạo ngân hàng câu hỏi.</small>
            </label>
          </>
        )}

        {/* Create Quiz */}
        {type === "new-quiz" && (
          <>
            <input type="hidden" name="courseId" value={course?.id ?? ""} />
            <div className="selected-course">Khóa học: <strong>{course?.title}</strong></div>
            <label>Tên quiz<input name="title" placeholder="VD: Quiz kiểm tra chương 1" autoFocus required /></label>
            <label>Thời lượng làm bài (phút)<input name="durationMinutes" type="number" min="0" max="180" defaultValue="0" placeholder="0 = không giới hạn" /></label>
            <div className="selected-course" style={{ marginTop: '0.5rem', fontSize: '0.88rem' }}>
              ✦ Sau khi tạo, bạn có thể <strong>soạn câu hỏi thủ công</strong>, <strong>chọn câu hỏi từ Ngân hàng</strong> hoặc dùng <strong>AI hỗ trợ giải</strong> trong Quiz Editor.
            </div>
          </>
        )}

        {/* Create Learner */}
        {type === "new-learner" && (
          <>
            <label>Họ và tên hiển thị<input name="displayName" placeholder="Nguyễn Văn An" minLength={2} maxLength={80} autoFocus required /></label>
            <label>Tên đăng nhập<input name="username" placeholder="nguyenvanan" minLength={4} maxLength={32} required /></label>
            <div className="selected-course">
              Mật khẩu ngẫu nhiên được tạo riêng và hiển thị sau khi lưu. Học viên phải đổi mật khẩu ở lần đăng nhập đầu tiên. Sau đó, hãy cấp quyền khóa học.
            </div>
          </>
        )}

        {/* Edit Learner */}
        {type === "edit-learner" && (
          <>
            <label>Họ và tên hiển thị<input name="displayName" defaultValue={learner?.displayName} placeholder="Nguyễn Văn An" required /></label>
            <label>Tên đăng nhập<input name="username" defaultValue={learner?.username} placeholder="nguyenvanan" required /></label>
            <p className="admin-hint">Khóa/mở tài khoản và đặt lại mật khẩu là các thao tác riêng trong danh sách học viên.</p>
          </>
        )}

        </fieldset>
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="modal-actions">
          <button type="button" className="secondary" disabled={busy} onClick={close}>Hủy</button>
          <button className="primary" disabled={busy}>{busy ? "Đang lưu..." : "Lưu thay đổi"}</button>
        </div>
      </form>
      {discard && <AppDialog title="Bỏ thay đổi chưa lưu?" onClose={() => setDiscard(false)}><p>Nội dung trong biểu mẫu chưa được lưu.</p><footer className="dialog-actions"><button className="secondary" onClick={() => setDiscard(false)}>Tiếp tục chỉnh sửa</button><button className="primary" onClick={onClose}>Bỏ thay đổi</button></footer></AppDialog>}
    </AppDialog>
  );
}
