// Classify provider failures without returning or logging their raw messages:
// SDK errors may include credentials, request URLs or source document content.
export function aiProviderFailure(error: unknown, operation: "solve" | "extract") {
  const providerStatus = error && typeof error === "object" && "status" in error ? Number(error.status) : 0;
  const text = error instanceof Error ? error.message : "";
  if (/user location is not supported|region (?:is )?not supported|unsupported (?:user )?location/i.test(text)) return {
    providerStatus, status: 503, code: "AI_PROVIDER_REGION",
    error: "Gemini chưa hỗ trợ vùng máy chủ hiện tại. Cần kiểm tra vị trí chạy của Worker; dữ liệu và đáp án hiện tại được giữ nguyên.",
  };
  const authenticationFailed = providerStatus === 401 || providerStatus === 403
    || /API_KEY_(?:INVALID|EXPIRED)|UNAUTHENTICATED|api key (?:not valid|is invalid|has expired)/i.test(text);
  if (authenticationFailed) return {
    providerStatus, status: 503, code: "AI_AUTH_CONFIGURATION",
    error: "AI chưa xác thực được với nhà cung cấp. Cần kiểm tra API key và endpoint trên Worker production; dữ liệu hiện tại được giữ nguyên.",
  };
  if (providerStatus === 429) return {
    providerStatus, status: 429, code: "AI_QUOTA",
    error: "Gemini đã hết hạn mức hoặc giới hạn tốc độ. Kiểm tra quota/billing rồi thử lại; dữ liệu hiện tại được giữ nguyên.",
  };
  if (providerStatus === 504 || /timeout|timed out|deadline/i.test(text)) return {
    providerStatus, status: 502, code: "AI_TIMEOUT",
    error: operation === "extract"
      ? "Gemini xử lý quá thời gian. Hãy thử phạm vi trang nhỏ hơn, thử lại hoặc lưu nháp để duyệt thủ công."
      : "Gemini xử lý quá thời gian. Đáp án hiện tại được giữ nguyên; hãy thử lại sau.",
  };
  if (providerStatus === 404 || providerStatus === 400) return {
    providerStatus, status: 502, code: "AI_MODEL_CONFIGURATION",
    error: operation === "extract"
      ? "Model hoặc cấu hình Gemini chưa được hỗ trợ. Kiểm tra GEMINI_IMPORT_MODEL trên Worker."
      : "Model hoặc cấu hình Gemini chưa được hỗ trợ. Kiểm tra GEMINI_SOLVE_MODEL / GEMINI_SOLVE_FALLBACK_MODEL trên Worker.",
  };
  return {
    providerStatus, status: 502, code: "AI_INVALID_RESPONSE",
    error: operation === "extract"
      ? "AI chưa xử lý được đợt trang này. Hãy thử lại hoặc lưu nháp để duyệt thủ công."
      : "AI chưa trả về lời giải hợp lệ. Đáp án hiện tại được giữ nguyên; bạn có thể thử lại.",
  };
}
