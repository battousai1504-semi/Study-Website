import type { Course, QuizSummary } from "@/app/types";

const zone = "Asia/Ho_Chi_Minh";
export const formatDate = (iso: string) => new Date(iso).toLocaleDateString("vi-VN", { timeZone: zone });
export const formatDateTime = (iso: string) => new Date(iso).toLocaleString("vi-VN", { timeZone: zone, dateStyle: "short", timeStyle: "short" });

const day = (time: number) => new Date(time).toLocaleDateString("en-CA", { timeZone: zone });
/** "Hôm nay", "Hôm qua", "3 ngày trước", then the date. */
export function formatAgo(iso: string, now = Date.now()) {
  const days = Math.round((Date.parse(day(now)) - Date.parse(day(Date.parse(iso)))) / 86_400_000);
  return days <= 0 ? "Hôm nay" : days === 1 ? "Hôm qua" : days < 30 ? `${days} ngày trước` : formatDate(iso);
}

export function sharingLabel(course: Pick<Course, "sharing" | "sharedCount" | "isOwner" | "ownerName">) {
  if (!course.isOwner) return `${course.ownerName ?? "Bạn học"} chia sẻ`;
  return course.sharing === "everyone" ? "Mọi bạn học thấy" : course.sharing === "selected" ? `${course.sharedCount} bạn được xem` : "Chỉ mình tôi";
}

export function quizMeta(quiz: Pick<QuizSummary, "questionCount" | "readyCount" | "durationMinutes">) {
  const count = quiz.readyCount < quiz.questionCount ? `${quiz.readyCount}/${quiz.questionCount} câu dùng được` : `${quiz.questionCount} câu`;
  return `${count} · ${quiz.durationMinutes ? `${quiz.durationMinutes} phút` : "không giới hạn giờ"}`;
}
