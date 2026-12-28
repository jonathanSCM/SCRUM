"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion } from "motion/react";
import { DndContext, DragOverlay, PointerSensor, closestCenter, pointerWithin, rectIntersection, useDroppable, useSensor, useSensors, type CollisionDetection, type DragEndEvent, type DragOverEvent } from "@dnd-kit/core";
import { SortableContext, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { api } from "@/lib/client";
import { cn, pct, timeAgo } from "@/lib/ui";
import { PRIORITIES, PRIORITY_META, type Priority } from "@/lib/scrum/constants";
import { DEFAULT_PROJECT_SORT, firstDir, parseProjectSort, priorityWeight, type ProjectSort, type ProjectSortKey as SortKey } from "@/lib/scrum/projectOrder";
import { daysRemaining } from "@/lib/scrum/sprintLifecycle";
import { suggestProjectKey } from "@/lib/scrum/issueKey";
import Avatar from "@/components/ui/Avatar";
import Modal from "@/components/ui/Modal";
import ColorPicker from "@/components/ui/ColorPicker";
import EmptyState from "@/components/ui/EmptyState";
import { DragIcon, PlusIcon, PriorityIcon } from "@/components/ui/Icons";
import { useDragScroll } from "@/lib/useDragScroll";
import { ProgressBar } from "@/components/ui/Motion";
import { useToast } from "@/components/ui/Toaster";
import { useLiveRefresh } from "@/lib/useLiveRefresh";

export type ProjectCardData = {
  id: string;
  key: string;
  name: string;
  statusId: string;
  color: string | null;
  lead: string | null;
  createdAt: string;
  activityAt: string; // último cambio en el proyecto o en sus tickets
  priority: Priority | null; // la más alta entre sus tickets sin terminar
  labels: string[];
  activeSprint: { name: string; endDate: string | null } | null;
  done: number;
  total: number;
};
type Status = { id: string; name: string; color: string };

export default function ProjectsView({ projects, statuses, people, defaultView = "table" }: { projects: ProjectCardData[]; statuses: Status[]; people: Array<{ id: string; name: string }>; defaultView?: "board" | "table" }) {
  const router = useRouter();
  const toast = useToast();
  // La vista inicial es la que cada persona eligió en Editar perfil (por defecto, Tabla). Los botones la cambian solo mientras tengas la página abierta.
  const [view, setView] = useState<"board" | "table">(defaultView);
  useEffect(() => setView(defaultView), [defaultView]);
  const [items, setItems] = useState(projects);
  const [dragId, setDragId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [query, setQuery] = useState("");

  useEffect(() => setItems(projects), [projects]);
  // En vivo: si alguien más mueve o edita un proyecto, se ve acá sin recargar.
  useLiveRefresh("/api/live/projects", { paused: !!dragId });
  const changeView = setView;

  const panRef = useDragScroll<HTMLDivElement>();
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));
  const [label, setLabel] = useState("");
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((p) => (!label || p.labels.includes(label)) && (!q || `${p.key} ${p.name} ${p.labels.join(" ")}`.toLowerCase().includes(q)));
  }, [items, query, label]);
  const allLabels = useMemo(() => [...new Set(items.flatMap((p) => p.labels))].sort((a, b) => a.localeCompare(b)), [items]);
  const dragged = dragId ? items.find((p) => p.id === dragId) : null;

  // Orden de cada fase (ids de arriba abajo). Se arma con el orden que llega del servidor (el que puso el equipo).
  const [lists, setLists] = useState<Record<string, string[]>>({});
  useEffect(() => {
    const next: Record<string, string[]> = {};
    for (const st of statuses) next[st.id] = filtered.filter((p) => p.statusId === st.id).map((p) => p.id);
    setLists(next);
  }, [filtered, statuses]);
  const findContainer = (id: string) => (id in lists ? id : Object.keys(lists).find((k) => lists[k].includes(id)) ?? null);

  // ¿Sobre qué tarjeta está el puntero? Si está dentro de una fase pero fuera de las tarjetas (cabecera, huecos, final),
  // la tarjeta más cercana de esa fase; si no, la fase más próxima.
  const collide: CollisionDetection = (args) => {
    const hit = pointerWithin(args);
    const cards = hit.filter((h) => !(String(h.id) in lists));
    if (cards.length) return cards;
    const col = hit.find((h) => String(h.id) in lists);
    if (col) {
      const ids = lists[String(col.id)];
      const near = ids.length ? closestCenter({ ...args, droppableContainers: args.droppableContainers.filter((c) => ids.includes(String(c.id))) }) : [];
      return near.length ? near : hit;
    }
    return rectIntersection(args);
  };

  // Mientras se arrastra, la tarjeta ya se ve en su nueva posición (y en la nueva fase).
  function onDragOver({ active, over }: DragOverEvent) {
    if (!over) return;
    const from = findContainer(String(active.id));
    const to = findContainer(String(over.id));
    if (!from || !to || from === to) return;
    setLists((prev) => {
      const target = [...prev[to]];
      const overIndex = target.indexOf(String(over.id));
      // Si el puntero está en la mitad de abajo de la tarjeta, se coloca después de ella.
      const rect = active.rect.current.translated;
      const below = !!rect && rect.top + rect.height / 2 > over.rect.top + over.rect.height / 2;
      target.splice(overIndex >= 0 ? overIndex + (below ? 1 : 0) : target.length, 0, String(active.id));
      return { ...prev, [from]: prev[from].filter((id) => id !== active.id), [to]: target };
    });
  }

  // Guarda la fase (si cambió) y el lugar entre sus vecinos.
  async function persist(id: string, statusId: string, order: string[]) {
    const project = items.find((p) => p.id === id);
    if (!project) return;
    const index = order.indexOf(id);
    const prevId = index > 0 ? order[index - 1] : null;
    const nextId = index >= 0 && index < order.length - 1 ? order[index + 1] : null;
    if (project.statusId !== statusId) {
      setItems((prev) => prev.map((p) => (p.id === id ? { ...p, statusId } : p)));
      const res = await api(`/api/projects/${id}`, "PATCH", { statusId });
      if (!res.ok) {
        toast.error(res.error);
        setItems(projects);
        return router.refresh();
      }
    }
    const res = await api("/api/projects/reorder", "POST", { projectId: id, prevId, nextId });
    if (!res.ok) toast.error(res.error);
    router.refresh();
  }

  async function onDragEnd({ active, over }: DragEndEvent) {
    setDragId(null);
    const id = String(active.id);
    const container = findContainer(id);
    if (!over || !container) return router.refresh();
    let order = lists[container];
    const overContainer = findContainer(String(over.id));
    if (overContainer === container) {
      const oldIndex = order.indexOf(id);
      const newIndex = order.indexOf(String(over.id));
      if (oldIndex !== newIndex && newIndex >= 0) {
        order = order.slice();
        order.splice(oldIndex, 1);
        order.splice(newIndex, 0, id);
        setLists((prev) => ({ ...prev, [container]: order }));
      }
    }
    const project = items.find((p) => p.id === id);
    const unchanged = project?.statusId === container && (projects.filter((p) => p.statusId === container).map((p) => p.id).join() === order.join());
    if (unchanged) return;
    await persist(id, container, order);
  }

  // Botones ▲ ▼: suben o bajan un lugar dentro de la fase (también sirven en el teléfono).
  async function nudge(id: string, dir: -1 | 1) {
    const container = findContainer(id);
    if (!container) return;
    const order = lists[container].slice();
    const i = order.indexOf(id);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= order.length) return;
    [order[i], order[j]] = [order[j], order[i]];
    setLists((prev) => ({ ...prev, [container]: order }));
    await persist(id, container, order);
  }

  return (
    <main className="mx-auto w-full max-w-[1600px] px-4 pb-16 pt-8 sm:px-6">
      <div className="mb-6 flex flex-wrap items-center gap-3">
        <h1 className="font-display text-3xl font-extrabold tracking-tight text-ink">Proyectos</h1>
        <input className="field-sm w-full sm:ml-4 sm:w-60" placeholder="Buscar proyecto…" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Buscar proyecto" />
        {allLabels.length > 0 && (
          <select className="field-sm" value={label} onChange={(e) => setLabel(e.target.value)} aria-label="Filtrar por etiqueta">
            <option value="">Todas las etiquetas</option>
            {allLabels.map((l) => <option key={l} value={l}>{l}</option>)}
          </select>
        )}
        <div className="ml-auto flex items-center gap-2">
          <div className="flex border border-line rounded-md" role="group" aria-label="Vista">
            {(["board", "table"] as const).map((v) => (
              <button key={v} onClick={() => changeView(v)} aria-pressed={view === v} className={cn("px-3 py-1 text-xs font-bold", view === v ? "bg-rust text-white" : "text-ink-soft hover:text-ink")}>
                {v === "board" ? "Tablero" : "Tabla"}
              </button>
            ))}
          </div>
          <Link href="/projects/import" className="btn-ghost btn-sm">Importar con IA</Link>
          <button className="btn-primary btn-sm" onClick={() => setCreating(true)}>
            <PlusIcon size={14} /> Nuevo proyecto
          </button>
        </div>
      </div>

      {items.length === 0 ? (
        <EmptyState title="Todavía no hay proyectos" hint="Creá el primero: va a tener su propia clave (por ejemplo PRO-1), backlog y sprints." action={<button className="btn-primary btn-sm" onClick={() => setCreating(true)}>Crear proyecto</button>} />
      ) : view === "board" ? (
        <DndContext sensors={sensors} collisionDetection={collide} onDragStart={(e) => setDragId(String(e.active.id))} onDragOver={onDragOver} onDragEnd={onDragEnd} onDragCancel={() => { setDragId(null); router.refresh(); }}>
          <div ref={panRef} className="flex min-h-[60vh] cursor-grab gap-3 overflow-x-auto pb-3 [scrollbar-width:thin]">
            {statuses.map((s) => (
              <StatusColumn key={s.id} status={s} projects={(lists[s.id] ?? []).map((id) => items.find((p) => p.id === id)).filter((p): p is ProjectCardData => !!p)} onNudge={nudge} />
            ))}
          </div>
          <DragOverlay dropAnimation={{ duration: 160 }}>{dragged ? <ProjectCard project={dragged} overlay /> : null}</DragOverlay>
        </DndContext>
      ) : (
        <ProjectTable projects={filtered} statuses={statuses} />
      )}

      <NewProjectModal open={creating} onClose={() => setCreating(false)} takenKeys={items.map((p) => p.key)} people={people} />
    </main>
  );
}

