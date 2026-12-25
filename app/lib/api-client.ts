// Shared API utilities for StudyFlow client

export class ApiError extends Error {
  constructor(message: string, public status: number, public code?: string, public retryAfter?: number) {
    super(message);
    this.name = "ApiError";
  }
}

export async function authenticatedFetch(url: string, init?: RequestInit) {
  let response: Response;
  try { response = await globalThis.fetch(url, init); }
  catch (caught) {
    if (init?.signal?.aborted) throw caught;
    throw new ApiError("Chưa kết nối được. Hãy kiểm tra mạng rồi thử lại.", 0, "NETWORK");
  }
  if (response.status === 401 && !url.startsWith("/api/auth/") && typeof window !== "undefined") window.dispatchEvent(new CustomEvent("studyflow:session-expired"));
  return response;
}

export async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await authenticatedFetch(url, init);
  const payload = (await response.json().catch(() => ({}))) as T & { error?: string; code?: string };
  if (!response.ok) throw new ApiError(payload.error ?? "Đã có lỗi xảy ra.", response.status, payload.code, Number(response.headers.get("retry-after")) || undefined);
  return payload;
}

export function formatBytes(bytes: number): string {
  return bytes >= 1_000_000
    ? `${(bytes / 1_000_000).toFixed(1)} MB`
    : `${Math.ceil(bytes / 1000)} KB`;
}

export async function fileToBase64(file: File): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let binary = "";
  const chunkSize = 32_768;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
  }
  return btoa(binary);
}
