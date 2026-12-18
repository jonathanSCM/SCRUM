import { prisma } from "@/lib/prisma";
import { publicPresentationResponse, publicPresentationSelect } from "@/lib/presPresentationResponse";

// Sirve una presentación pública. Solo se llega aquí desde el subdominio (ver middleware).
export async function GET(req: Request, { params }: { params: Promise<{ folder: string; file: string }> }) {
  const { folder, file } = await params;
  const row = await prisma.presFile.findFirst({
    where: { slug: file, folder: { slug: folder } },
    select: publicPresentationSelect,
  });
  return publicPresentationResponse(req, row);
}
