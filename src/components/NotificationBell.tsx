"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { applyUnreadBadge } from "@/lib/appBadge";
import NoticePanel from "@/components/notifications/NoticePanel";

// Campana con el número de avisos sin leer (se actualiza cada minuto y al cambiar de página). Al tocarla se abre una
// vista previa de los últimos avisos; en el teléfono va directo a la bandeja, que ocupa toda la pantalla.
export default function NotificationBell() {
  const [unread, setUnread] = useState(0);
  const [open, setOpen] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  const pathname = usePathname();
  const close = useCallback(() => setOpen(false), []);

  useEffect(() => close(), [pathname, close]);
  useEffect(() => {
    if (!open) return;
    function onDown(e: MouseEvent) {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) close();
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") close();
    }
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, close]);

  useEffect(() => {
    let alive = true;
    async function load() {
      if (document.visibilityState !== "visible") return;
      try {
        const res = await fetch("/api/notifications?limit=1", { cache: "no-store" });
        if (res.ok && alive) {
          const n = (await res.json()).unread ?? 0;
          setUnread(n);
          applyUnreadBadge(n);
        }
      } catch {}
    }
    void load();
    const t = setInterval(load, 60_000);
    window.addEventListener("notifs-changed", load);
    return () => {
      alive = false;
      clearInterval(t);
      window.removeEventListener("notifs-changed", load);
    };
  }, [pathname]);

  // Next cambia el título al navegar: se vuelve a poner el "(3)" delante.
  useEffect(() => {
    const el = document.querySelector("title");
    if (!el) return;
    const obs = new MutationObserver(() => applyUnreadBadge(unread));
    obs.observe(el, { childList: true, characterData: true, subtree: true });
    applyUnreadBadge(unread);
    return () => obs.disconnect();
  }, [unread, pathname]);

  return (
    <div className="relative" ref={boxRef}>
      <Link
        href="/notifications"
        aria-label={unread ? `Avisos: ${unread} sin leer` : "Avisos"}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={(e) => {
          // Ctrl/Cmd + clic y las pantallas chicas siguen yendo a la bandeja; ya estando en ella, la vista previa sobra.
          if (e.ctrlKey || e.metaKey || e.shiftKey || pathname === "/notifications" || !window.matchMedia("(min-width: 640px)").matches) return;
          e.preventDefault();
          setOpen((v) => !v);
        }}
        className="relative flex h-9 w-9 items-center justify-center rounded-md border border-line text-ink-soft hover:text-ink"
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
          <path d="M13.7 21a2 2 0 0 1-3.4 0" />
        </svg>
        {unread > 0 && <span className="absolute -right-1.5 -top-1.5 min-w-[1.1rem] rounded-full bg-rust px-1 text-center text-[10px] font-bold leading-[1.1rem] text-white">{unread > 99 ? "99+" : unread}</span>}
      </Link>
      {open && <NoticePanel onClose={close} />}
    </div>
  );
}
