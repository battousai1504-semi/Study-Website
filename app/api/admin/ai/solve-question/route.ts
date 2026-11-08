import { requireAdmin } from "@/db/authz";
import { getGeminiApiKey, getGeminiBaseUrl } from "@/db/runtime";
import { GoogleGenAI } from "@google/genai";

export async function POST(request: Request) {
  try {
    await requireAdmin(request);
    const body = await request.json() as { prompt: string; options: string[] };

    if (!body.prompt || !Array.isArray(body.options) || body.options.length === 0) {
      return Response.json({ error: "Dữ liệu câu hỏi không hợp lệ." }, { status: 400 });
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

    const optionsText = body.options.map((opt, i) => `${String.fromCharCode(65 + i)}: ${opt}`).join("\n");
    const promptText = `Bạn là chuyên gia giáo dục. Hãy giải câu hỏi trắc nghiệm sau:

Câu hỏi: ${body.prompt}

Các lựa chọn:
${optionsText}

Hãy trả lời CHÍNH XÁC theo định dạng JSON sau (không thêm bất kỳ text nào khác):
{"correctIndices": [<danh sách các số từ 0 đến ${body.options.length - 1} tương ứng với các đáp án đúng>], "explanation": "<giải thích ngắn gọn tại sao đây là đáp án đúng, dưới 80 chữ>"}`;

    const response = await ai.models.generateContent({
      model: "gemini-flash-latest",
      contents: promptText,
    });

    const text = response.text?.trim() ?? "";
    if (!text) {
      return Response.json({ error: "AI không trả về kết quả." }, { status: 500 });
    }

    // Trích xuất JSON từ response (đề phòng AI thêm markdown code block)
    const jsonMatch = text.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      console.error("AI response không phải JSON:", text);
      return Response.json({ error: "AI trả về định dạng không hợp lệ." }, { status: 500 });
    }

    let result: any;
    try {
      result = JSON.parse(jsonMatch[0]);
    } catch (e) {
      return Response.json({ error: "AI trả về JSON không hợp lệ." }, { status: 500 });
    }

    const correctIndices = Array.isArray(result.correctIndices) ? result.correctIndices.map(Number) : [];
    if (correctIndices.length === 0 || correctIndices.some((i: number) => isNaN(i) || i < 0 || i >= body.options.length)) {
      return Response.json({ error: "AI trả về chỉ số đáp án không hợp lệ." }, { status: 500 });
    }

    return Response.json({
      correctIndices,
      explanation: result.explanation ?? "",
    });
  } catch (error) {
    if (error instanceof Response) return error;
    console.error("AI solve error:", error);
    return Response.json({ error: "Lỗi kết nối AI: " + (error as Error).message }, { status: 500 });
  }
}
