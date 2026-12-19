import { prisma } from "@/lib/prisma";

// Lee un adjunto de tarea para usarlo como HTML o imagen de una presentación.
// Solo acepta adjuntos de proyectos del mismo espacio de trabajo. Los bytes no pasan por el cliente.
export async function attachmentForPresentation(attachmentId: unknown, workspaceId: string) {
  if (typeof attachmentId !== "string" || !attachmentId) return { error: "Indica attachmentId", status: 400 } as const;
  const att = await prisma.attachment.findFirst({
    where: { id: attachmentId, project: { workspaceId } },
    select: { filename: true, data: true },
  });
  if (!att) return { error: "Adjunto no encontrado", status: 404 } as const;
  return { filename: att.filename, bytes: new Uint8Array(att.data) } as const;
}

export function wantsAttachment(req: Request) {
  return (req.headers.get("content-type") ?? "").includes("application/json");
}
