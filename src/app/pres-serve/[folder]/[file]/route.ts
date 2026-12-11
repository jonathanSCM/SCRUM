import { prisma } from "@/lib/prisma";
import { presResponse } from "@/lib/presServe";

// Sirve una presentación pública. Solo se llega aquí desde el subdominio (ver middleware).
export async function GET(_req: Request, { params }: { params: Promise<{ folder: string; file: string }> }) {
  const { folder, file } = await params;
  const row = await prisma.presFile.findFirst({
    where: { slug: file, folder: { slug: folder } },
    select: { data: true, active: true, folder: { select: { active: true } } },
  });
  return presResponse(row);
}
