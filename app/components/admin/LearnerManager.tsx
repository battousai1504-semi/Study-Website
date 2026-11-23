"use client";
import { useState } from "react";
import type { Learner } from "@/app/types";
import PageHeading from "@/app/components/ui/PageHeading";
import Empty from "@/app/components/ui/Empty";
export default function LearnerManager({ learners, onCreate, onAccess, onEdit, onToggle, onReset }: { learners: Learner[]; onCreate: () => void; onAccess: (l: Learner) => void; onEdit: (l: Learner) => void; onToggle: (l: Learner) => void; onReset: (l: Learner) => void }) {
  const [search, setSearch] = useState(""), [filter, setFilter] = useState("all");
  const shown = learners.filter((l) => `${l.displayName} ${l.username}`.toLowerCase().includes(search.trim().toLowerCase()) && (filter === "all" || (filter === "active") === l.isActive));
  return <><PageHeading eyebrow="QUẢN LÝ TÀI KHOẢN" title="Học viên" copy="Tạo tài khoản → bàn giao mật khẩu riêng → cấp quyền học. Khóa tài khoản để giữ lịch sử học tập." action={<button className="primary" onClick={onCreate}>＋ Tạo học viên</button>} />
    <div className="admin-filters"><label>Tìm học viên<input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Họ tên hoặc tên đăng nhập" /></label><label>Trạng thái<select aria-label="Trạng thái học viên" value={filter} onChange={(e) => setFilter(e.target.value)}><option value="all">Tất cả</option><option value="active">Hoạt động</option><option value="locked">Đã khóa</option></select></label><span role="status">{shown.length}/{learners.length} học viên</span></div>
    <section className="learner-cards" aria-label="Danh sách học viên">{shown.map((l) => <article className="panel learner-admin-card" key={l.id}>
      <header><span className="avatar">{l.displayName.slice(0, 1)}</span><div><h2>{l.displayName}</h2><small>@{l.username}</small></div><span className={l.isActive ? "ready" : "pending"}>{l.isActive ? "Hoạt động" : "Đã khóa"}</span></header>
      <p>{l.mustChangePassword ? "Chờ đổi mật khẩu lần đầu" : "Đã đổi mật khẩu"} · Tạo {new Date(l.createdAt).toLocaleDateString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}</p>
      <div className="admin-card-actions"><button className="primary" onClick={() => onAccess(l)}>Quyền học ({l.courseAccess.length})</button><button className="secondary" onClick={() => onEdit(l)}>Sửa thông tin</button><button className="secondary" onClick={() => onReset(l)}>Đặt lại mật khẩu</button><button className="secondary" onClick={() => onToggle(l)}>{l.isActive ? "Khóa tài khoản" : "Mở tài khoản"}</button></div>
    </article>)}{!shown.length && <Empty title={learners.length ? "Không có học viên phù hợp" : "Chưa có học viên"} copy={learners.length ? "Thử bỏ bộ lọc hoặc đổi từ khóa." : "Tạo tài khoản đầu tiên rồi cấp quyền khóa học."} />}</section>
  </>;
}
