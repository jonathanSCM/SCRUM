import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { apiUser } from "@/lib/session";
import { errorResponse } from "@/lib/api";
import { z } from "zod";
import { parseBody, readJson } from "@/lib/validation";

// Activar o desactivar todos los links de la carpeta.
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const auth = await apiUser({ workspace: true });
  if ("error" in auth) return auth.error;
  const parsed = parseBody(z.object({ active: z.boolean().optional(), projectId: z.string().nullable().optional() }).refine((v) => v.active !== undefined || v.projectId !== undefined), await readJson(req));
  if ("error" in parsed) return parsed.error;
  try {
    if (parsed.data.projectId) {
      const ok = await prisma.project.findFirst({ where: { id: parsed.data.projectId, workspaceId: auth.user.workspaceId!, kind: "PROJECT" }, select: { id: true } });
      if (!ok) return NextResponse.json({ error: "Proyecto no encontrado" }, { status: 400 });
    }
    const data = { ...(parsed.data.active !== undefined ? { active: parsed.data.active } : {}), ...(parsed.data.projectId !== undefined ? { projectId: parsed.data.projectId } : {}) };
    const n = await prisma.presFolder.updateMany({ where: { id, workspaceId: auth.user.workspaceId! }, data });
    if (n.count === 0) return NextResponse.json({ error: "No encontrado" }, { status: 404 });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}

// Borrar una carpeta con todas sus presentaciones.
export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const auth = await apiUser({ workspace: true });
  if ("error" in auth) return auth.error;
  try {
    const n = await prisma.presFolder.deleteMany({ where: { id, workspaceId: auth.user.workspaceId! } });
    if (n.count === 0) return NextResponse.json({ error: "No encontrado" }, { status: 404 });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
