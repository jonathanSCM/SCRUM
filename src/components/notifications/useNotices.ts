"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/client";
import { useToast } from "@/components/ui/Toaster";
import { groupNotices, internalPath, type InboxNotice, type NoticeGroup } from "@/lib/scrum/notifGroups";

const CHANGED = "notifs-changed"; // lo escuchan la campana, su panel y la bandeja

// Avisos de la propia persona, ya agrupados, con las acciones de marcar como leídos o no leídos, descartar y abrir.
export function useNotices({ limit, onlyUnread = false }: { limit: number; onlyUnread?: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const [items, setItems] = useState<InboxNotice[] | null>(null);
  const [unread, setUnread] = useState(0);
  const lastLoad = useRef(0);

  const load = useCallback(async () => {
    const turn = ++lastLoad.current;
    const res = await api<{ items: InboxNotice[]; unread: number }>(`/api/notifications?limit=${limit}${onlyUnread ? "&unread=1" : ""}`);
    if (!res.ok || turn !== lastLoad.current) return; // llegó tarde: ya hay una lectura más nueva
    setItems(res.data.items);
    setUnread(res.data.unread);
  }, [limit, onlyUnread]);

  useEffect(() => {
    void load();
    const onChange = () => void load();
    window.addEventListener(CHANGED, onChange);
    return () => window.removeEventListener(CHANGED, onChange);
  }, [load]);

  const mark = useCallback(
    async (body: { ids: string[] } | { all: true }) => {
      // Se ve al momento; la lectura siguiente trae lo que quedó guardado.
      const now = new Date().toISOString();
      setItems((cur) => cur?.map((n) => (n.readAt || ("ids" in body && !body.ids.includes(n.id)) ? n : { ...n, readAt: now })) ?? cur);
      const res = await api("/api/notifications/read", "POST", body);
      if (!res.ok) toast.error(res.error);
      window.dispatchEvent(new Event(CHANGED));
    },
    [toast]
  );

  const markRead = useCallback(
    async (list: InboxNotice[]) => {
      const ids = list.filter((n) => !n.readAt).map((n) => n.id);
      if (ids.length) await mark({ ids });
    },
    [mark]
  );
  const markUnread = useCallback(
    async (n: InboxNotice) => {
      setItems((cur) => cur?.map((x) => (x.id === n.id ? { ...x, readAt: null } : x)) ?? cur);
      const res = await api("/api/notifications/read", "POST", { ids: [n.id], unread: true });
      if (!res.ok) toast.error(res.error);
      window.dispatchEvent(new Event(CHANGED));
    },
    [toast]
  );
  const markAll = useCallback(() => mark({ all: true }), [mark]);

  // Los quita de la bandeja de esta persona. Si el servidor no pudo, la lectura siguiente los trae de vuelta.
  const discard = useCallback(
    async (list: InboxNotice[]) => {
      const ids = list.map((n) => n.id);
      setItems((cur) => cur?.filter((n) => !ids.includes(n.id)) ?? cur);
      const res = await api("/api/notifications", "DELETE", { ids });
      if (!res.ok) toast.error(res.error);
      window.dispatchEvent(new Event(CHANGED));
    },
    [toast]
  );

  // Abre el destino de un aviso y marca como leídos los que se indiquen (al abrir un grupo, todos los de ese ticket o chat).
  // Le salieron en pantalla: se anotan juntos los que aparecen a la vez. No los marca como leídos.
  const toSee = useRef({ ids: new Set<string>(), timer: 0 });
  const markSeen = useCallback(
    (id: string) => {
      const q = toSee.current;
      q.ids.add(id);
      window.clearTimeout(q.timer);
      q.timer = window.setTimeout(async () => {
        const ids = [...q.ids];
        q.ids.clear();
        const res = await api<{ marked: number }>("/api/notifications/seen", "POST", { ids });
        if (res.ok && res.data.marked > 0) void load();
      }, 250);
    },
    [load]
  );

  const open = useCallback(
    async (n: InboxNotice, seen: InboxNotice[] = [n]) => {
      await markRead(seen);
      if (!n.url) return;
      const path = internalPath(n.url, window.location.origin);
      if (path) router.push(path);
      else window.open(n.url, "_blank", "noopener,noreferrer");
    },
    [markRead, router]
  );

  const groups: NoticeGroup[] | null = useMemo(() => (items ? groupNotices(items) : null), [items]);
  return { groups, unread, markRead, markUnread, markAll, markSeen, discard, open };
}
