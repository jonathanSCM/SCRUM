import { prisma } from "@/lib/prisma";
import { publicPresentationResponse, publicPresentationSelect } from "@/lib/presPresentationResponse";
import { SHORT_CODE_RE } from "@/lib/presentations";

// Enlace corto (/s/{código} en el subdominio). Solo se llega aquí desde el subdominio (ver middleware).
export async function GET(req: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  if (!SHORT_CODE_RE.test(code)) return publicPresentationResponse(req, null);
  const row = await prisma.presFile.findUnique({
    where: { shortCode: code },
    select: publicPresentationSelect,
  });
  return publicPresentationResponse(req, row);
}
