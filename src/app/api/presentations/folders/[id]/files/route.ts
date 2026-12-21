import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { apiUser } from "@/lib/session";
import { errorResponse } from "@/lib/api";
import { folderSizeAfter, newShortCode, slugify, titleFromFilename, uniqueSlug, validatePresentationFile } from "@/lib/presentations";
import { presentationUrl } from "@/lib/presentationPreview";
import { scheduleAutoPreview } from "@/lib/presRender";

const MAX_FILES_PER_UPLOAD = 20;

// Subir uno o varios HTML a una carpeta (campo "file", repetible).
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const auth = await apiUser({ workspace: true });
  if ("error" in auth) return auth.error;
  try {
    const folder = await prisma.presFolder.findFirst({ where: { id, workspaceId: auth.user.workspaceId! }, select: { id: true, slug: true } });
    if (!folder) return NextResponse.json({ error: "No encontrado" }, { status: 404 });
    const form = await req.formData().catch(() => null);
    const files = (form?.getAll("file") ?? []).filter((f): f is File => f instanceof File);
    if (files.length === 0) return NextResponse.json({ error: "Elige al menos un archivo" }, { status: 400 });
    if (files.length > MAX_FILES_PER_UPLOAD) return NextResponse.json({ error: `Máximo ${MAX_FILES_PER_UPLOAD} archivos por vez` }, { status: 400 });

    const used = await prisma.presFile.aggregate({ where: { folderId: id }, _sum: { size: true } });
    let total = used._sum.size ?? 0;
    const taken = new Set((await prisma.presFile.findMany({ where: { folderId: id }, select: { slug: true } })).map((f) => f.slug));
    const rows: Array<{ slug: string; shortCode: string; title: string; size: number; data: Buffer<ArrayBuffer>; folderId: string; uploadedById: string }> = [];
    for (const file of files) {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const problem = validatePresentationFile(file.name, file.size, bytes) ?? folderSizeAfter(total, bytes.byteLength);
      if (problem) return NextResponse.json({ error: `${file.name}: ${problem}` }, { status: 400 });
      total += bytes.byteLength;
      const slug = uniqueSlug(slugify(titleFromFilename(file.name), "presentacion"), taken);
      taken.add(slug);
      rows.push({ slug, shortCode: newShortCode(), title: titleFromFilename(file.name), size: bytes.byteLength, data: Buffer.from(bytes), folderId: id, uploadedById: auth.user.id });
    }
    const created = await prisma.$transaction(rows.map((row) => prisma.presFile.create({
      data: row, select: { id: true, slug: true, shortCode: true, title: true },
    })));
    created.forEach((file, i) => scheduleAutoPreview(file.id, rows[i].data));
    const published = created.map((file) => ({ ...file, url: presentationUrl(process.env.PRESENTATIONS_HOST, folder.slug, file.slug, file.shortCode) }));
    return NextResponse.json({ ok: true, added: published.length, files: published }, { status: 201 });
  } catch (e) {
    return errorResponse(e);
  }
}
