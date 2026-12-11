import { prisma } from "@/lib/prisma";
import { presResponse } from "@/lib/presServe";
import { SHORT_CODE_RE } from "@/lib/presentations";

// Enlace corto (/s/{código} en el subdominio). Solo se llega aquí desde el subdominio (ver middleware).
export async function GET(_req: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  if (!SHORT_CODE_RE.test(code)) return presResponse(null);
  const row = await prisma.presFile.findUnique({
    where: { shortCode: code },
    select: { data: true, active: true, folder: { select: { active: true } } },
  });
  return presResponse(row);
}
