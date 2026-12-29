"use client";

import Link from "next/link";
import NoticeList from "./NoticeList";
import { useNotices } from "./useNotices";

const SHOWN = 8; // grupos que se ven en la vista previa; el resto, en la bandeja

// Vista previa de los últimos avisos, debajo de la campana.
export default function NoticePanel({ onClose }: { onClose: () => void }) {
  const { groups, unread, markRead, markUnread, markAll, markSeen, discard, open } = useNotices({ limit: 40 });
  return (
    <div role="dialog" aria-label="Últimos avisos" className="absolute right-0 top-full z-50 mt-3 flex max-h-[min(32rem,calc(100dvh-6rem))] w-[24rem] flex-col overflow-hidden rounded-lg border border-line bg-card shadow-[0_12px_32px_rgba(27,23,48,0.16)]">
      <div className="flex items-center gap-3 border-b border-line-strong px-4 py-2.5">
        <p className="font-display text-sm font-bold text-ink">Avisos</p>
        <button type="button" className="ml-auto text-xs font-semibold text-rust hover:underline disabled:text-ink-faint disabled:no-underline" disabled={unread === 0} onClick={() => void markAll()}>
          Marcar todo como leído{unread ? ` (${unread})` : ""}
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {groups === null ? (
          <div className="space-y-2 p-4">
            <div className="skeleton h-10 w-full" />
            <div className="skeleton h-10 w-full" />
          </div>
        ) : groups.length === 0 ? (
          <p className="px-4 py-8 text-center text-sm text-ink-faint">Sin avisos por ahora.</p>
        ) : (
          <NoticeList
            groups={groups.slice(0, SHOWN)}
            onRead={(list) => void markRead(list)}
            onUnread={(n) => void markUnread(n)}
            onDiscard={(list) => void discard(list)}
            onSeen={markSeen}
            onOpen={(n, seen) => {
              onClose();
              void open(n, seen);
            }}
          />
        )}
      </div>
      <Link href="/notifications" onClick={onClose} className="border-t border-line-strong px-4 py-2.5 text-center text-xs font-semibold text-rust hover:bg-card-2">
        Ver todos los avisos
      </Link>
    </div>
  );
}
