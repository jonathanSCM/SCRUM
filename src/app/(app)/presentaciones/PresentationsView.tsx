"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/ui/Toaster";
import { api } from "@/lib/client";
import { PRES_FILE_MAX_BYTES } from "@/lib/presentations";

type PresFile = { id: string; slug: string; title: string; size: number };
type Folder = { id: string; name: string; slug: string; files: PresFile[] };

function sizeLabel(bytes: number) {
  return bytes >= 1024 * 1024 ? `${(bytes / (1024 * 1024)).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export default function PresentationsView({ folders, publicHost }: { folders: Folder[]; publicHost: string | null }) {
  const router = useRouter();
  const toast = useToast();
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [openId, setOpenId] = useState<string | null>(folders[0]?.id ?? null);
  const fileInput = useRef<HTMLInputElement>(null);

  // Enlace público de un archivo: subdominio de presentaciones + /carpeta/archivo.
  const linkOf = (f: Folder, file: PresFile) => (publicHost ? `https://${publicHost}/${f.slug}/${file.slug}` : "");

  async function createFolder(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    const res = await api<{ folder: Folder }>("/api/presentations", "POST", { name: name.trim() });
    setBusy(false);
    if (!res.ok) return toast.error(res.error);
    setName("");
    setOpenId(res.data.folder.id);
    router.refresh();
  }

  async function upload(folder: Folder, files: FileList | null) {
    if (!files || files.length === 0) return;
    const form = new FormData();
    for (const f of Array.from(files)) form.append("file", f);
    setBusy(true);
    const res = await fetch(`/api/presentations/folders/${folder.id}/files`, { method: "POST", body: form });
    const json = await res.json().catch(() => ({}));
    setBusy(false);
    if (fileInput.current) fileInput.current.value = "";
    if (!res.ok) return toast.error(json.error ?? "No se pudo subir");
    toast.success(`${json.added} archivo${json.added === 1 ? "" : "s"} subido${json.added === 1 ? "" : "s"}`);
    router.refresh();
  }

  async function removeFile(file: PresFile) {
    if (!confirm(`¿Borrar «${file.title}»? El link dejará de funcionar.`)) return;
    const res = await api(`/api/presentations/files/${file.id}`, "DELETE");
    if (!res.ok) return toast.error(res.error);
    router.refresh();
  }

  async function removeFolder(f: Folder) {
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

  return (
    <div className="space-y-6">
      {!publicHost && (
        <p className="rounded-md border border-warn/40 bg-card-2 px-3 py-2 text-sm text-warn">
          Falta configurar el subdominio (variable PRESENTATIONS_HOST). Sin eso, los links no se pueden mostrar, aunque sí puedes subir archivos.
        </p>
      )}

      <form onSubmit={createFolder} className="flex flex-wrap items-center gap-2">
        <input className="field max-w-xs" placeholder="Nueva carpeta (cliente o proyecto)…" value={name} onChange={(e) => setName(e.target.value)} aria-label="Nombre de la carpeta" maxLength={80} />
        <button className="btn-primary btn-sm" disabled={busy || !name.trim()}>Crear carpeta</button>
      </form>

      {folders.length === 0 && <p className="text-sm text-ink-faint">Todavía no hay carpetas. Crea la primera arriba.</p>}

      {folders.map((f) => {
        const open = openId === f.id;
        const total = f.files.reduce((n, x) => n + x.size, 0);
        return (
          <section key={f.id} className="surface-card p-4">
            <div className="flex flex-wrap items-center gap-3">
              <button className="font-display text-lg font-extrabold text-ink" onClick={() => setOpenId(open ? null : f.id)} aria-expanded={open}>
                {open ? "▾" : "▸"} {f.name}
              </button>
              <span className="font-mono text-xs text-ink-faint">/{f.slug} · {f.files.length} archivo{f.files.length === 1 ? "" : "s"} · {sizeLabel(total)}</span>
              <button className="ml-auto text-xs text-ink-faint hover:text-danger" onClick={() => removeFolder(f)}>Borrar carpeta</button>
            </div>

            {open && (
              <div className="mt-4 space-y-3">
                <label className="btn-ghost btn-sm inline-flex cursor-pointer">
                  + Subir HTML
                  <input ref={fileInput} type="file" accept=".html,.htm,text/html" multiple className="sr-only" disabled={busy} onChange={(e) => upload(f, e.target.files)} />
                </label>
                <span className="ml-2 text-xs text-ink-faint">Máx. {PRES_FILE_MAX_BYTES / (1024 * 1024)} MB por archivo</span>

                {f.files.length === 0 && <p className="text-sm text-ink-faint">Esta carpeta está vacía.</p>}
                <ul className="divide-y divide-line">
                  {f.files.map((file) => {
                    const link = linkOf(f, file);
                    return (
                      <li key={file.id} className="flex flex-wrap items-center gap-2 py-2">
                        <span className="font-semibold text-ink">{file.title}</span>
                        <span className="text-xs text-ink-faint">{sizeLabel(file.size)}</span>
                        <span className="ml-auto flex items-center gap-3 text-xs">
                          {link && (
                            <>
                              <a href={link} target="_blank" rel="noreferrer" className="font-semibold text-rust hover:underline">Abrir</a>
                              <button className="text-ink-soft hover:text-ink" onClick={() => copy(link)}>Copiar link</button>
                            </>
                          )}
                          <button className="text-ink-faint hover:text-danger" onClick={() => removeFile(file)}>Borrar</button>
                        </span>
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
