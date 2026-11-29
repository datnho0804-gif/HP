/**
 * POST /api/ai/extract-case — DeepSeek tóm tắt 1 lượt hỏi đáp thành bản nháp "ca hiện trường"
 * (triệu chứng, nguyên nhân, cách xử lý, thông số). Kỹ sư duyệt / sửa trên app rồi mới lưu vào Sổ tay tự học.
 * Bản APK (static export) không có route này: client tự gọi DeepSeek bằng key BYOK hoặc dùng bản nháp dự phòng.
 */
import { handleExtractCase } from "@/lib/ai/deepseek-server";
import { checkOptionalToken, preflight, readJsonBody } from "@/lib/api/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MAX_BODY = 128 * 1024;

export function OPTIONS(req: Request) {
  return preflight(req);
}

export async function POST(req: Request) {
  const denied = checkOptionalToken(req);
  if (denied) return denied;
  const body = await readJsonBody(req, MAX_BODY);
  if (!body.ok) return body.response;
  return handleExtractCase(req, body.data);
}