function StatusColumn({ status, projects, onNudge }: { status: Status; projects: ProjectCardData[]; onNudge: (id: string, dir: -1 | 1) => void }) {
  const { setNodeRef, isOver } = useDroppable({ id: status.id });
  return (
    <div ref={setNodeRef} className={cn("min-h-[220px] w-72 shrink-0 border bg-card-2/40 transition-colors rounded-md", isOver ? "border-moss bg-card-2" : "border-line-strong")}>
      <div className="flex items-center gap-2 border-b border-line-strong px-3 py-2">
        <span className="h-2.5 w-2.5 rounded-sm" style={{ background: status.color }} />
        <span className="text-xs font-extrabold uppercase tracking-wide text-ink-soft">{status.name}</span>
        <span className="font-mono text-xs text-ink-faint">{projects.length}</span>
      </div>
      <SortableContext items={projects.map((p) => p.id)} strategy={verticalListSortingStrategy}>
        <div className="space-y-2 p-2">
          {projects.map((p, i) => (
            <SortableCard key={p.id} project={p} first={i === 0} last={i === projects.length - 1} onNudge={onNudge} />
          ))}
          {projects.length === 0 && <p className="py-6 text-center text-xs text-ink-faint">Soltá un proyecto acá</p>}
        </div>
      </SortableContext>
    </div>
  );
}

