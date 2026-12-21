import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { apiUser } from "@/lib/session";
import { errorResponse } from "@/lib/api";
import { folderSizeAfter, validatePresentationFile } from "@/lib/presentations";
import { attachmentForPresentation, wantsAttachment } from "@/lib/presAttachment";
import { scheduleAutoPreview } from "@/lib/presRender";

// Reemplaza el contenido de una presentación (campo "file"). Conserva el enlace largo y el corto,
// el nombre interno, las etiquetas y si está activa. Solo cambia los bytes.
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const auth = await apiUser({ workspace: true });
  if ("error" in auth) return auth.error;
  try {
    const current = await prisma.presFile.findFirst({
      where: { id, folder: { workspaceId: auth.user.workspaceId! } },
      select: { id: true, size: true, folderId: true },
    });
    if (!current) return NextResponse.json({ error: "No encontrado" }, { status: 404 });
    let name: string;
    let bytes: Uint8Array;
    if (wantsAttachment(req)) {
      // Usa un adjunto ya subido a una tarea: el archivo no viaja por el cliente.
      const body = await req.json().catch(() => null);
      const att = await attachmentForPresentation(body?.attachmentId, auth.user.workspaceId!);
      if ("error" in att) return NextResponse.json({ error: att.error }, { status: att.status });
      name = att.filename;
      bytes = att.bytes;
    } else {
      const form = await req.formData().catch(() => null);
      const file = form?.get("file");
      if (!(file instanceof File)) return NextResponse.json({ error: "Elige un archivo" }, { status: 400 });
      name = file.name;
      bytes = new Uint8Array(await file.arrayBuffer());
    }
    const problem = validatePresentationFile(name, bytes.byteLength, bytes);
    if (problem) return NextResponse.json({ error: problem }, { status: 400 });
    // El límite de carpeta cuenta sin el archivo que se reemplaza.
    const used = await prisma.presFile.aggregate({ where: { folderId: current.folderId }, _sum: { size: true } });
    const others = (used._sum.size ?? 0) - current.size;
    const over = folderSizeAfter(others, bytes.byteLength);
    if (over) return NextResponse.json({ error: over }, { status: 400 });
    await prisma.presFile.update({ where: { id }, data: { data: Buffer.from(bytes), size: bytes.byteLength } });
    scheduleAutoPreview(id, bytes);
    return NextResponse.json({ ok: true, size: bytes.byteLength });
  } catch (e) {
    return errorResponse(e);
  }
}
