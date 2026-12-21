"use client";

import { useState } from "react";
import { cn, timeAgo } from "@/lib/ui";
import { repeatLabel, type NoticeKind } from "@/lib/scrum/notifPolicy";
import type { InboxNotice, NoticeGroup } from "@/lib/scrum/notifGroups";

type Actions = {
  onOpen: (n: InboxNotice, seen?: InboxNotice[]) => void;
  onRead: (list: InboxNotice[]) => void;
};

// Lista de avisos: los del mismo ticket o chat van juntos y se despliegan. La usan la bandeja y el panel de la campana.
export default function NoticeList({ groups, onOpen, onRead }: { groups: NoticeGroup[] } & Actions) {
  const [expanded, setExpanded] = useState<string[]>([]);
  const toggle = (key: string) => setExpanded((cur) => (cur.includes(key) ? cur.filter((k) => k !== key) : [...cur, key]));

  return (
    <ul className="divide-y divide-line-strong">
      {groups.map((g) => {
        const latest = g.items[0];
        const many = g.items.length > 1;
        const isOpen = many && expanded.includes(g.key);
        return (
          <li key={g.key}>
            <Row notice={latest} unread={g.unread > 0} onOpen={() => onOpen(latest, g.items)} onRead={() => onRead(g.items)} readLabel={many && g.unread > 1 ? `Marcar como leídos los ${g.unread} avisos de ${g.label}` : "Marcar como leído"} />
            {many && (
              <button type="button" onClick={() => toggle(g.key)} aria-expanded={isOpen} className={cn("flex w-full items-center gap-1.5 px-4 pb-2.5 pl-9 text-left text-xs font-semibold text-rust hover:underline", g.unread > 0 && "bg-chip-tint/40")}>
                {isOpen ? "Ocultar" : `Ver ${g.items.length - 1} ${g.items.length === 2 ? "aviso anterior" : "avisos anteriores"} de ${g.label}`}
                {!isOpen && g.unread > 1 && <span className="font-normal text-ink-faint">· {g.unread} sin leer</span>}
              </button>
            )}
            {isOpen && (
              <ul className="border-t border-line-strong bg-paper-deep">
                {g.items.slice(1).map((n) => (
                  <li key={n.id} className="border-b border-line-strong pl-5 last:border-b-0">
                    <Row notice={n} unread={!n.readAt} onOpen={() => onOpen(n)} onRead={() => onRead([n])} readLabel="Marcar como leído" />
                  </li>
                ))}
              </ul>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function Row({ notice: n, unread, onOpen, onRead, readLabel }: { notice: InboxNotice; unread: boolean; onOpen: () => void; onRead: () => void; readLabel: string }) {
  return (
    <div className={cn("flex items-start hover:bg-card-2", unread && "bg-chip-tint/40")}>
      <button type="button" onClick={onOpen} className="flex min-w-0 flex-1 items-start gap-3 px-4 py-3 text-left">
        <span className={cn("mt-1.5 h-2 w-2 shrink-0 rounded-full", !unread ? "bg-transparent" : n.priority === "urgent" ? "bg-danger" : "bg-rust")} aria-hidden />
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold text-ink">
            {n.title}
            {n.count > 1 ? <span className="ml-1.5 font-normal text-ink-faint">({repeatLabel(n.kind as NoticeKind, n.count)})</span> : null}
            {unread && <span className="sr-only"> (sin leer)</span>}
          </span>
          {n.body && <span className="block truncate text-xs text-ink-soft">{n.body}</span>}
          <span className="mt-0.5 block text-[11px] text-ink-faint">
            {n.label} · {timeAgo(n.createdAt)}
            {n.pending ? " · irá en el próximo resumen" : ""}
          </span>
        </span>
      </button>
      {unread && (
        <button type="button" onClick={onRead} title={readLabel} aria-label={`${readLabel}: ${n.title}`} className="m-2 flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-transparent text-ink-faint hover:border-line-strong hover:text-moss-ink">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M20 6 9 17l-5-5" />
          </svg>
        </button>
      )}
    </div>
  );
}