function SortableCard({ project, first, last, onNudge }: { project: ProjectCardData; first: boolean; last: boolean; onNudge: (id: string, dir: -1 | 1) => void }) {
  // El cuadradito arrastra el proyecto (a otro lugar de la fase o a otra fase); ▲ ▼ lo suben o bajan un lugar; el resto de la tarjeta abre el proyecto.
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, isDragging, transform, transition } = useSortable({ id: project.id });
  const btn = "flex h-6 w-6 items-center justify-center rounded-md border border-line-strong bg-paper text-[10px] text-ink-faint transition-colors hover:border-rust hover:text-rust disabled:cursor-default disabled:opacity-30 disabled:hover:border-line-strong disabled:hover:text-ink-faint";
  return (
    <div ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }} className={cn("relative", isDragging && "opacity-30")}>
      <ProjectCard project={project} />
      <div className="absolute right-2 top-2 flex gap-1" data-no-pan>
        <button type="button" className={btn} disabled={first} onClick={() => onNudge(project.id, -1)} title="Subir un lugar" aria-label={`Subir ${project.name}`}>▲</button>
        <button type="button" className={btn} disabled={last} onClick={() => onNudge(project.id, 1)} title="Bajar un lugar" aria-label={`Bajar ${project.name}`}>▼</button>
        <button
          ref={setActivatorNodeRef}
          type="button"
          {...attributes}
          {...listeners}
          title="Arrastrar para ordenar o cambiar de fase"
          aria-label={`Mover ${project.name}`}
          className="flex h-6 w-6 cursor-grab touch-none items-center justify-center rounded-md border border-line-strong bg-paper text-ink-faint transition-colors hover:border-rust hover:text-rust active:cursor-grabbing"
        >
          <DragIcon size={14} />
        </button>
      </div>
    </div>
  );
}

