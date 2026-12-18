"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/ui/Toaster";
import { api } from "@/lib/client";
import { PRES_FILE_MAX_BYTES, tagsFromString } from "@/lib/presentations";
import { presentationUrl } from "@/lib/presentationPreview";
import { PresentationPreviewEditor, type PreviewFields } from "@/components/PresentationPreviewEditor";

type PresFile = PreviewFields & { id: string; slug: string; shortCode: string | null; title: string; size: number; active: boolean; tags: string };
export type PresFolder = { id: string; name: string; slug: string; active: boolean; projectId: string | null; files: PresFile[] };
export type ProjectOption = { id: string; name: string };

function sizeLabel(bytes: number) {
  return bytes >= 1024 * 1024 ? `${(bytes / (1024 * 1024)).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

// Miniatura: la presentación real a tamaño de escritorio, reducida. Se carga solo al verse (lazy).
function Thumb({ src, title }: { src: string; title: string }) {
  const W = 1280;
  const H = 800;
  const w = 224;
  return (
    <div className="relative shrink-0 overflow-hidden rounded-md border border-line bg-white" style={{ width: w, height: (H * w) / W }}>
      <iframe title={`Miniatura de ${title}`} src={src} loading="lazy" sandbox="allow-scripts" tabIndex={-1} aria-hidden className="pointer-events-none absolute left-0 top-0 border-0" style={{ width: W, height: H, transform: `scale(${w / W})`, transformOrigin: "top left" }} />
    </div>
  );
}

export default function PresentationsView({ folders, publicHost, projects, lockedProjectId }: { folders: PresFolder[]; publicHost: string | null; projects: ProjectOption[]; lockedProjectId?: string }) {
  const router = useRouter();
  const toast = useToast();
  const [name, setName] = useState("");
  const [newProject, setNewProject] = useState(lockedProjectId ?? "");
  const [busy, setBusy] = useState(false);
  const [openIds, setOpenIds] = useState<string[]>(folders[0] ? [folders[0].id] : []);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [editorId, setEditorId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [projectFilter, setProjectFilter] = useState("");
  const [tagFilter, setTagFilter] = useState("");
  const [tagDrafts, setTagDrafts] = useState<Record<string, string>>({});
  const projectName = useMemo(() => new Map(projects.map((p) => [p.id, p.name])), [projects]);

  const allTags = useMemo(() => {
    const set = new Set<string>();
    for (const f of folders) for (const x of f.files) for (const t of tagsFromString(x.tags)) set.add(t);
    return [...set].sort((a, b) => a.localeCompare(b));
  }, [folders]);

  // Filtros: carpeta por proyecto; archivo por texto (nombre, carpeta o etiqueta) y etiqueta.
  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return folders
      .filter((f) => !projectFilter || (projectFilter === "none" ? !f.projectId : f.projectId === projectFilter))
      .map((f) => ({
        ...f,
        files: f.files.filter((x) => {
          if (tagFilter && !tagsFromString(x.tags).includes(tagFilter)) return false;
          if (!q) return true;
          return `${x.title} ${f.name} ${x.tags}`.toLowerCase().includes(q);
        }),
      }))
      .filter((f) => (!q && !tagFilter) || f.files.length > 0 || f.name.toLowerCase().includes(q));
  }, [folders, query, projectFilter, tagFilter]);

  const linkOf = (f: PresFolder, file: PresFile) => presentationUrl(publicHost, f.slug, file.slug, file.shortCode) ?? "";

  function toggleOpen(id: string) {
    setOpenIds((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]));
  }

  async function createFolder(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    const res = await api<{ folder: PresFolder }>("/api/presentations", "POST", { name: name.trim(), projectId: newProject || null });
    setBusy(false);
    if (!res.ok) return toast.error(res.error);
    setName("");
    setOpenIds((ids) => [...ids, res.data.folder.id]);
    router.refresh();
  }

  async function upload(folder: PresFolder, files: FileList | null, input: HTMLInputElement) {
    if (!files || files.length === 0) return;
    const form = new FormData();
    for (const f of Array.from(files)) form.append("file", f);
    setBusy(true);
    const res = await fetch(`/api/presentations/folders/${folder.id}/files`, { method: "POST", body: form });
    const json = await res.json().catch(() => ({}));
    setBusy(false);
    input.value = "";
    if (!res.ok) return toast.error(json.error ?? "No se pudo subir");
    toast.success(`${json.added} archivo${json.added === 1 ? "" : "s"} subido${json.added === 1 ? "" : "s"}`);
    router.refresh();
  }

  // Desactivar no borra: el link muestra «desactivado» hasta que se vuelva a activar.
  async function replaceFile(file: PresFile, files: FileList | null, input: HTMLInputElement) {
    const next = files?.[0];
    if (!next) return;
    const form = new FormData();
    form.append("file", next);
    setBusy(true);
    const res = await fetch(`/api/presentations/files/${file.id}/replace`, { method: "POST", body: form });
    const json = await res.json().catch(() => ({}));
    setBusy(false);
    input.value = "";
    if (!res.ok) return toast.error(json.error ?? "No se pudo reemplazar");
    toast.success("Presentación reemplazada. El enlace sigue igual.");
    router.refresh();
  }

  async function patch(url: string, body: object, ok: string) {
    const res = await api(url, "PATCH", body);
    if (!res.ok) return toast.error(res.error);
    if (ok) toast.success(ok);
    router.refresh();
  }

  async function saveTags(file: PresFile) {
    const draft = tagDrafts[file.id];
    if (draft === undefined) return;
    const tags = tagsFromString(draft.toLowerCase()).map((t) => t.trim()).filter(Boolean);
    // Se queda lo que se escribió (normalizado) mientras llega la respuesta: el campo no parpadea.
    setTagDrafts((d) => ({ ...d, [file.id]: tags.join(", ") }));
    if (tags.join(",") === file.tags) return;
    await patch(`/api/presentations/files/${file.id}`, { tags }, "");
  }

  async function removeFile(file: PresFile) {
    if (!confirm(`¿Borrar «${file.title}»? El link dejará de funcionar.`)) return;
    const res = await api(`/api/presentations/files/${file.id}`, "DELETE");
    if (!res.ok) return toast.error(res.error);
    router.refresh();
  }

  async function removeFolder(f: PresFolder) {
    if (!confirm(`¿Borrar la carpeta «${f.name}» con todas sus presentaciones? Los links dejarán de funcionar.`)) return;
    const res = await api(`/api/presentations/folders/${f.id}`, "DELETE");
    if (!res.ok) return toast.error(res.error);
    router.refresh();
  }

  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      toast.success("Link copiado");
    } catch {
      toast.error("No se pudo copiar; cópialo a mano");
    }
  }

  const hasFilters = !!(query || projectFilter || tagFilter);

  return (
    <div className="space-y-6">
      {!publicHost && (
        <p className="rounded-md border border-warn/40 bg-card-2 px-3 py-2 text-sm text-warn">
          Falta configurar el subdominio (variable PRESENTATIONS_HOST). Sin eso, los links y las miniaturas no se pueden mostrar, aunque sí puedes subir archivos.
        </p>
      )}

      <form onSubmit={createFolder} className="flex flex-wrap items-center gap-2">
        <input className="field max-w-xs" placeholder="Nueva carpeta (cliente o proyecto)…" value={name} onChange={(e) => setName(e.target.value)} aria-label="Nombre de la carpeta" maxLength={80} />
        {!lockedProjectId && (
          <select className="field-sm" value={newProject} onChange={(e) => setNewProject(e.target.value)} aria-label="Proyecto de la carpeta">
            <option value="">Sin proyecto</option>
            {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        )}
        <button className="btn-primary btn-sm" disabled={busy || !name.trim()}>Crear carpeta</button>
      </form>

      {folders.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <input className="field-sm w-56" placeholder="Buscar por nombre o etiqueta…" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Buscar presentaciones" />
          {!lockedProjectId && (
            <select className="field-sm" value={projectFilter} onChange={(e) => setProjectFilter(e.target.value)} aria-label="Filtrar por proyecto">
              <option value="">Todos los proyectos</option>
              <option value="none">Sin proyecto</option>
              {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          )}
          {allTags.length > 0 && (
            <select className="field-sm" value={tagFilter} onChange={(e) => setTagFilter(e.target.value)} aria-label="Filtrar por etiqueta">
              <option value="">Todas las etiquetas</option>
              {allTags.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          )}
          {hasFilters && <button className="btn-ghost btn-sm" onClick={() => { setQuery(""); setProjectFilter(""); setTagFilter(""); }}>Limpiar</button>}
          {hasFilters && <span className="text-xs text-ink-faint">{visible.reduce((n, f) => n + f.files.length, 0)} de {folders.reduce((n, f) => n + f.files.length, 0)} presentaciones</span>}
        </div>
      )}

      {folders.length === 0 && <p className="text-sm text-ink-faint">Todavía no hay carpetas. Crea la primera arriba.</p>}
      {folders.length > 0 && visible.length === 0 && <p className="text-sm text-ink-faint">Ninguna presentación coincide con los filtros.</p>}

      {visible.map((f) => {
        const open = openIds.includes(f.id) || hasFilters;
        const total = folders.find((x) => x.id === f.id)!.files.reduce((n, x) => n + x.size, 0);
        return (
          <section key={f.id} className="surface-card p-4">
            <div className="flex flex-wrap items-center gap-3">
              <button className="font-display text-lg font-extrabold text-ink" onClick={() => toggleOpen(f.id)} aria-expanded={open}>
                {open ? "▾" : "▸"} {f.name}
              </button>
              <span className="font-mono text-xs text-ink-faint">/{f.slug} · {folders.find((x) => x.id === f.id)!.files.length} archivo{folders.find((x) => x.id === f.id)!.files.length === 1 ? "" : "s"} · {sizeLabel(total)}</span>
              {f.projectId && projectName.get(f.projectId) && <span className="lozenge text-moss-ink">{projectName.get(f.projectId)}</span>}
              {!f.active && <span className="lozenge text-danger">Desactivada</span>}
              <span className="ml-auto flex flex-wrap items-center gap-3 text-xs">
                {!lockedProjectId && (
                  <select className="field-sm" value={f.projectId ?? ""} onChange={(e) => patch(`/api/presentations/folders/${f.id}`, { projectId: e.target.value || null }, "Proyecto actualizado")} aria-label={`Proyecto de ${f.name}`}>
                    <option value="">Sin proyecto</option>
                    {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select>
                )}
                <button className="text-ink-soft hover:text-ink" onClick={() => patch(`/api/presentations/folders/${f.id}`, { active: !f.active }, f.active ? "Links desactivados" : "Links activados")}>{f.active ? "Desactivar todos los links" : "Activar todos los links"}</button>
                <button className="text-ink-faint hover:text-danger" onClick={() => removeFolder(f)}>Borrar carpeta</button>
              </span>
            </div>

            {open && (
              <div className="mt-4 space-y-3">
                <label className="btn-ghost btn-sm inline-flex cursor-pointer">
                  + Subir HTML
                  <input type="file" accept=".html,.htm,text/html" multiple className="sr-only" disabled={busy} onChange={(e) => upload(f, e.target.files, e.currentTarget)} />
                </label>
                <span className="ml-2 text-xs text-ink-faint">Máx. {PRES_FILE_MAX_BYTES / (1024 * 1024)} MB por archivo</span>

                {f.files.length === 0 && <p className="text-sm text-ink-faint">{hasFilters ? "Sin coincidencias en esta carpeta." : "Esta carpeta está vacía."}</p>}
                <ul className="divide-y divide-line">
                  {f.files.map((file) => {
                    const link = linkOf(f, file);
                    const previewing = previewId === file.id;
                    const off = !file.active || !f.active;
                    const tags = tagsFromString(file.tags);
                    return (
                      <li key={file.id} className="flex flex-wrap gap-4 py-3">
                        {link && !off ? <Thumb src={link} title={file.title} /> : <div className="flex h-[126px] w-56 shrink-0 items-center justify-center rounded-md border border-dashed border-line-strong text-xs text-ink-faint">Sin vista</div>}
                        <div className="min-w-0 flex-1 space-y-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className={off ? "font-semibold text-ink-faint line-through" : "font-semibold text-ink"}>{file.title}</span>
                            <span className="text-xs text-ink-faint">{sizeLabel(file.size)}</span>
                            {off && <span className="lozenge text-danger">Desactivado</span>}
                          </div>
                          <input
                            className="field-sm w-full max-w-md"
                            placeholder="Etiquetas separadas por coma (cliente, 2026, demo)"
                            aria-label={`Etiquetas de ${file.title}`}
                            value={tagDrafts[file.id] ?? tags.join(", ")}
                            onChange={(e) => setTagDrafts((d) => ({ ...d, [file.id]: e.target.value }))}
                            onBlur={() => saveTags(file)}
                            onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
                          />
                          <div className="flex flex-wrap items-center gap-3 text-xs">
                            {link && !off && <a href={link} target="_blank" rel="noreferrer" className="font-semibold text-rust hover:underline">Abrir</a>}
                            {link && !off && <button className="text-ink-soft hover:text-ink" onClick={() => copy(link)}>Copiar link</button>}
                            {link && !off && <button className="text-ink-soft hover:text-ink" aria-expanded={previewing} onClick={() => setPreviewId(previewing ? null : file.id)}>{previewing ? "Ocultar vista previa" : "Vista previa"}</button>}
                            <button className="text-ink-soft hover:text-ink" aria-expanded={editorId === file.id} onClick={() => setEditorId(editorId === file.id ? null : file.id)}>Configurar vista al compartir</button>
                            <button className="text-ink-soft hover:text-ink" disabled={!f.active} onClick={() => patch(`/api/presentations/files/${file.id}`, { active: !file.active }, file.active ? "Link desactivado" : "Link activado")}>{file.active ? "Desactivar link" : "Activar link"}</button>
                            <label className="cursor-pointer text-ink-soft hover:text-ink">
                              Reemplazar
                              <input type="file" accept=".html,.htm,text/html" className="sr-only" disabled={busy} onChange={(e) => replaceFile(file, e.target.files, e.currentTarget)} />
                            </label>
                            <button className="text-ink-faint hover:text-danger" onClick={() => removeFile(file)}>Borrar</button>
                          </div>
                          {previewing && link && !off && <iframe title={`Vista previa de ${file.title}`} src={link} sandbox="allow-scripts allow-popups" className="h-[420px] w-full rounded-md border border-line bg-white" />}
                          {editorId === file.id && <PresentationPreviewEditor file={file} link={link} onDone={() => { setEditorId(null); router.refresh(); }} />}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}
