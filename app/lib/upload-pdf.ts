import { api, fileToBase64 } from "@/app/lib/api-client";
import { MAX_PDF_BYTES } from "@/lib/limits";

/** Check before sending, so a wrong or oversized file is refused at once instead of after a long upload. */
export function pdfProblem(file: Pick<File, "name" | "type" | "size"> | null): string {
  if (!file) return "Hãy chọn một tệp PDF.";
  if (file.type !== "application/pdf" && !/\.pdf$/i.test(file.name)) return "Chỉ nhận tệp PDF.";
  if (!file.size) return "Tệp này đang trống.";
  return file.size > MAX_PDF_BYTES ? `Tệp nặng ${Math.ceil(file.size / 1048576)} MB, vượt giới hạn 20 MB.` : "";
}

export async function uploadPdf(courseId: number, file: File, isVisibleToLearners = true) {
  const problem = pdfProblem(file);
  if (problem) throw new Error(problem);
  return api<{ id: string }>("/api/upload", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ courseId, name: file.name, contentType: "application/pdf", base64: await fileToBase64(file), isVisibleToLearners }),
  });
}
