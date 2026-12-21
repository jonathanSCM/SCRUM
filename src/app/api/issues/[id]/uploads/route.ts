import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { apiUser } from "@/lib/session";
import { errorResponse, notFound } from "@/lib/api";
import { MAX_CHUNKED_UPLOAD_BYTES, UPLOAD_CHUNK_BYTES } from "@/lib/scrum/constants";

// Paso 1 de la subida por partes: indica nombre y tamaño. Devuelve el id de la subida y el tamaño de parte sugerido.
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const auth = await apiUser({ workspace: true });
  if ("error" in auth) return auth.error;
  try {
    const task = await prisma.task.findFirst({ where: { id, project: { workspaceId: auth.user.workspaceId! } }, select: { id: true } });
    if (!task) return notFound("Ticket no encontrado");
    const body = await req.json().catch(() => null);
    const size = Number(body?.size);
    if (!body?.filename || !Number.isInteger(size) || size <= 0) {
      return NextResponse.json({ error: "Indica filename y size (bytes)" }, { status: 400 });
    }
    if (size > MAX_CHUNKED_UPLOAD_BYTES) {
      return NextResponse.json({ error: `El archivo supera el máximo de ${MAX_CHUNKED_UPLOAD_BYTES / (1024 * 1024)} MB` }, { status: 400 });
    }
    const upload = await prisma.pendingUpload.create({
      data: {
        workspaceId: auth.user.workspaceId!,
        userId: auth.user.id,
        taskId: id,
        filename: String(body.filename).slice(0, 200) || "archivo",
        mimeType: String(body.mimeType || "application/octet-stream"),
        size,
      },
      select: { id: true },
    });
    return NextResponse.json({ uploadId: upload.id, chunkBytes: UPLOAD_CHUNK_BYTES, chunks: Math.ceil(size / UPLOAD_CHUNK_BYTES) }, { status: 201 });
  } catch (e) {
    return errorResponse(e);
  }
}
