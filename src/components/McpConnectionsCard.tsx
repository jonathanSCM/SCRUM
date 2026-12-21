"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/client";
import { timeAgo } from "@/lib/ui";
import { useToast } from "@/components/ui/Toaster";
import { useConfirm } from "@/components/ConfirmDialog";
import { TOOLS } from "@/lib/mcp";

type Connection = { id: string; name: string; createdAt: string; lastUsedAt: string | null };

// Conectores MCP: se conectan por OAuth (el asistente pide iniciar sesión y aprobar). Separado de los tokens IA.
export default function McpConnectionsCard() {
  const toast = useToast();
  const confirm = useConfirm();
  const [origin, setOrigin] = useState("");
  const [items, setItems] = useState<Connection[] | null>(null);
  const [showTools, setShowTools] = useState(false);
  useEffect(() => setOrigin(window.location.origin), []);

  async function load() {
    const res = await api<{ connections: Connection[] }>("/api/mcp/connections");
    if (res.ok) setItems(res.data.connections);
  }
  useEffect(() => { void load(); }, []);

  async function revoke(c: Connection) {
    if (!(await confirm(`¿Desconectar «${c.name}»? El asistente deja de tener acceso de inmediato.`, { confirmLabel: "Desconectar", danger: true }))) return;
    const res = await api(`/api/tokens/${c.id}`, "DELETE");
    if (!res.ok) return toast.error(res.error);
    toast.success("Conexión eliminada");
    void load();
  }

  const url = `${origin}/api/mcp`;
  return (
    <section className="space-y-4 rounded-lg border border-line bg-card p-5">
      <h2 className="font-display text-lg font-extrabold text-ink">Conectores MCP</h2>
      <p className="text-sm text-ink-soft">
        Conecta un asistente al Scrum para leer y editar proyectos y tickets con tus mismos permisos. No puede borrar nada.
      </p>
      <div className="space-y-2 rounded-md border border-line bg-card-2 p-3">
        <p className="text-sm font-semibold text-ink">Cómo conectarlo</p>
        <ol className="list-decimal space-y-1 pl-5 text-sm text-ink-soft">
          <li>En tu asistente, agrega un conector o servidor MCP personalizado y pega esta URL:</li>
        </ol>
        <div className="flex flex-wrap items-center gap-2">
          <code className="break-all rounded-md border border-line bg-card px-2 py-1 font-mono text-xs text-ink">{url}</code>
          <button className="btn-ghost btn-sm" onClick={async () => { try { await navigator.clipboard.writeText(url); toast.success("URL copiada"); } catch { toast.error("No se pudo copiar"); } }}>Copiar URL</button>
        </div>
        <ol start={2} className="list-decimal space-y-1 pl-5 text-sm text-ink-soft">
          <li>Si el asistente pide <span className="font-semibold">OAuth</span>, elígelo: se abrirá una ventana para iniciar sesión en SCRUM y aprobar el acceso.</li>
          <li>Si el asistente pide un <span className="font-semibold">token</span>, usa uno de «Tokens de IA» (más abajo en Ajustes).</li>
        </ol>
      </div>

      <div className="space-y-2 rounded-md border border-line bg-card-2 p-3">
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-sm font-semibold text-ink">Herramientas disponibles ({TOOLS.length})</p>
          <button className="btn-ghost btn-sm ml-auto" onClick={() => setShowTools((v) => !v)} aria-expanded={showTools}>
            {showTools ? "Ocultar" : "Ver herramientas"}
          </button>
        </div>
        {showTools && (
          <>
            <p className="text-xs text-ink-faint">Lo que puede hacer el asistente. Cada una usa tus mismos permisos; ninguna borra proyectos, sprints ni tokens.</p>
            <ul className="divide-y divide-line">
              {TOOLS.map((t) => (
                <li key={t.name} className="py-2">
                  <code className="font-mono text-xs font-semibold text-ink">{t.name}</code>
                  <p className="text-sm text-ink-soft">{t.description}</p>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>

      <div className="space-y-2">
        <p className="text-sm font-semibold text-ink">Conexiones aprobadas</p>
        {items === null && <div className="skeleton h-10 w-full" />}
        {items?.length === 0 && <p className="text-sm text-ink-faint">Todavía no hay asistentes conectados por OAuth.</p>}
        <ul className="divide-y divide-line">
          {items?.map((c) => (
            <li key={c.id} className="flex flex-wrap items-center gap-2 py-2">
              <span className="font-semibold text-ink">{c.name}</span>
              <span className="text-xs text-ink-faint">conectado {timeAgo(c.createdAt)}{c.lastUsedAt ? ` · último uso ${timeAgo(c.lastUsedAt)}` : " · sin usar todavía"}</span>
              <button className="ml-auto text-xs text-ink-faint hover:text-danger" onClick={() => revoke(c)}>Desconectar</button>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
