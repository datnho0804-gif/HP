import { z } from "zod";
import { apiError, checkOptionalToken, json, preflight, readJsonBody } from "@/lib/api/http";
import { DEFAULT_HP_FOLDER_ID, buildOfflineKnowledgeSync } from "@/lib/drive-sync";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SyncSchema = z.object({
  folderId: z.string().max(160).optional(),
});

export function OPTIONS(req: Request) {
  return preflight(req);
}

export async function GET(req: Request) {
  const denied = checkOptionalToken(req);
  if (denied) return denied;
  const folderId = process.env.GOOGLE_DRIVE_FOLDER_ID?.trim() || DEFAULT_HP_FOLDER_ID;
  return json(req, buildOfflineKnowledgeSync(folderId));
}

export async function POST(req: Request) {
  const denied = checkOptionalToken(req);
  if (denied) return denied;

  const body = await readJsonBody(req, 32 * 1024);
  if (!body.ok) return body.response;

  const parsed = SyncSchema.safeParse(body.data ?? {});
  if (!parsed.success) {
    return apiError(req, 400, "BAD_REQUEST", "Tham số folderId không hợp lệ.");
  }

  const folderId = parsed.data.folderId?.trim() || process.env.GOOGLE_DRIVE_FOLDER_ID?.trim() || DEFAULT_HP_FOLDER_ID;
  const payload = buildOfflineKnowledgeSync(folderId);
  return json(req, payload);
}