function ProjectCard({ project, overlay }: { project: ProjectCardData; overlay?: boolean }) {
  const percent = pct(project.done, project.total);
  const left = project.activeSprint ? daysRemaining(project.activeSprint.endDate ? new Date(project.activeSprint.endDate) : null) : null;
  return (
    <Link
      href={`/projects/${project.id}/board`}
      draggable={false}
      className={cn("lift block border border-line bg-card p-3 rounded-lg", overlay && "rotate-2 border-moss shadow-hard-purple")}
      style={project.color ? { borderLeftColor: project.color, borderLeftWidth: 5 } : undefined}
    >
      <div className="flex items-center gap-2">
        <span className="font-mono text-[11px] font-bold text-moss-ink">{project.key}</span>
        <Avatar name={project.lead} size={20} />
      </div>
      <p className="mt-1 font-display text-base font-extrabold leading-tight text-ink">{project.name}</p>
      {project.labels.length > 0 && (
        <p className="mt-1 flex flex-wrap gap-1">{project.labels.map((l) => <span key={l} className="lozenge text-ink-soft">{l}</span>)}</p>
      )}
      <div className="mt-3">
        <ProgressBar value={percent} height={8} />
        <p className="mt-1 flex justify-between font-mono text-[11px] text-ink-faint">
          <span>{project.done}/{project.total} tickets</span>
          <span>{percent}%</span>
        </p>
      </div>
      {project.activeSprint && (
        <p className="mt-2 flex min-w-0 items-center gap-2 text-xs text-ink-soft">
          <span className="lozenge min-w-0 text-moss-ink" title={project.activeSprint.name}><span className="truncate">{project.activeSprint.name}</span></span>
          {left !== null ? <span className="shrink-0 text-ink-faint">{left < 0 ? "vencido" : `${left} d`}</span> : null}
        </p>
      )}
    </Link>
  );
}

const SORT_STORAGE = "projects-sort";

function dayOf(iso: string) {
  return iso.slice(0, 10);
}

