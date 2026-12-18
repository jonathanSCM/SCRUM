import { prisma } from "@/lib/prisma";
import { getProjectOrNotFound } from "@/lib/projectData";
import PresentationsView from "@/app/(app)/presentaciones/PresentationsView";

export const metadata = { title: "Presentaciones" };

// Las presentaciones ligadas a este proyecto (las carpetas se crean ya ligadas).
export default async function ProjectPresentationsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const project = await getProjectOrNotFound(id);
  const folders = await prisma.presFolder.findMany({
    where: { projectId: id },
    orderBy: { createdAt: "asc" },
    select: { id: true, name: true, slug: true, active: true, projectId: true, files: { orderBy: { createdAt: "asc" }, select: { id: true, slug: true, shortCode: true, title: true, size: true, active: true, tags: true, previewTitle: true, previewDescription: true, previewUpdatedAt: true } } },
  });
  return (
    <div className="pt-6">
      <p className="mb-5 text-sm text-ink-soft">Presentaciones y demos de {project.name}. Las carpetas nuevas se crean ya ligadas a este proyecto.</p>
      <PresentationsView folders={folders} publicHost={process.env.PRESENTATIONS_HOST ?? null} projects={[{ id, name: project.name }]} lockedProjectId={id} />
    </div>
  );
}
