import { databaseQuotaResponse } from "@/lib/database-errors";
import { requireAdmin } from "@/db/authz";
import { getGeminiApiKey, getGeminiBaseUrl } from "@/db/runtime";
import { GoogleGenAI } from "@google/genai";

export async function POST(request: Request) {
  try {
    await requireAdmin(request);
    const body = await request.json() as { content: string };

    if (!body.content || body.content.length < 50) {
      return Response.json({ error: "Nội dung tài liệu quá ngắn hoặc không hợp lệ." }, { status: 400 });
    }

    let apiKey: string;
    let baseUrl: string | undefined;
    try {
      apiKey = getGeminiApiKey();
      baseUrl = getGeminiBaseUrl();
    } catch (e) {
      return Response.json({ error: (e as Error).message }, { status: 500 });
    }

    const ai = new GoogleGenAI(baseUrl ? { apiKey, httpOptions: { baseUrl } } : { apiKey });

    const promptText = `Bạn là giáo viên biên soạn tài liệu ôn tập. Hãy đọc nội dung tài liệu sau và tạo ra tối đa 20 flashcard quan trọng nhất.

Nội dung tài liệu:
${body.content.substring(0, 30000)}

Hãy trả về CHÍNH XÁC theo định dạng JSON sau (không thêm bất kỳ text nào khác):
[{"front": "<khái niệm/từ khóa ngắn>", "back": "<định nghĩa/giải thích ngắn gọn>"}, ...]`;

    const response = await ai.models.generateContent({
      model: "gemini-flash-latest",
      contents: promptText,
    });

    const text = response.text?.trim() ?? "";
    if (!text) {
      return Response.json({ error: "AI không trả về kết quả." }, { status: 500 });
    }

    // Trích xuất JSON array từ response
    const jsonMatch = text.match(/\[[\s\S]*\]/);
    if (!jsonMatch) {
      console.error("AI response không phải JSON array:", text);
      return Response.json({ error: "AI trả về định dạng không hợp lệ." }, { status: 500 });
    }

    const flashcards = JSON.parse(jsonMatch[0]) as Array<{ front: string; back: string }>;

    if (!Array.isArray(flashcards) || flashcards.length === 0) {
      return Response.json({ error: "AI không tạo được flashcard từ nội dung này." }, { status: 500 });
    }

    return Response.json({ flashcards });
  } catch (error) {
    if (error instanceof Response) return error;
    const quotaResponse = databaseQuotaResponse(error);
    if (quotaResponse) return quotaResponse;
    console.error("AI flashcard error:", error);
    return Response.json({ error: "Lỗi kết nối AI: " + (error as Error).message }, { status: 500 });
  }
}
