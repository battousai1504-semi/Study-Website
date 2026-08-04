import { destroySession } from "@/db/authz";

export async function POST(request: Request) {
  try {
    return Response.json({ ok: true }, { headers: { "set-cookie": await destroySession(request) } });
  } catch (error) {
    console.error(error);
    return Response.json({ error: "Không thể đăng xuất." }, { status: 500 });
  }
}
