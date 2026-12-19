import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { apiUser } from "@/lib/session";
import { errorResponse } from "@/lib/api";
import { parseBody, readJson } from "@/lib/validation";
import { normalizeTags, tagsToString } from "@/lib/presentations";
import { presentationUrl, previewImageUrl } from "@/lib/presentationPreview";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const auth = await apiUser({ workspace: true });
  if ("error" in auth) return auth.error;
  try {
    const file = await prisma.presFile.findFirst({
      where: { id, folder: { workspaceId: auth.user.workspaceId! } },
      select: { id: true, title: true, slug: true, shortCode: true, size: true, active: true, tags: true, createdAt: true, previewTitle: true, previewDescription: true, previewUpdatedAt: true, folder: { select: { id: true, slug: true, active: true, projectId: true } } },
    });
    if (!file) return NextResponse.json({ error: "No encontrado" }, { status: 404 });
    const url = presentationUrl(process.env.PRESENTATIONS_HOST, file.folder.slug, file.slug, file.shortCode);
    return NextResponse.json({ ...file, url, previewImageUrl: url ? previewImageUrl(url, file.previewUpdatedAt) : null }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return errorResponse(e);
  }
}

// Activar o desactivar el link de una presentación (no borra nada).
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const auth = await apiUser({ workspace: true });
  if ("error" in auth) return auth.error;
  const parsed = parseBody(z.object({
    active: z.boolean().optional(), tags: z.array(z.string().max(60)).max(20).optional(),
    previewTitle: z.string().trim().max(120).nullable().optional(),
    previewDescription: z.string().trim().max(300).nullable().optional(),
    resetPreviewImage: z.boolean().optional(),
  }).refine((v) => Object.values(v).some((x) => x !== undefined)), await readJson(req));
  if ("error" in parsed) return parsed.error;
  // Con token IA no se puede activar ni desactivar un link (solo la sesión del navegador).
  const viaToken = /^bearer\s/i.test(req.headers.get("authorization") ?? "");
  if (viaToken && parsed.data.active !== undefined) return NextResponse.json({ error: "Activar o desactivar un link solo se puede desde el Scrum." }, { status: 403 });
  try {
    const data = {
      ...(parsed.data.active !== undefined ? { active: parsed.data.active } : {}),
      ...(parsed.data.tags !== undefined ? { tags: tagsToString(normalizeTags(parsed.data.tags)) } : {}),
      ...(parsed.data.previewTitle !== undefined ? { previewTitle: parsed.data.previewTitle || null } : {}),
      ...(parsed.data.previewDescription !== undefined ? { previewDescription: parsed.data.previewDescription || null } : {}),
      ...(parsed.data.resetPreviewImage ? { previewImage: null, previewUpdatedAt: new Date() } : {}),
    };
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
