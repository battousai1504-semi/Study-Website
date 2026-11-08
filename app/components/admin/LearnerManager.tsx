"use client";

import type { Learner } from "@/app/types";
import PageHeading from "@/app/components/ui/PageHeading";
import Empty from "@/app/components/ui/Empty";

export default function LearnerManager({
  learners,
  onCreate,
  onAccess,
  onEdit,
  onDelete,
}: {
  learners: Learner[];
  onCreate: () => void;
  onAccess: (learner: Learner) => void;
  onEdit: (learner: Learner) => void;
  onDelete: (learner: Learner) => void;
}) {
  return (
    <>
      <PageHeading
        eyebrow="QUẢN LÝ TÀI KHOẢN"
        title="Học viên"
        copy="Tạo tài khoản, sau đó cấp riêng từng khóa học và thời hạn sử dụng cho learner."
        action={<button className="primary" onClick={onCreate}>＋ Tạo learner</button>}
      />
      <section className="panel learner-table">
        <div className="table-head">
          <span>HỌC VIÊN</span>
          <span>TÀI KHOẢN</span>
          <span>NGÀY TẠO</span>
          <span>BẢO MẬT</span>
          <span>TRẠNG THÁI</span>
          <span></span>
        </div>
        {learners.length ? learners.map((learner) => (
          <div className="learner-row" key={learner.id}>
            <span className="learner-name">
              <i>{learner.displayName.slice(0, 1).toUpperCase()}</i>
              <strong>{learner.displayName}</strong>
            </span>
            <span>@{learner.username}</span>
            <span>{new Date(learner.createdAt).toLocaleDateString("vi-VN")}</span>
            <span>
              <b className={learner.mustChangePassword ? "pending" : "ready"}>
                {learner.mustChangePassword ? "Chờ đổi mật khẩu" : "Đã bảo mật"}
              </b>
            </span>
            <span>
              <b className={learner.isActive ? "ready" : "disabled"}>
                {learner.isActive ? "Hoạt động" : "Đã khóa"}
              </b>
            </span>
            <span className="row-actions">
              <button className="access-link" onClick={() => onAccess(learner)}>
                Khóa học ({learner.courseAccess.length})
              </button>
              <button onClick={() => onEdit(learner)}>Sửa</button>
              <button className="danger-link" onClick={() => onDelete(learner)}>Xóa</button>
            </span>
          </div>
        )) : (
          <Empty title="Chưa có learner" copy="Nhập họ tên và username để tạo học viên đầu tiên." />
        )}
      </section>
    </>
  );
}
