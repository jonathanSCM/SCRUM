"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import Avatar from "@/components/ui/Avatar";
import EmptyState from "@/components/ui/EmptyState";
import SeenPeople from "./SeenPeople";
import { api } from "@/lib/client";
import { formatDateTime, timeAgo } from "@/lib/ui";
import { internalPath } from "@/lib/scrum/notifGroups";
import { receiptText, receiptTime, splitReceipts } from "@/lib/scrum/noticeSeen";
import type { SentNotice } from "@/lib/noticeSends";

const REFRESH_MS = 20_000;
const DETAIL_UP_TO = 5; // con más personas, el detalle se abre a pedido

// Avisos que provocó la propia persona: quién los vio, quién abrió la tarea y quién falta.
export default function SentList() {
  const [items, setItems] = useState<SentNotice[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (document.visibilityState !== "visible") return;
    const res = await api<{ items: SentNotice[] }>("/api/notifications/sent");
    if (res.ok) setItems(res.data.items);
    setError(res.ok ? null : res.error);
  }, []);

  useEffect(() => {
    void load();
    const t = setInterval(load, REFRESH_MS);
    document.addEventListener("visibilitychange", load);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", load);
    };
  }, [load]);

  if (items === null) return error ? <p className="text-sm text-danger">{error}</p> : <div className="skeleton h-24 w-full" />;
  if (items.length === 0) return <EmptyState title="Sin avisos enviados" hint="Cuando crees, asignes, muevas o comentes una tarea, aquí verás a quién le llegó el aviso y quién ya lo vio." />;
  return (
    <ul className="divide-y divide-line-strong overflow-hidden rounded-lg border border-line bg-card">
      {items.map((n) => (
        <Sent key={n.id} notice={n} />
      ))}
    </ul>
  );
}

function Sent({ notice: n }: { notice: SentNotice }) {
  const { seen, missing } = splitReceipts(n.receipts);
  const total = n.receipts.length;
  const [open, setOpen] = useState(total <= DETAIL_UP_TO);
  const path = n.url ? internalPath(n.url, window.location.origin) : null;
  return (
    <li className="space-y-2 px-4 py-3">
      <div>
        {path ? (
          <Link href={path} className="text-sm font-semibold text-ink hover:underline">{n.title}</Link>
        ) : (
          <p className="text-sm font-semibold text-ink">{n.title}</p>
        )}
        {n.body && <p className="truncate text-xs text-ink-soft">{n.body}</p>}
        <p className="mt-0.5 text-[11px] text-ink-faint">
          Enviado a {total === 1 ? n.receipts[0].name : `${total} personas`} · {timeAgo(n.createdAt)}
        </p>
      </div>
      {total > 1 && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <SeenPeople people={seen} total={total} />
          {total > DETAIL_UP_TO && (
            <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="text-xs font-semibold text-rust hover:underline">
              {open ? "Ocultar detalle" : "Ver quién"}
            </button>
          )}
        </div>
      )}
      {open && seen.length > 0 && (
        <ul className="space-y-1">
          {seen.map((r) => (
            <li key={r.id} className="flex items-center gap-2 text-xs text-ink-soft" title={formatDateTime(receiptTime(r)!)}>
              <Avatar name={r.name} userId={r.id} size={20} />
              <span className="min-w-0 flex-1 truncate text-ink">{r.name}</span>
              <span className="shrink-0 text-[11px]">{receiptText(r)} · {timeAgo(receiptTime(r)!)}</span>
            </li>
          ))}
        </ul>
      )}
      {open && missing.length > 0 && <p className="text-xs text-warn">{missing.length === 1 ? "Falta" : "Faltan"}: {missing.map((r) => r.name).join(", ")}</p>}
    </li>
  );
}
