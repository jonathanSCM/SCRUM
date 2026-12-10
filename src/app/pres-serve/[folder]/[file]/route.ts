import { prisma } from "@/lib/prisma";
import { PRES_HEADERS } from "@/lib/presentations";

// Sirve una presentación pública. Solo se llega aquí desde el subdominio (ver middleware).
export async function GET(_req: Request, { params }: { params: Promise<{ folder: string; file: string }> }) {
  const { folder, file } = await params;
  const row = await prisma.presFile.findFirst({ where: { slug: file, folder: { slug: folder } }, select: { data: true } });
  if (!row) return new Response("No encontrado", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  return new Response(new Uint8Array(row.data), { headers: PRES_HEADERS });
}
