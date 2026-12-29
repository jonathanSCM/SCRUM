"use client";

import { useState } from "react";
import EmptyState from "@/components/ui/EmptyState";
import NoticeList from "@/components/notifications/NoticeList";
import SentList from "@/components/notifications/SentList";
import { useNotices } from "@/components/notifications/useNotices";
import { cn } from "@/lib/ui";

// Recibidos: lo que le llegó a la persona. Enviados: lo que avisó el sistema por algo que hizo ella, con quién lo vio.
export default function InboxView() {
  const [tab, setTab] = useState<"received" | "sent">("received");
  return (
    <div className="space-y-4">
      <div className="inline-flex rounded-md border border-line" role="group" aria-label="Qué avisos ver">
        {(["received", "sent"] as const).map((v) => (
          <button key={v} type="button" onClick={() => setTab(v)} aria-pressed={tab === v} className={cn("px-3 py-1 text-xs font-bold", tab === v ? "bg-rust text-white" : "text-ink-soft hover:text-ink")}>
            {v === "received" ? "Recibidos" : "Enviados"}
          </button>
        ))}
      </div>
      {tab === "received" ? <Received /> : <SentList />}
    </div>
  );
}

function Received() {
  const [onlyUnread, setOnlyUnread] = useState(false);
  const { groups, unread, markRead, markUnread, markAll, markSeen, discard, open } = useNotices({ limit: 100, onlyUnread });

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-3">
        <label className="flex items-center gap-2 text-sm text-ink-soft">
          <input type="checkbox" checked={onlyUnread} onChange={(e) => setOnlyUnread(e.target.checked)} /> Solo sin leer
        </label>
        <button className="btn-ghost btn-sm ml-auto" disabled={unread === 0} onClick={() => void markAll()}>Marcar todo como leído{unread ? ` (${unread})` : ""}</button>
      </div>
      {groups === null ? (
        <div className="skeleton h-24 w-full" />
      ) : groups.length === 0 ? (
        <EmptyState title="Sin avisos" hint="Cuando alguien te mencione, te asigne un ticket o haya novedades en tus proyectos, aparecerá aquí." />
      ) : (
        <div className="overflow-hidden rounded-lg border border-line bg-card">
          <NoticeList groups={groups} onRead={(list) => void markRead(list)} onUnread={(n) => void markUnread(n)} onDiscard={(list) => void discard(list)} onSeen={markSeen} onOpen={(n, seen) => void open(n, seen)} />
        </div>
      )}
    </div>
  );
}