// AAAA-MM-DD HH:MM en la hora de quien mira.
function localStamp(iso: string) {
  const d = new Date(iso), two = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}`;
}

function ProjectTable({ projects, statuses }: { projects: ProjectCardData[]; statuses: Status[] }) {
  const byId = new Map(statuses.map((s) => [s.id, s]));
  const statusIndex = new Map(statuses.map((s, i) => [s.id, i]));
  // Por defecto, arriba lo que tuvo actividad más reciente. El orden elegido se conserva al recargar la pestaña;
  // una visita nueva vuelve a empezar por el predeterminado.
  const [sort, setSortState] = useState<ProjectSort>(DEFAULT_PROJECT_SORT);
  const [mounted, setMounted] = useState(false); // el servidor no conoce la zona horaria: la hora local se pone en el navegador
  useEffect(() => {
    setMounted(true);
    try {
      setSortState(parseProjectSort(sessionStorage.getItem(SORT_STORAGE)));
    } catch {}
  }, []);
  function setSort(next: ProjectSort) {
    setSortState(next);
    try {
      sessionStorage.setItem(SORT_STORAGE, `${next.key}:${next.dir}`);
    } catch {}
  }
  const EMPTY = { activityFrom: "", activityTo: "", key: "", name: "", priority: "", status: "", lead: "", sprint: "", progress: "", createdFrom: "", createdTo: "", endFrom: "", endTo: "" };
  const [f, setF] = useState(EMPTY);
  const [showFilters, setShowFilters] = useState(false);
  const leads = useMemo(() => [...new Set(projects.map((p) => p.lead).filter((x): x is string => !!x))].sort((a, b) => a.localeCompare(b)), [projects]);
  const sprints = useMemo(() => [...new Set(projects.map((p) => p.activeSprint?.name).filter((x): x is string => !!x))].sort((a, b) => a.localeCompare(b)), [projects]);
  const ratio = (p: ProjectCardData) => (p.total ? p.done / p.total : 0);

  const rows = useMemo(() => {
    const has = (v: string, q: string) => v.toLowerCase().includes(q.trim().toLowerCase());
    const list = projects.filter((p) => {
      if (f.key && !has(p.key, f.key)) return false;
      if (f.name && !has(p.name, f.name)) return false;
      if (f.priority && (f.priority === "__none" ? p.priority : p.priority !== f.priority)) return false;
      if (f.status && p.statusId !== f.status) return false;
      if (f.lead && (f.lead === "__none" ? p.lead : p.lead !== f.lead)) return false;
      if (f.sprint && (f.sprint === "__none" ? p.activeSprint : p.activeSprint?.name !== f.sprint)) return false;
      if (f.progress === "empty" && ratio(p) !== 0) return false;
      if (f.progress === "going" && !(ratio(p) > 0 && ratio(p) < 1)) return false;
      if (f.progress === "done" && !(p.total > 0 && ratio(p) === 1)) return false;
      // Fechas en AAAA-MM-DD (día en UTC, igual que las guarda el servidor).
      const updated = dayOf(localStamp(p.activityAt));
      if (f.activityFrom && updated < f.activityFrom) return false;
      if (f.activityTo && updated > f.activityTo) return false;
      const created = dayOf(p.createdAt);
      if (f.createdFrom && created < f.createdFrom) return false;
      if (f.createdTo && created > f.createdTo) return false;
      const end = p.activeSprint?.endDate ? dayOf(p.activeSprint.endDate) : "";
      if ((f.endFrom || f.endTo) && !end) return false;
      if (f.endFrom && end < f.endFrom) return false;
      if (f.endTo && end > f.endTo) return false;
      return true;
    });
    const val = (p: ProjectCardData): string | number => {
      switch (sort.key) {
        case "activityAt": return p.activityAt;
        case "createdAt": return p.createdAt;
        case "priority": return priorityWeight(p.priority);
        case "key": return p.key.toLowerCase();
        case "name": return p.name.toLowerCase();
        case "status": return statusIndex.get(p.statusId) ?? 999;
        case "lead": return (p.lead ?? "").toLowerCase();
        case "sprint": return (p.activeSprint?.name ?? "").toLowerCase();
        case "sprintEnd": return p.activeSprint?.endDate ?? "9999";
        case "progress": return ratio(p);
      }
    };
    const sign = sort.dir === "asc" ? 1 : -1;
    return [...list].sort((a, b) => {
      const x = val(a), y = val(b);
      const c = typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), "es", { numeric: true });
      return c * sign || b.activityAt.localeCompare(a.activityAt) || b.createdAt.localeCompare(a.createdAt);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projects, f, sort]);

  function toggle(key: SortKey) {
    setSort({ key, dir: sort.key === key ? (sort.dir === "asc" ? "desc" : "asc") : firstDir(key) });
  }
  const Th = ({ k, label, right, hint }: { k: SortKey; label: string; right?: boolean; hint?: string }) => (
    <th className={cn("px-3 py-2", right && "text-right")} aria-sort={sort.key === k ? (sort.dir === "asc" ? "ascending" : "descending") : "none"}>
      <button type="button" title={hint} onClick={() => toggle(k)} className={cn("inline-flex items-center gap-1 text-left uppercase tracking-wide hover:text-ink", sort.key === k && "text-ink")}>
        {label}
        <span aria-hidden className="text-[0.65rem]">{sort.key === k ? (sort.dir === "asc" ? "▲" : "▼") : "↕"}</span>
      </button>
    </th>
  );
  const active = Object.values(f).some(Boolean);

  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center gap-2 text-xs text-ink-soft">
        <button type="button" className="btn-ghost btn-sm" aria-pressed={showFilters} onClick={() => setShowFilters((v) => !v)}>
          Filtros{active ? " •" : ""}
        </button>
        <button type="button" className="btn-ghost btn-sm" title="Los que tuvieron actividad más reciente" onClick={() => setSort(DEFAULT_PROJECT_SORT)}>Más recientes primero</button>
        {active && <button type="button" className="btn-ghost btn-sm" onClick={() => setF(EMPTY)}>Limpiar filtros</button>}
        <span className="ml-auto">{rows.length} de {projects.length}</span>
      </div>
      <div className="overflow-x-auto border border-line bg-card rounded-lg">
        <table className="w-full min-w-[960px] text-left text-sm">
          <thead className="border-b border-line bg-card-2 text-xs text-ink-faint">
            <tr>
              <Th k="createdAt" label="Creado" />
              <Th k="key" label="Clave" />
              <Th k="name" label="Proyecto" />
              <Th k="activityAt" label="Última actualización" hint="Último cambio en el proyecto o en sus tickets" />
              <Th k="priority" label="Prioridad" hint="La más alta entre sus tickets sin terminar" />
              <Th k="status" label="Estado" />
              <Th k="lead" label="Encargado" />
              <Th k="sprint" label="Sprint" />
              <Th k="sprintEnd" label="Fin del sprint" />
              <Th k="progress" label="Progreso" right />
            </tr>
            {showFilters && (
              <tr className="border-t border-line">
                <th className="px-3 py-1.5">
                  <div className="flex flex-col gap-1">
                    <input type="date" className="field-sm" aria-label="Creado desde" title="Creado desde" value={f.createdFrom} onChange={(e) => setF({ ...f, createdFrom: e.target.value })} />
                    <input type="date" className="field-sm" aria-label="Creado hasta" title="Creado hasta" value={f.createdTo} onChange={(e) => setF({ ...f, createdTo: e.target.value })} />
                  </div>
                </th>
                <th className="px-3 py-1.5"><input className="field-sm w-20" placeholder="Clave" aria-label="Filtrar por clave" value={f.key} onChange={(e) => setF({ ...f, key: e.target.value })} /></th>
                <th className="px-3 py-1.5"><input className="field-sm w-full min-w-[8rem]" placeholder="Nombre" aria-label="Filtrar por proyecto" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></th>
                <th className="px-3 py-1.5">
                  <div className="flex flex-col gap-1">
                    <input type="date" className="field-sm" aria-label="Actualizado desde" title="Actualizado desde" value={f.activityFrom} onChange={(e) => setF({ ...f, activityFrom: e.target.value })} />
                    <input type="date" className="field-sm" aria-label="Actualizado hasta" title="Actualizado hasta" value={f.activityTo} onChange={(e) => setF({ ...f, activityTo: e.target.value })} />
                  </div>
                </th>
                <th className="px-3 py-1.5">
                  <select className="field-sm" aria-label="Filtrar por prioridad" value={f.priority} onChange={(e) => setF({ ...f, priority: e.target.value })}>
                    <option value="">Todas</option>
                    {PRIORITIES.map((p) => <option key={p} value={p}>{PRIORITY_META[p].label}</option>)}
                    <option value="__none">Sin pendientes</option>
                  </select>
                </th>
                <th className="px-3 py-1.5">
                  <select className="field-sm" aria-label="Filtrar por estado" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}>
                    <option value="">Todos</option>
                    {statuses.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                  </select>
                </th>
                <th className="px-3 py-1.5">
                  <select className="field-sm" aria-label="Filtrar por encargado" value={f.lead} onChange={(e) => setF({ ...f, lead: e.target.value })}>
                    <option value="">Todos</option>
                    <option value="__none">Sin encargado</option>
                    {leads.map((l) => <option key={l} value={l}>{l}</option>)}
                  </select>
                </th>
                <th className="px-3 py-1.5">
                  <select className="field-sm" aria-label="Filtrar por sprint" value={f.sprint} onChange={(e) => setF({ ...f, sprint: e.target.value })}>
                    <option value="">Todos</option>
                    <option value="__none">Sin sprint activo</option>
                    {sprints.map((l) => <option key={l} value={l}>{l}</option>)}
                  </select>
                </th>
                <th className="px-3 py-1.5">
                  <div className="flex flex-col gap-1">
                    <input type="date" className="field-sm" aria-label="Fin de sprint desde" title="Fin de sprint desde" value={f.endFrom} onChange={(e) => setF({ ...f, endFrom: e.target.value })} />
                    <input type="date" className="field-sm" aria-label="Fin de sprint hasta" title="Fin de sprint hasta" value={f.endTo} onChange={(e) => setF({ ...f, endTo: e.target.value })} />
                  </div>
                </th>
                <th className="px-3 py-1.5 text-right">
                  <select className="field-sm" aria-label="Filtrar por progreso" value={f.progress} onChange={(e) => setF({ ...f, progress: e.target.value })}>
                    <option value="">Todos</option>
                    <option value="empty">Sin avance (0%)</option>
                    <option value="going">En curso</option>
                    <option value="done">Completo (100%)</option>
                  </select>
                </th>
              </tr>
            )}
          </thead>
          <tbody>
            {rows.map((p) => (
              <tr key={p.id} className="border-b border-line-strong last:border-b-0 hover:bg-card-2">
                <td className="whitespace-nowrap px-3 py-2 text-xs text-ink-soft">{dayOf(p.createdAt)}</td>
                <td className="px-3 py-2 font-mono text-xs text-moss-ink">{p.key}</td>
                <td className="px-3 py-2 font-semibold">{p.color && <span aria-hidden className="mr-2 inline-block h-2.5 w-2.5 rounded-full align-middle" style={{ background: p.color }} />}<Link href={`/projects/${p.id}/board`} className="text-ink hover:underline">{p.name}</Link>{p.labels.map((l) => <span key={l} className="lozenge ml-2 text-ink-soft">{l}</span>)}</td>
                <td className="whitespace-nowrap px-3 py-2 text-xs text-ink-soft"><time dateTime={p.activityAt} title={mounted ? timeAgo(p.activityAt) : undefined}>{mounted ? localStamp(p.activityAt) : dayOf(p.activityAt)}</time></td>
                <td className="whitespace-nowrap px-3 py-2 text-xs text-ink-soft">{p.priority ? <span className="inline-flex items-center gap-1.5"><PriorityIcon priority={p.priority} size={14} />{PRIORITY_META[p.priority].label}</span> : "—"}</td>
                <td className="px-3 py-2"><span className="lozenge" style={{ color: `color-mix(in srgb, ${byId.get(p.statusId)?.color ?? "#6f6a88"} 55%, var(--ink))` }}>{byId.get(p.statusId)?.name}</span></td>
                <td className="px-3 py-2 text-ink-soft">{p.lead ?? "—"}</td>
                <td className="px-3 py-2 text-ink-soft">{p.activeSprint?.name ?? "—"}</td>
                <td className="whitespace-nowrap px-3 py-2 text-xs text-ink-soft">{p.activeSprint?.endDate ? dayOf(p.activeSprint.endDate) : "—"}</td>
                <td className="px-3 py-2 text-right font-mono text-xs">{p.done}/{p.total} · {pct(p.done, p.total)}%</td>
              </tr>
            ))}
            {rows.length === 0 && <tr><td colSpan={10} className="px-3 py-6 text-center text-ink-faint">Ningún proyecto coincide con los filtros.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function NewProjectModal({ open, onClose, takenKeys, people }: { open: boolean; onClose: () => void; takenKeys: string[]; people: Array<{ id: string; name: string }> }) {
  const router = useRouter();
  const toast = useToast();
  const [name, setName] = useState("");
  const [key, setKey] = useState("");
  const [keyTouched, setKeyTouched] = useState(false);
  const [description, setDescription] = useState("");
  const [saving, setSaving] = useState(false);
  const [memberIds, setMemberIds] = useState<string[]>([]);
  const [color, setColor] = useState("");

  const suggested = useMemo(() => (name.trim() ? suggestProjectKey(name, takenKeys) : ""), [name, takenKeys]);
  const effectiveKey = keyTouched ? key : suggested;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    const res = await api<{ id: string }>("/api/projects", "POST", { name, key: effectiveKey || undefined, description: description || undefined, color: color || undefined, memberIds: memberIds.length ? memberIds : undefined });
    setSaving(false);
    if (!res.ok) return toast.error(res.error);
    toast.success("Proyecto creado");
    onClose();
    setName("");
    setKey("");
    setKeyTouched(false);
    setColor("");
    setDescription("");
    setMemberIds([]);
    router.push(`/projects/${res.data.id}/backlog`);
    router.refresh();
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Nuevo proyecto"
      footer={
        <>
          <button type="button" className="btn-ghost" onClick={onClose}>Cancelar</button>
          <button type="submit" form="new-project-form" className="btn-primary" disabled={saving || !name.trim()}>{saving ? "Creando…" : "Crear proyecto"}</button>
        </>
      }
    >
      <form id="new-project-form" onSubmit={submit} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-[1fr_8rem]">
          <div>
            <label className="mb-1 block text-xs font-semibold text-ink-soft">Nombre *</label>
            <input data-autofocus className="field" value={name} onChange={(e) => setName(e.target.value)} maxLength={200} />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-ink-soft">Clave</label>
            <input
              className="field font-mono uppercase"
              value={effectiveKey}
              onChange={(e) => {
                setKeyTouched(true);
                setKey(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 5));
              }}
              maxLength={5}
            />
          </div>
        </div>
        {effectiveKey && <p className="text-xs text-ink-faint">Los tickets se van a llamar <span className="font-mono text-ink">{effectiveKey}-1</span>, <span className="font-mono text-ink">{effectiveKey}-2</span>…</p>}
        <div>
          <label className="mb-1 block text-xs font-semibold text-ink-soft">Descripción</label>
          <textarea className="field" rows={3} value={description} onChange={(e) => setDescription(e.target.value)} />
        </div>
        <ColorPicker value={color} onChange={setColor} />
        {people.length > 1 && (
          <div>
            <label className="mb-1 block text-xs font-semibold text-ink-soft">Personas del equipo que trabajan en el proyecto (se les avisa)</label>
            <div className="flex max-h-32 flex-wrap gap-1.5 overflow-y-auto">
              {people.map((p) => {
                const on = memberIds.includes(p.id);
                return (
                  <label key={p.id} className={cn("flex cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs", on ? "border-rust bg-chip-tint text-rust" : "border-line-strong text-ink-soft")}>
                    <input type="checkbox" className="hidden" checked={on} onChange={() => setMemberIds(on ? memberIds.filter((x) => x !== p.id) : [...memberIds, p.id])} />
                    {p.name}
                  </label>
                );
              })}
            </div>
          </div>
        )}
      </form>
    </Modal>
  );
}
