import { destroySession } from "@/db/authz";
import { databaseQuotaResponse } from "@/lib/database-errors";

export async function POST(request: Request) {
  try {
    return Response.json({ ok: true }, { headers: { "set-cookie": await destroySession(request) } });
  } catch (error) {
    const quotaResponse = databaseQuotaResponse(error);
    if (quotaResponse) return quotaResponse;
    console.error(error);
    return Response.json({ error: "Không thể đăng xuất." }, { status: 500 });
  }
}
