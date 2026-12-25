import { AiError } from "@/lib/ai";

export const AI_NOT_CONFIGURED = "Web chưa có khóa AI. Thêm ANTHROPIC_API_KEY hoặc GEMINI_API_KEY vào .dev.vars (máy của bạn) hoặc secret của Worker (web thật), rồi khởi động lại.";

// Classify provider failures without returning or logging their raw messages:
// SDK errors may include credentials, request URLs or source document content.
export function aiProviderFailure(error: unknown, operation: "solve" | "extract") {
  const providerStatus = error && typeof error === "object" && "status" in error ? Number(error.status) || 0 : 0;
  const text = error instanceof Error ? error.message : "";
  const reason = error instanceof AiError ? error.reason : null;
  const kept = operation === "extract" ? "Các câu đã đọc được vẫn giữ nguyên." : "Đáp án hiện tại được giữ nguyên.";
  const failure = (status: number, code: string, message: string) => ({ providerStatus, status, code, error: `${message} ${kept}` });

  if (reason === "refused") return failure(422, "AI_REFUSED", "AI từ chối xử lý nội dung này. Hãy tự nhập phần này.");
  if (reason === "truncated") return failure(502, "AI_TRUNCATED", operation === "extract"
    ? "Các trang này quá dày nên AI chưa chép hết. Hãy chọn phạm vi trang nhỏ hơn rồi thử lại."
    : "Câu này quá dài nên AI chưa trả lời xong. Hãy thử lại.");
  if (/user location is not supported|region (?:is )?not supported|unsupported (?:user )?location/i.test(text)) return failure(503, "AI_PROVIDER_REGION",
    "Nhà cung cấp AI chưa hỗ trợ vùng máy chủ hiện tại. Cần kiểm tra vị trí chạy của Worker.");
  if (/credit balance is too low|billing/i.test(text) || providerStatus === 402) return failure(503, "AI_BILLING", "Tài khoản AI đã hết tiền. Hãy nạp thêm rồi thử lại.");
  if (providerStatus === 401 || providerStatus === 403 || /API_KEY_(?:INVALID|EXPIRED)|UNAUTHENTICATED|api key (?:not valid|is invalid|has expired)/i.test(text)) return failure(503, "AI_AUTH_CONFIGURATION",
    "Khóa AI không dùng được. Hãy kiểm tra API key đang cấu hình.");
  if (providerStatus === 429) return failure(429, "AI_QUOTA", "AI đã hết hạn mức hoặc nhận quá nhiều yêu cầu. Hãy đợi một lúc rồi thử lại.");
  if (reason === "timeout" || providerStatus === 504 || /timeout|timed out|deadline/i.test(text)) return failure(502, "AI_TIMEOUT", operation === "extract"
    ? "AI xử lý quá thời gian. Hãy thử lại hoặc chọn phạm vi trang nhỏ hơn."
    : "AI xử lý quá thời gian. Hãy thử lại sau.");
  if (providerStatus === 404 || providerStatus === 400) return failure(502, "AI_MODEL_CONFIGURATION", "Model AI đang cấu hình không dùng được. Hãy kiểm tra hoặc bỏ biến AI_MODEL.");
  if (providerStatus >= 500) return failure(502, "AI_OVERLOADED", "Dịch vụ AI đang quá tải. Hãy thử lại sau ít phút.");
  return failure(502, "AI_INVALID_RESPONSE", operation === "extract" ? "AI chưa đọc được các trang này. Hãy thử lại." : "AI chưa trả về lời giải hợp lệ. Hãy thử lại.");
}
