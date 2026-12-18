"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/client";
import { useToast } from "@/components/ui/Toaster";

export type PreviewFields = { previewTitle?: string | null; previewDescription?: string | null; previewUpdatedAt?: string | Date | null };

export function PresentationPreviewEditor({ file, link, onDone }: {
  file: PreviewFields & { id: string; title: string }; link: string; onDone: () => void;
}) {
  const toast = useToast();
  const [title, setTitle] = useState(file.previewTitle ?? "");
  const [description, setDescription] = useState(file.previewDescription ?? "");
  const [image, setImage] = useState<File | null>(null);
  const [localUrl, setLocalUrl] = useState<string | null>(null);
  const [reset, setReset] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!image) { setLocalUrl(null); return; }
    const url = URL.createObjectURL(image);
    setLocalUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [image]);
  const currentImage = localUrl ?? (link ? `${link}?preview=${reset ? "default" : "image"}&v=${file.previewUpdatedAt ? new Date(file.previewUpdatedAt).getTime() : 0}` : "");

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      if (image) {
        const form = new FormData();
        form.append("file", image);
        const res = await fetch(`/api/presentations/files/${file.id}/preview`, { method: "POST", body: form });
        const result = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(result.error ?? "No se pudo guardar la imagen");
        setImage(null);
        setReset(false);
      }
      const result = await api(`/api/presentations/files/${file.id}`, "PATCH", {
        previewTitle: title.trim() || null, previewDescription: description.trim() || null,
        ...(reset ? { resetPreviewImage: true } : {}),
      });
      if (!result.ok) throw new Error(result.error);
      toast.success("Vista previa guardada");
      onDone();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "No se pudo guardar");
    } finally { setBusy(false); }
  }

  return (
    <form onSubmit={save} className="mt-3 space-y-3 rounded-md border border-line bg-card-2 p-4">
      <h3 className="font-semibold text-ink">Vista previa al compartir</h3>
      <label className="block text-sm text-ink-soft">Título
        <input className="field-sm mt-1 w-full" value={title} maxLength={120} placeholder={file.title} onChange={(e) => setTitle(e.target.value)} />
      </label>
      <label className="block text-sm text-ink-soft">Descripción
        <textarea className="field-sm mt-1 w-full" value={description} maxLength={300} placeholder={`Presentación: ${file.title}`} onChange={(e) => setDescription(e.target.value)} />
      </label>
      <label className="block text-sm text-ink-soft">Imagen PNG, JPG o WebP, hasta 5 MB
        <input type="file" accept="image/png,image/jpeg,image/webp" className="mt-1 block text-sm" onChange={(e) => {
          const next = e.target.files?.[0] ?? null;
          if (next && next.size > 5 * 1024 * 1024) { toast.error("La imagen supera 5 MB"); e.target.value = ""; return; }
          setImage(next); setReset(false);
        }} />
      </label>
      <button type="button" className="text-sm text-ink-soft hover:text-ink" onClick={(e) => {
        setImage(null); setReset(true);
        const form = e.currentTarget.form;
        const input = form?.querySelector<HTMLInputElement>('input[type="file"]');
        if (input) input.value = "";
      }}>Usar imagen de SCRUM</button>
      <div className="max-w-md overflow-hidden rounded-md border border-line bg-card">
        {currentImage && <img src={currentImage} alt="Vista previa de la imagen compartida" className="aspect-[1200/630] w-full object-cover" />}
        <div className="space-y-1 p-3">
          <p className="font-semibold text-ink">{title || file.title}</p>
          <p className="text-sm text-ink-soft">{description || `Presentación: ${file.title}`}</p>
        </div>
      </div>
      <div className="flex gap-2">
        <button className="btn-primary btn-sm" disabled={busy}>Guardar</button>
        <button type="button" className="btn-ghost btn-sm" onClick={onDone} disabled={busy}>Cerrar</button>
      </div>
    </form>
  );
}
