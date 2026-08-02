import { requireAdmin } from "@/db/authz";

export async function PATCH(request: Request) {
  try {
    const { db, user } = await requireAdmin(request);
    const body = await request.json() as { userId?: string; role?: "admin" | "learner" };
    if (!body.userId || !["admin", "learner"].includes(body.role ?? "")) return Response.json({ error: "Invalid role update" }, { status: 400 });
    if (body.userId === user.id && body.role !== "admin") return Response.json({ error: "Bạn không thể tự hạ quyền tài khoản đang sử dụng." }, { status: 400 });
    await db.prepare("UPDATE users SET role = ?, updated_at = ? WHERE id = ?").bind(body.role, new Date().toISOString(), body.userId).run();
    return Response.json({ ok: true });
  } catch (error) { if (error instanceof Response) return error; return Response.json({ error: "Unable to update user role" }, { status: 500 }); }
}
