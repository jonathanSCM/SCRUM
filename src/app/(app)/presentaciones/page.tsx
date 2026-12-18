import { prisma } from "@/lib/prisma";
import { requireWorkspace } from "@/lib/session";
import PresentationsView from "./PresentationsView";

export const metadata = { title: "Presentaciones" };

export default async function PresentationsPage() {
  const ws = await requireWorkspace();
  const [folders, projects] = await Promise.all([
    prisma.presFolder.findMany({
      where: { workspaceId: ws.workspaceId },
      orderBy: { createdAt: "asc" },
      select: { id: true, name: true, slug: true, active: true, projectId: true, files: { orderBy: { createdAt: "asc" }, select: { id: true, slug: true, shortCode: true, title: true, size: true, active: true, tags: true, previewTitle: true, previewDescription: true, previewUpdatedAt: true } } },
    }),
    prisma.project.findMany({ where: { workspaceId: ws.workspaceId, kind: "PROJECT" }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);
  return (
    <main className="mx-auto w-full max-w-5xl px-4 pb-16 pt-8 sm:px-6">
      <h1 className="font-display text-3xl font-extrabold tracking-tight text-ink">Presentaciones</h1>
      <p className="mb-6 text-sm text-ink-soft">
        Presentaciones y demos en HTML, por carpeta. Cada carpeta puede ir ligada a un proyecto, y cada archivo tiene etiquetas para encontrarlo. Cualquiera con el link la ve, sin iniciar sesión.
      </p>
      <PresentationsView folders={folders} publicHost={process.env.PRESENTATIONS_HOST ?? null} projects={projects} />
    </main>
  );
}
