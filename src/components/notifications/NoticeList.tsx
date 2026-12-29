"use client";

import { useEffect, useRef, useState } from "react";
import { cn, timeAgo } from "@/lib/ui";
import { CheckIcon, XIcon } from "@/components/ui/Icons";
import { repeatLabel, type NoticeKind } from "@/lib/scrum/notifPolicy";
import type { InboxNotice, NoticeGroup } from "@/lib/scrum/notifGroups";
import SeenPeople from "./SeenPeople";

type Actions = {
  onOpen: (n: InboxNotice, seen?: InboxNotice[]) => void;
  onRead: (list: InboxNotice[]) => void;
  onUnread: (n: InboxNotice) => void;
  onDiscard: (list: InboxNotice[]) => void;
  onSeen: (id: string) => void; // el aviso apareció en pantalla
};

// Lista de avisos: los del mismo ticket o chat van juntos y se despliegan. La usan la bandeja y el panel de la campana.
export default function NoticeList({ groups, ...actions }: { groups: NoticeGroup[] } & Actions) {
  return (
    <ul className="divide-y divide-line-strong">
      {groups.map((g) => (
        <Group key={g.key} group={g} {...actions} />
      ))}
    </ul>
  );
}

// Plegado, sus botones valen para todo el grupo; desplegado, cada aviso tiene los suyos.
function Group({ group: g, onOpen, onRead, onUnread, onDiscard, onSeen }: { group: NoticeGroup } & Actions) {
  const [expanded, setExpanded] = useState(false);
  const [asking, setAsking] = useState(false); // descartar varios a la vez se confirma ahí mismo
  const latest = g.items[0];
  const many = g.items.length > 1;
  const isOpen = many && expanded;
  const whole = many && !isOpen;
  const unread = isOpen ? !latest.readAt : g.unread > 0;

  return (
    <li>
      <Row
        notice={latest}
        unread={unread}
        onSeen={onSeen}
        onOpen={() => onOpen(latest, g.items)}
        onDiscard={() => (whole ? setAsking(true) : onDiscard([latest]))}
        discardLabel={whole ? `Descartar los ${g.items.length} avisos de ${g.label}` : "Descartar"}
      >
        {whole && asking ? (
          <>
            <span className="py-1 font-normal text-ink-soft">¿Descartar los {g.items.length} avisos?</span>
            <button type="button" className="py-1 text-danger hover:underline" onClick={() => onDiscard(g.items)}>Descartar</button>
            <button type="button" className="py-1 text-ink-soft hover:underline" onClick={() => setAsking(false)}>Cancelar</button>
          </>
        ) : (
          <>
            {unread ? (
              <ReadButton text={whole && g.unread > 1 ? `Marcar los ${g.unread} como leídos` : "Marcar leído"} title={latest.title} onClick={() => onRead(isOpen ? [latest] : g.items)} />
            ) : (
              <UnreadButton title={latest.title} onClick={() => onUnread(latest)} />
            )}
            {many && (
              <button type="button" onClick={() => setExpanded((v) => !v)} aria-expanded={isOpen} className="py-1 text-left text-rust hover:underline">
                {isOpen ? "Ocultar" : `Ver ${g.items.length - 1} ${g.items.length === 2 ? "aviso anterior" : "avisos anteriores"} de ${g.label}`}
              </button>
            )}
          </>
        )}
      </Row>
      {isOpen && (
        <ul className="border-t border-line-strong bg-paper-deep">
          {g.items.slice(1).map((n) => (
            <li key={n.id} className="border-b border-line-strong pl-5 last:border-b-0">
              <Row notice={n} unread={!n.readAt} onSeen={onSeen} onOpen={() => onOpen(n)} onDiscard={() => onDiscard([n])} discardLabel="Descartar">
                {n.readAt ? <UnreadButton title={n.title} onClick={() => onUnread(n)} /> : <ReadButton text="Marcar leído" title={n.title} onClick={() => onRead([n])} />}
              </Row>
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

function ReadButton({ text, title, onClick }: { text: string; title: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-label={`${text}: ${title}`} className="flex items-center gap-1 py-1 text-ink-soft hover:text-moss-ink hover:underline">
      <CheckIcon size={14} /> {text}
    </button>
  );
}

// En un grupo plegado y ya leído vuelve a no leído solo el más nuevo: basta para que el grupo quede pendiente.
function UnreadButton({ title, onClick }: { title: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-label={`Marcar no leído: ${title}`} className="flex items-center gap-1.5 py-1 font-normal text-ink-faint hover:text-rust hover:underline">
      <span className="mx-[3px] h-2 w-2 rounded-full border border-current" aria-hidden /> Marcar no leído
    </button>
  );
}

// Un aviso: el texto abre su destino; la ✕ lo descarta; abajo van las demás acciones (children).
function Row({ notice: n, unread, onSeen, onOpen, onDiscard, discardLabel, children }: { notice: InboxNotice; unread: boolean; onSeen: (id: string) => void; onOpen: () => void; onDiscard: () => void; discardLabel: string; children?: React.ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const toSee = !!n.seen && !n.seen.mine;
  // Cuenta como visto cuando la fila aparece de verdad en pantalla, no por estar más abajo en la lista.
  useEffect(() => {
    if (!toSee || !box.current) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        io.disconnect();
        onSeen(n.id);
      },
      { threshold: 0.6 }
    );
    io.observe(box.current);
    return () => io.disconnect();
  }, [toSee, n.id, onSeen]);

  return (
    <div ref={box} className={cn("hover:bg-card-2", unread && "bg-chip-tint/40")}>
      <div className="flex items-start">
        <button type="button" onClick={onOpen} className="flex min-w-0 flex-1 items-start gap-3 pb-1 pl-4 pt-3 text-left">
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
        <button type="button" onClick={onDiscard} title={discardLabel} aria-label={`${discardLabel}: ${n.title}`} className="m-1.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-ink-faint hover:bg-paper-deep hover:text-danger">
          <XIcon size={14} />
        </button>
      </div>
      {n.seen && n.seen.total > 1 && (
        <div className="pb-1 pl-9 pr-4">
          <SeenPeople people={n.seen.people} total={n.seen.total} />
        </div>
      )}
      <div className="flex flex-wrap items-center gap-x-4 pb-2 pl-9 pr-4 text-xs font-semibold">{children}</div>
    </div>
  );
}
