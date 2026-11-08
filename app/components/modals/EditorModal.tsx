"use client";

import { FormEvent } from "react";
import type { Course, Learner, Modal } from "@/app/types";
import Empty from "@/app/components/ui/Empty";

export default function EditorModal({
  type,
  course,
  courses,
  learner,
  busy,
  onClose,
  onSubmit,
}: {
  type: Exclude<Modal, null>;
  course: Course | null;
  courses: Course[];
  learner: Learner | null;
  busy: boolean;
  onClose: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  const titleMap: Record<Exclude<Modal, null>, string> = {
    "new-course": "Tạo khóa học",
    "edit-course": "Sửa khóa học",
    upload: "Tải tài liệu PDF",
    "new-quiz": "Tạo quiz",
    "new-learner": "Tạo tài khoản learner",
    "edit-learner": "Sửa tài khoản learner",
    "learner-access": "Khóa học của learner",
  };
  const title = titleMap[type];

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}
    >
      <form
        className={`modal ${type === "learner-access" ? "course-access-modal" : ""}`}
        onSubmit={onSubmit}
      >
        <div className="modal-head">
          <div>
            <span className="eyebrow">STUDYFLOW ADMIN</span>
            <h2>{String(title)}</h2>
          </div>
          <button type="button" onClick={onClose}>×</button>
        </div>

        {/* Create / Edit Course */}
        {(type === "new-course" || type === "edit-course") && (
          <>
            <div className="field-row">
              <label>Mã khóa học<input name="code" defaultValue={course?.code} placeholder="VD: TOAN12" required /></label>
              <label>Màu nhận diện<input className="color-input" name="color" type="color" defaultValue={course?.color ?? "#8b5cf6"} /></label>
            </div>
            <label>Tên khóa học<input name="title" defaultValue={course?.title} placeholder="Ôn thi Toán 12" required /></label>
            <label>Mô tả<textarea name="description" defaultValue={course?.description} placeholder="Nội dung chính của khóa học" /></label>
            <label>Trạng thái
              <select name="status" defaultValue={course?.status ?? "published"}>
                <option value="published">Đang mở cho learner</option>
                <option value="draft">Tạm ẩn</option>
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
              Mật khẩu tạm được cấp tự động: <strong>1234567@</strong><br />
              Learner sẽ phải đổi mật khẩu trong lần đăng nhập đầu tiên. Tài khoản mới chưa có khóa học cho đến khi Admin cấp quyền.
            </div>
          </>
        )}

        {/* Edit Learner */}
        {type === "edit-learner" && (
          <>
            <label>Họ và tên hiển thị<input name="displayName" defaultValue={learner?.displayName} placeholder="Nguyễn Văn An" required /></label>
            <label>Tên đăng nhập<input name="username" defaultValue={learner?.username} placeholder="nguyenvanan" required /></label>
            <label className="check-field">
              <input name="resetPassword" type="checkbox" /> Đặt lại mật khẩu về 1234567@ và buộc đổi ở lần đăng nhập kế tiếp
            </label>
            <label className="check-field">
              <input name="isActive" type="checkbox" defaultChecked={learner?.isActive} /> Cho phép tài khoản đăng nhập
            </label>
          </>
        )}

        {/* Learner Access */}
        {type === "learner-access" && (
          <>
            <div className="access-modal-intro">
              <span className="avatar">{learner?.displayName.slice(0, 1).toUpperCase()}</span>
              <div>
                <strong>{learner?.displayName}</strong>
                <small>@{learner?.username} · Chọn khóa học learner được phép sử dụng</small>
              </div>
            </div>
            {courses.length ? (
              <div className="access-course-list">
                {courses.map((item) => {
                  const access = learner?.courseAccess.find((entry) => entry.courseId === item.id);
                  return (
                    <label className="access-course-option" key={item.id}>
                      <input name={`access-${item.id}`} type="checkbox" defaultChecked={Boolean(access)} />
                      <i style={{ background: item.color }}>{item.code.slice(0, 2)}</i>
                      <span>
                        <strong>{item.title}</strong>
                        <small>{item.status === "published" ? "Đang mở" : "Khóa học đang ẩn"}</small>
                      </span>
                      <div>
                        <small>Hạn sử dụng</small>
                        <input
                          name={`expiry-${item.id}`}
                          type="date"
                          defaultValue={access?.expiresAt?.slice(0, 10) ?? ""}
                          aria-label={`Ngày hết hạn ${item.title}`}
                        />
                        <em>Để trống = không thời hạn</em>
                      </div>
                    </label>
                  );
                })}
              </div>
            ) : (
              <Empty title="Chưa có khóa học" copy="Hãy tạo khóa học trước khi phân quyền." />
            )}
          </>
        )}

        <div className="modal-actions">
          <button type="button" className="secondary" onClick={onClose}>Hủy</button>
          <button className="primary" disabled={busy}>{busy ? "Đang lưu..." : "Lưu thay đổi"}</button>
        </div>
      </form>
    </div>
  );
}
