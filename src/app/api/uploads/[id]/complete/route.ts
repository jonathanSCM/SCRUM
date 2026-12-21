import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { apiUser } from "@/lib/session";
import { errorResponse, notFound } from "@/lib/api";
import { logHistory } from "@/lib/history";
import { UPLOAD_CHUNK_BYTES } from "@/lib/scrum/constants";

// Paso 3: junta las partes y crea el adjunto en la tarea.
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const auth = await apiUser({ workspace: true });
  if ("error" in auth) return auth.error;
  try {
    const upload = await prisma.pendingUpload.findFirst({
      where: { id, workspaceId: auth.user.workspaceId!, userId: auth.user.id },
      include: { chunks: { orderBy: { index: "asc" }, select: { index: true, data: true } } },
    });
    if (!upload) return notFound("Subida no encontrada");
    const total = Math.ceil(upload.size / UPLOAD_CHUNK_BYTES);
    const missing = Array.from({ length: total }, (_, i) => i).filter((i) => !upload.chunks.some((c) => c.index === i));
    if (missing.length) {
      return NextResponse.json({ error: `Faltan partes: ${missing.join(", ")}` }, { status: 400 });
    }
    const bytes = new Uint8Array(upload.size);
    let offset = 0;
    for (const c of upload.chunks) {
      bytes.set(c.data, offset);
      offset += c.data.byteLength;
    }
    const task = await prisma.task.findUnique({ where: { id: upload.taskId }, select: { id: true, title: true, projectId: true } });
    if (!task) return notFound("Ticket no encontrado");
    const attachment = await prisma.$transaction(async (tx) => {
      const created = await tx.attachment.create({
        data: {
          taskId: task.id,
          projectId: task.projectId,
          filename: upload.filename,
          mimeType: upload.mimeType,
          size: upload.size,
          data: bytes,
          uploadedById: auth.user.id,
        },
        select: { id: true, filename: true, mimeType: true, size: true, createdAt: true },
      });
      await tx.pendingUpload.delete({ where: { id } });
      return created;
    });
    await logHistory({ projectId: task.projectId, taskId: task.id, taskTitle: task.title, field: "adjunto_subido", newValue: attachment.filename, actor: auth.user });
    return NextResponse.json(attachment, { status: 201 });
  } catch (e) {
    return errorResponse(e);
  }
}
