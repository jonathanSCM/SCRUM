"use client";

import Avatar from "@/components/ui/Avatar";
import { seenCountText } from "@/lib/scrum/noticeSeen";

const SHOWN = 5;

// Redonditos de quienes ya vieron un aviso. La foto de cada persona aparece cuando lo ve, no antes.
export default function SeenPeople({ people, total }: { people: Array<{ id: string; name: string }>; total: number }) {
  return (
    <span className="flex items-center gap-2 text-[11px] text-ink-faint" title={people.map((p) => p.name).join(", ") || undefined}>
      {people.length > 0 && (
        <span className="flex -space-x-1.5">
          {people.slice(0, SHOWN).map((p) => (
            <span key={p.id} className="rounded-full ring-2 ring-card">
              <Avatar name={p.name} userId={p.id} size={20} />
            </span>
          ))}
        </span>
      )}
      <span>{seenCountText(people.length, total)}</span>
    </span>
  );
}
