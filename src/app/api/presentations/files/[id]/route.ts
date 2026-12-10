import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { apiUser } from "@/lib/session";
import { errorResponse } from "@/lib/api";
import { parseBody, readJson } from "@/lib/validation";
import { normalizeTags, tagsToString } from "@/lib/presentations";

// Activar o desactivar el link de una presentación (no borra nada).
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const auth = await apiUser({ workspace: true });
  if ("error" in auth) return auth.error;
  const parsed = parseBody(z.object({ active: z.boolean().optional(), tags: z.array(z.string().max(60)).max(20).optional() }).refine((v) => v.active !== undefined || v.tags !== undefined), await readJson(req));
  if ("error" in parsed) return parsed.error;
  try {
    const data = { ...(parsed.data.active !== undefined ? { active: parsed.data.active } : {}), ...(parsed.data.tags !== undefined ? { tags: tagsToString(normalizeTags(parsed.data.tags)) } : {}) };
    const n = await prisma.presFile.updateMany({ where: { id, folder: { workspaceId: auth.user.workspaceId! } }, data });
    if (n.count === 0) return NextResponse.json({ error: "No encontrado" }, { status: 404 });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const auth = await apiUser({ workspace: true });
  if ("error" in auth) return auth.error;
  try {
    const n = await prisma.presFile.deleteMany({ where: { id, folder: { workspaceId: auth.user.workspaceId! } } });
    if (n.count === 0) return NextResponse.json({ error: "No encontrado" }, { status: 404 });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
