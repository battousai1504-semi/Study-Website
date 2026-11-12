// D1 can wrap its quota error in Error.cause. Inspect only known messages;
// never return SQL, bindings or the original error to the browser.
export function databaseQuotaResponse(error: unknown): Response | null {
  const seen = new Set<unknown>();
  let current = error;
  let quota = false;
  while (current instanceof Error && !seen.has(current)) {
    seen.add(current);
    if (/exceeded D1's free tier daily row (?:read|write) limit/i.test(current.message)) {
      quota = true;
      break;
    }
    current = current.cause;
  }
  if (!quota) return null;

  const now = new Date();
  const reset = new Date(now);
  reset.setUTCHours(24, 0, 0, 0);
  return Response.json({
    code: "DATABASE_DAILY_LIMIT",
    error: "Hệ thống tạm hết hạn mức truy cập dữ liệu trong ngày. Vui lòng thử lại sau 07:00 giờ Việt Nam hoặc liên hệ quản trị viên để nâng hạn mức. Tài khoản và dữ liệu của bạn vẫn được giữ nguyên.",
  }, {
    status: 503,
    headers: {
      "Cache-Control": "no-store",
      "Retry-After": String(Math.ceil((reset.getTime() - now.getTime()) / 1000)),
    },
  });
}
