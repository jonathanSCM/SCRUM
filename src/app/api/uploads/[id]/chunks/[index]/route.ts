import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { apiUser } from "@/lib/session";
import { errorResponse, notFound } from "@/lib/api";
import { UPLOAD_CHUNK_BYTES } from "@/lib/scrum/constants";

// Paso 2: envía una parte (base64 en JSON). Volver a enviar la misma parte la reemplaza.
export async function PUT(req: Request, { params }: { params: Promise<{ id: string; index: string }> }) {
  const { id, index: rawIndex } = await params;
  const auth = await apiUser({ workspace: true });
  if ("error" in auth) return auth.error;
  try {
    const index = Number(rawIndex);
    const upload = await prisma.pendingUpload.findFirst({ where: { id, workspaceId: auth.user.workspaceId!, userId: auth.user.id }, select: { id: true, size: true } });
    if (!upload) return notFound("Subida no encontrada");
    const total = Math.ceil(upload.size / UPLOAD_CHUNK_BYTES);
    if (!Number.isInteger(index) || index < 0 || index >= total) {
      return NextResponse.json({ error: `La parte debe estar entre 0 y ${total - 1}` }, { status: 400 });
    }
    const body = await req.json().catch(() => null);
    if (typeof body?.base64 !== "string" || !body.base64) return NextResponse.json({ error: "Falta base64" }, { status: 400 });
    const data = Buffer.from(body.base64, "base64");
    const expected = index === total - 1 ? upload.size - UPLOAD_CHUNK_BYTES * index : UPLOAD_CHUNK_BYTES;
    if (data.byteLength !== expected) {
      return NextResponse.json({ error: `La parte ${index} debe pesar ${expected} bytes` }, { status: 400 });
    }
    await prisma.pendingUploadChunk.upsert({
      where: { uploadId_index: { uploadId: id, index } },
      create: { uploadId: id, index, data: new Uint8Array(data) },
      update: { data: new Uint8Array(data) },
    });
    return NextResponse.json({ ok: true, index, received: index });
  } catch (e) {
    return errorResponse(e);
  }
}
