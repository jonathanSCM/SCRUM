"use client";

import { effectiveReadyItems } from "@/lib/scrum/ready";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { api } from "@/lib/client";
import { describeHistory } from "@/lib/historyText";
import { formatBytes, formatDateTime, timeAgo, cn } from "@/lib/ui";
import {
  ISSUE_TYPES,
  ISSUE_TYPE_META,
  PRIORITIES,
  PRIORITY_META,
  STATUSES,
  STATUS_META,
  STORY_POINT_OPTIONS,
  MAX_ATTACHMENT_BYTES,
  type IssueStatus,
  type IssueType,
  type Priority,
} from "@/lib/scrum/constants";
import Avatar from "@/components/ui/Avatar";
import Markdown from "@/components/ui/Markdown";
import MentionTextarea from "@/components/ui/MentionTextarea";
import { isOverdue, type ChecklistItem } from "@/lib/scrum/checklist";
import { commentSeenBy, namesText, notOpenedBy, olderThanTracking, type Viewer } from "@/lib/scrum/seen";
import { CommentIcon, PaperclipIcon, TrashIcon, XIcon, TypeIcon, PriorityIcon } from "@/components/ui/Icons";
import { StatusLozenge } from "@/components/ui/Lozenge";
import { useToast } from "@/components/ui/Toaster";
import { useConfirm } from "@/components/ConfirmDialog";
import { useOpenIssue } from "./useOpenIssue";

type UserRef = { id: string; name: string };
type EpicOption = { id: string; number: number | null; title: string; epicColor: string | null };
type SprintOption = { id: string; name: string; state: string };

type IssueDetail = {
  id: string;
  number: number | null;
  projectId: string;
  title: string;
  description: string;
  issueType: IssueType;
  status: IssueStatus;
  priority: Priority;
  storyPoints: number | null;
  labels: string[];
  readyDone: string[];
  readyExtra: string[];
  readyOff: string[];
  checklist: ChecklistItem[];
  parentId: string | null;
  dueDate: string | null;
  createdAt: string;
  updatedAt: string;
  sprintId: string | null;
  epicId: string | null;
  epicColor: string | null;
  assigneeUserId: string | null;
  assignee: UserRef | null;
  reporter: UserRef | null;
};

type Comment = { id: string; body: string; createdAt: string; updatedAt: string; author: UserRef | null };
type Attachment = { id: string; filename: string; mimeType: string; size: number; createdAt: string; uploadedBy: UserRef | null };
type HistoryRow = { id: string; field: string; oldValue: string | null; newValue: string | null; taskTitle: string | null; changedAt: string; changedByName: string | null };
type Child = { id: string; number: number | null; title: string; status: IssueStatus; storyPoints: number | null; issueType: IssueType };

type Payload = {
  issue: IssueDetail;
  project: { id: string; key: string | null; name: string } | null;
  comments: Comment[];
  attachments: Attachment[];
  history: HistoryRow[];
  children: Child[];
  involved: UserRef[];
  viewers: Viewer[]; // quién abrió el ticket y cuándo fue la última vez
  viewsSince: string | null; // desde cuándo se registran las visitas
  checklistTickets: Record<string, { key: string; title: string; status: IssueStatus }>; // subtareas que ya son tickets
  origin: { key: string; title: string } | null; // si este ticket nació de una subtarea de otro
  options: { members: UserRef[]; sprints: SprintOption[]; epics: EpicOption[]; stories: Array<{ id: string; number: number | null; title: string }>; readyItems: string[] };
};

// Panel lateral de un ticket (estilo Jira). Se abre con ?issue=PRO-12 desde
// cualquier pantalla, así los links a un ticket son compartibles.
export default function IssueDrawer({ currentUserId, currentUserRole }: { currentUserId: string; currentUserRole: string }) {
  const params = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const key = params.get("issue");

  const close = useCallback(() => {
    const next = new URLSearchParams(params.toString());
    next.delete("issue");
    const query = next.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  }, [params, pathname, router]);

  useEffect(() => {
    if (!key) return;
    function onKey(e: KeyboardEvent) {
      if (e.key !== "Escape") return;
      const el = document.activeElement;
      if (el && ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName)) {
        (el as HTMLElement).blur();
        return;
      }
      close();
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [key, close]);

  return (
    <AnimatePresence>
      {key && (
        <>
          <motion.div
            key="backdrop"
            className="fixed inset-0 z-[55] bg-black/30"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={close}
          />
          <motion.aside
            key="panel"
            className="fixed inset-y-0 right-0 z-[56] flex w-full max-w-[860px] flex-col overflow-hidden border-l border-line bg-paper"
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%", transition: { duration: 0.18, ease: "easeIn" } }}
            transition={{ type: "spring", stiffness: 380, damping: 38 }}
            aria-label={`Ticket ${key}`}
          >
            <DrawerBody issueKey={key} onClose={close} currentUserId={currentUserId} currentUserRole={currentUserRole} />
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
}

function DrawerBody({
  issueKey,
  onClose,
  currentUserId,
  currentUserRole,
}: {
  issueKey: string;
  onClose: () => void;
  currentUserId: string;
  currentUserRole: string;
}) {
  const router = useRouter();
  const toast = useToast();
  const confirm = useConfirm();
  const openIssue = useOpenIssue();
  const [data, setData] = useState<Payload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<"comments" | "activity">("comments");

  const load = useCallback(async () => {
    const res = await api<Payload>(`/api/issues/by-key/${encodeURIComponent(issueKey)}`);
    if (res.ok) {
      setData(res.data);
      setError(null);
    } else {
      setError(res.error);
    }
  }, [issueKey]);

  useEffect(() => {
    setData(null);
    setError(null);
    load();
  }, [load]);

  const issue = data?.issue;

  // Anota que esta persona vio el ticket: al abrirlo y cuando aparecen comentarios nuevos, solo con la pestaña a la vista.
  const issueId = issue?.id;
  const commentCount = data?.comments.length;
  useEffect(() => {
    if (!issueId) return;
    let done = false;
    async function markSeen() {
      if (done || document.visibilityState !== "visible") return;
      done = true;
      const res = await api<{ viewers: Viewer[]; noticesRead: number }>(`/api/issues/${issueId}/seen`, "POST");
      if (res.ok && res.data.noticesRead > 0) window.dispatchEvent(new Event("notifs-changed")); // la campana baja su número
      if (res.ok) setData((cur) => (cur && cur.issue.id === issueId ? { ...cur, viewers: res.data.viewers, viewsSince: cur.viewsSince ?? new Date().toISOString() } : cur));
    }
    void markSeen();
    document.addEventListener("visibilitychange", markSeen);
    return () => {
      done = true;
      document.removeEventListener("visibilitychange", markSeen);
    };
  }, [issueId, commentCount]);

  async function patch(partial: Record<string, unknown>) {
    if (!issue) return;
    const res = await api<Partial<IssueDetail>>(`/api/issues/${issue.id}`, "PATCH", partial);
    if (!res.ok) {
      toast.error(res.error);
      await load();
      return;
    }
    await load();
    router.refresh();
  }

  async function remove() {
    if (!issue || !data) return;
    const ok = await confirm(`¿Borrar ${issueKey}? Se pierden sus comentarios y adjuntos.`);
    if (!ok) return;
    const res = await api(`/api/issues/${issue.id}`, "DELETE");
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    toast.success(`${issueKey} borrado`);
    onClose();
    router.refresh();
  }

  if (error) {
    return (
      <div className="flex h-full flex-col">
        <DrawerHeader issueKey={issueKey} onClose={onClose} />
        <div className="p-6">
          <p className="border border-danger bg-danger-bg p-4 text-sm text-danger rounded-lg">{error}</p>
        </div>
      </div>
    );
  }

  if (!data || !issue) {
    return (
      <div className="flex h-full flex-col">
        <DrawerHeader issueKey={issueKey} onClose={onClose} />
        <div className="space-y-4 p-6">
          <div className="skeleton h-9 w-3/4" />
          <div className="skeleton h-24 w-full" />
          <div className="skeleton h-40 w-full" />
        </div>
      </div>
    );
  }

  const isEpic = issue.issueType === "EPIC";
  const isStory = issue.issueType === "STORY";
  const canHaveParent = issue.issueType === "TASK" || issue.issueType === "BUG";
  const done = data.children.filter((c) => c.status === "DONE").length;

  return (
    <div className="flex h-full flex-col">
      <DrawerHeader
        issueKey={issueKey}
        projectName={data.project?.name}
        issueType={issue.issueType}
        onClose={onClose}
        onDelete={remove}
      />

      <div className="grid flex-1 grid-cols-1 overflow-y-auto md:grid-cols-[1fr_260px]">
        {/* ---- columna principal ---- */}
        <div className="min-w-0 space-y-6 p-5 md:overflow-y-auto md:p-6">
          <EditableTitle value={issue.title} onSave={(title) => patch({ title })} />

          {data.origin && (
            <p className="-mt-3 text-xs text-ink-soft">
              ↳ Viene de una subtarea de{" "}
              <button type="button" className="font-mono font-semibold text-rust hover:underline" onClick={() => openIssue(data.origin!.key)} title={data.origin.title}>{data.origin.key}</button>
              <span className="text-ink-faint"> · {data.origin.title}</span>
            </p>
          )}

          <DescriptionEditor value={issue.description} onSave={(description) => patch({ description })} />

          {(isEpic || isStory) && (
            <section>
              <h3 className="mb-2 font-display text-sm font-bold text-ink">
                {isEpic ? "Tickets de la épica" : "Tareas de la historia"} <span className="font-mono text-ink-faint">({done}/{data.children.length})</span>
              </h3>
              {data.project && (
                <QuickChild
                  projectId={data.project.id}
                  parentId={issue.id}
                  isEpic={isEpic}
                  epicId={isEpic ? issue.id : issue.epicId}
                  onCreated={() => {
                    void load();
                    router.refresh();
                  }}
                />
              )}
              {data.children.length === 0 ? (
                <p className="text-sm text-ink-faint">{isEpic ? "Todavía no hay tickets en esta épica. Elegí la épica desde cualquier ticket." : "Todavía no hay tareas en esta historia. Elegí la historia desde una tarea o un bug."}</p>
              ) : (
                <ul className="space-y-1.5">
                  {data.children.map((c) => (
                    <li key={c.id}>
                      <button
                        onClick={() => openIssue(`${data.project?.key ?? ""}-${c.number}`)}
                        className="flex w-full items-center gap-2 border border-line-strong px-2.5 py-1.5 text-left text-sm text-ink hover:border-moss rounded-md"
                      >
                        <TypeIcon type={c.issueType} size={16} />
                        <span className="font-mono text-xs text-ink-faint">{data.project?.key}-{c.number}</span>
                        <span className="min-w-0 flex-1 truncate">{c.title}</span>
                        <StatusLozenge status={c.status} />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}

          {!isEpic && (
            <ReadyChecklist template={data.options.readyItems} extra={issue.readyExtra} off={issue.readyOff} done={issue.readyDone} onChange={patch} settingsHref={`/projects/${issue.projectId}/settings`} />
          )}

          {!isEpic && (
            <Checklist
              items={issue.checklist}
              people={data.options.members}
              linked={data.checklistTickets ?? {}}
              onChange={(checklist) => patch({ checklist })}
              onOpen={(k) => openIssue(k)}
              onConvert={async (itemId) => {
                const res = await api<{ key: string }>(`/api/issues/${issue.id}/checklist/${itemId}/convert`, "POST");
                if (!res.ok) return toast.error(res.error);
                toast.success(`Se creó ${res.data.key} desde la subtarea (sigue relacionada)`);
                void load();
                router.refresh();
              }}
            />
          )}

          <Attachments issueId={issue.id} items={data.attachments} onChange={load} />

          <TicketLinks projectId={issue.projectId} issueId={issue.id} currentUserId={currentUserId} isLead={currentUserRole === "LEAD"} />

          <section>
            <div className="mb-3 flex gap-5 border-b border-line-strong">
              {(
                [
                  ["comments", `Comentarios (${data.comments.length})`],
                  ["activity", "Actividad"],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  onClick={() => setTab(id)}
                  className={cn(
                    "-mb-px border-b-2 pb-2 text-sm font-semibold transition-colors",
                    tab === id ? "border-rust text-ink" : "border-transparent text-ink-faint hover:text-ink-soft"
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
            {tab === "comments" ? (
              <Comments people={data.options.members} issueId={issue.id} items={data.comments} viewers={data.viewers} viewsSince={data.viewsSince} currentUserId={currentUserId} currentUserRole={currentUserRole} onChange={() => { load(); router.refresh(); }} />
            ) : (
              <Activity items={data.history} />
            )}
          </section>
        </div>

        {/* ---- columna de campos ---- */}
        <aside className="space-y-4 border-t border-line-strong bg-paper-deep p-5 md:border-l md:border-t-0">
          <Field label="Estado">
            <select
              className="field field-sm"
              value={issue.status}
              disabled={isEpic}
              onChange={(e) => patch({ status: e.target.value })}
              style={{ color: STATUS_META[issue.status].color, borderColor: STATUS_META[issue.status].color }}
            >
              {STATUSES.map((s) => (
                <option key={s} value={s}>{STATUS_META[s].label}</option>
              ))}
            </select>
            {isEpic && <p className="mt-1 text-[11px] text-ink-faint">El progreso de una épica se calcula con sus tickets.</p>}
          </Field>

          <Field label="Tipo">
            <div className="flex items-center gap-2">
              <TypeIcon type={issue.issueType} size={20} />
              <select className="field field-sm flex-1" value={issue.issueType} onChange={(e) => patch({ issueType: e.target.value })}>
                {ISSUE_TYPES.map((t) => (
                  <option key={t} value={t}>{ISSUE_TYPE_META[t].label}</option>
                ))}
              </select>
            </div>
          </Field>

          <Field label="Encargado">
            <div className="flex items-center gap-2">
              <Avatar name={issue.assignee?.name} userId={issue.assignee?.id} size={22} />
              <select className="field field-sm flex-1" value={issue.assigneeUserId ?? ""} onChange={(e) => patch({ assigneeUserId: e.target.value || null })}>
                <option value="">Sin asignar</option>
                {data.options.members.map((m) => (
                  <option key={m.id} value={m.id}>{m.name}</option>
                ))}
              </select>
            </div>
            {issue.assigneeUserId !== currentUserId && (
              <button className="mt-1 text-[11px] text-moss-ink hover:underline" onClick={() => patch({ assigneeUserId: currentUserId })}>
                Asignármelo
              </button>
            )}
          </Field>

          <Field label="Involucrados">
            <Involved
              issueId={issue.id}
              people={data.options.members}
              current={data.involved ?? []}
              onChange={load}
            />
          </Field>

          <Field label="Reportado por">
            <div className="flex items-center gap-2 text-sm text-ink-soft">
              <Avatar name={issue.reporter?.name} userId={issue.reporter?.id} size={22} />
              {issue.reporter?.name ?? "—"}
            </div>
          </Field>

          <Field label="Visto por">
            <SeenBy viewers={data.viewers} expected={[issue.assignee, ...data.involved]} createdAt={issue.createdAt} since={data.viewsSince} currentUserId={currentUserId} />
          </Field>

          <Field label="Prioridad">
            <div className="flex items-center gap-2">
              <PriorityIcon priority={issue.priority} size={18} />
              <select className="field field-sm flex-1" value={issue.priority} onChange={(e) => patch({ priority: e.target.value })}>
                {PRIORITIES.map((p) => (
                  <option key={p} value={p}>{PRIORITY_META[p].label}</option>
                ))}
              </select>
            </div>
          </Field>

          {!isEpic && (
            <Field label="Story points">
              <select
                className="field field-sm"
                value={issue.storyPoints ?? ""}
                onChange={(e) => patch({ storyPoints: e.target.value === "" ? null : Number(e.target.value) })}
              >
                <option value="">Sin estimar</option>
                {STORY_POINT_OPTIONS.map((p) => (
                  <option key={p} value={p}>{p}</option>
                ))}
              </select>
            </Field>
          )}

          {!isEpic && (
            <Field label="Sprint">
              <select className="field field-sm" value={issue.sprintId ?? ""} onChange={(e) => patch({ sprintId: e.target.value || null })}>
                <option value="">Backlog</option>
                {data.options.sprints.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}{s.state === "ACTIVE" ? " (activo)" : ""}</option>
                ))}
              </select>
            </Field>
          )}

          {canHaveParent && (
            <Field label="Historia">
              <select className="field field-sm" value={issue.parentId ?? ""} onChange={(e) => patch({ parentId: e.target.value || null })}>
                <option value="">Sin historia</option>
                {data.options.stories.map((st) => (
                  <option key={st.id} value={st.id}>{data.project?.key}-{st.number} {st.title}</option>
                ))}
              </select>
            </Field>
          )}

          {!isEpic && (
            <Field label="Épica">
              <select className="field field-sm" value={issue.epicId ?? ""} onChange={(e) => patch({ epicId: e.target.value || null })}>
                <option value="">Sin épica</option>
                {data.options.epics.map((e) => (
                  <option key={e.id} value={e.id}>{data.project?.key}-{e.number} {e.title}</option>
                ))}
              </select>
            </Field>
          )}

          {isEpic && (
            <Field label="Color de la épica">
              <input type="color" className="h-9 w-full cursor-pointer border border-line bg-paper-deep rounded-lg" value={issue.epicColor ?? "#8b5cf6"} onChange={(e) => patch({ epicColor: e.target.value })} />
            </Field>
          )}

          <Field label="Fecha límite">
            <input
              type="date"
              className="field field-sm"
              value={issue.dueDate ? issue.dueDate.slice(0, 10) : ""}
              onChange={(e) => patch({ dueDate: e.target.value || null })}
            />
          </Field>

          <Labels labels={issue.labels} onChange={(labels) => patch({ labels })} />

          <div className="space-y-0.5 border-t border-line-strong pt-3 text-[11px] text-ink-faint">
            <p>Creado {formatDateTime(issue.createdAt)}</p>
            <p>Actualizado {timeAgo(issue.updatedAt)}</p>
          </div>
        </aside>
      </div>
    </div>
  );
}

function DrawerHeader({
  issueKey,
  projectName,
  issueType,
  onClose,
  onDelete,
}: {
  issueKey: string;
  projectName?: string;
  issueType?: IssueType;
  onClose: () => void;
  onDelete?: () => void;
}) {
  const toast = useToast();
  return (
    <div className="flex items-center gap-3 border-b border-line px-5 py-3">
      {issueType && <TypeIcon type={issueType} size={20} />}
      <button
        className="font-mono text-sm font-bold text-ink hover:text-moss-ink"
        title="Copiar link del ticket"
        onClick={() => {
          navigator.clipboard?.writeText(`${window.location.origin}${window.location.pathname}?issue=${issueKey}`).then(
            () => toast.success("Link copiado"),
            () => toast.error("No se pudo copiar el link")
          );
        }}
      >
        {issueKey}
      </button>
      {projectName && <span className="truncate text-xs text-ink-faint">{projectName}</span>}
      <div className="ml-auto flex items-center gap-1">
        {onDelete && (
          <button onClick={onDelete} className="p-1.5 text-ink-faint hover:text-danger" aria-label="Borrar ticket" title="Borrar ticket">
            <TrashIcon size={18} />
          </button>
        )}
        <button onClick={onClose} className="p-1.5 text-ink-faint hover:text-ink" aria-label="Cerrar" title="Cerrar (Esc)">
          <XIcon size={20} />
        </button>
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="mb-1 text-[10px] font-extrabold uppercase tracking-[0.12em] text-ink-faint">{label}</p>
      {children}
    </div>
  );
}

function EditableTitle({ value, onSave }: { value: string; onSave: (v: string) => void }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);

  function commit() {
    setEditing(false);
    const next = draft.trim();
    if (next && next !== value) onSave(next);
    else setDraft(value);
  }

  if (editing) {
    return (
      <input
        autoFocus
        className="field font-display text-xl font-bold"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") commit();
          if (e.key === "Escape") {
            setDraft(value);
            setEditing(false);
          }
        }}
      />
    );
  }
  return (
    <h2
      className="-mx-2 cursor-text border border-transparent px-2 py-1 font-display text-xl font-bold leading-snug text-ink hover:border-line-strong md:text-2xl rounded-md"
      onClick={() => setEditing(true)}
      title="Click para editar"
    >
      {value}
    </h2>
  );
}

function DescriptionEditor({ value, onSave }: { value: string; onSave: (v: string) => void }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);

  function save() {
    setEditing(false);
    if (draft !== value) onSave(draft);
  }

  return (
    <section>
      <h3 className="mb-2 font-display text-sm font-bold text-ink">Descripción</h3>
      {editing ? (
        <div className="space-y-2">
          <textarea
            autoFocus
            rows={7}
            className="field"
            placeholder="Contá qué hay que hacer, criterios de aceptación, links…"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) save();
            }}
          />
          <div className="flex gap-2">
            <button className="btn-primary btn-sm" onClick={save}>Guardar</button>
            <button className="btn-ghost btn-sm" onClick={() => { setDraft(value); setEditing(false); }}>Cancelar</button>
            <span className="ml-auto self-center text-[11px] text-ink-faint">Ctrl+Enter guarda</span>
          </div>
        </div>
      ) : (
        <div
          className="min-h-[3.5rem] cursor-text border border-transparent px-2 py-1.5 -mx-2 text-sm leading-relaxed text-ink-soft hover:border-line-strong rounded-md"
          onClick={(e) => {
            // Un clic en un enlace lo abre; en cualquier otra parte, edita.
            if ((e.target as HTMLElement).closest("a")) return;
            setEditing(true);
          }}
        >
          {value ? <Markdown text={value} /> : <span className="text-ink-faint">Agrega una descripción… (admite **negrita**, listas y enlaces)</span>}
        </div>
      )}
    </section>
  );
}

// Definition of Ready: qué falta para poder empezar este ticket.
// Definition of Ready de ESTE ticket. Parte de la lista del proyecto, pero cada ticket la ajusta:
// puede marcar "no aplica" en un ítem del proyecto y agregar ítems propios.
function ReadyChecklist({ template, extra, off, done, onChange, settingsHref }: { template: string[]; extra: string[]; off: string[]; done: string[]; onChange: (p: { readyDone?: string[]; readyExtra?: string[]; readyOff?: string[] }) => void; settingsHref: string }) {
  const [draft, setDraft] = useState("");
  const items = effectiveReadyItems(template, extra, off);
  const covered = items.filter((i) => done.includes(i)).length;
  const ready = items.length > 0 && covered === items.length;
  const offItems = template.filter((i) => off.includes(i));
  const custom = template.length > 0 || extra.length > 0 || off.length > 0;

  // Se conservan los marcados de ítems que ya no están en la lista para no perder el dato.
  const toggle = (item: string) => onChange({ readyDone: done.includes(item) ? done.filter((d) => d !== item) : [...done, item] });
  const addOwn = () => {
    const text = draft.trim();
    if (!text || items.includes(text)) return setDraft("");
    setDraft("");
    onChange({ readyExtra: [...extra, text], readyOff: off.filter((o) => o !== text) });
  };
  const removeOwn = (item: string) => onChange({ readyExtra: extra.filter((e) => e !== item), readyDone: done.filter((d) => d !== item) });

  return (
    <section>
      <h3 className="mb-2 flex flex-wrap items-center gap-2 font-display text-sm font-bold text-ink">
        Definition of Ready {items.length > 0 && <span className="font-mono text-ink-faint">({covered}/{items.length})</span>}
        {items.length > 0 && <span className={`lozenge ${ready ? "text-moss-ink" : "text-warn"}`}>{ready ? "Listo para empezar" : "Falta información"}</span>}
      </h3>
      <p className="mb-2 text-xs text-ink-faint">
        Lo que este ticket necesita para poder empezar. Parte de la lista del{" "}
        <a href={settingsHref} className="font-semibold text-rust hover:underline">proyecto</a>
        {custom ? ": quita lo que aquí no aplica y agrega lo propio de este ticket." : ". Agrega lo que este ticket necesite."}
      </p>
      <ul className="space-y-1.5">
        {items.map((item) => {
          const own = extra.includes(item) && !template.includes(item);
          return (
            <li key={item} className="flex items-stretch gap-1.5">
              <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 border border-line-strong px-2.5 py-1.5 text-sm text-ink hover:border-moss rounded-md">
                <input type="checkbox" className="h-4 w-4 shrink-0 accent-moss" checked={done.includes(item)} onChange={() => toggle(item)} />
                <span className="min-w-0 flex-1 break-words">{item}</span>
                {own && <span className="lozenge shrink-0 text-ink-soft">propio</span>}
              </label>
              <button
                type="button"
                className="shrink-0 rounded-md border border-line px-2 text-xs text-ink-faint hover:border-danger hover:text-danger"
                title={own ? "Quitar este ítem" : "No aplica a este ticket"}
                onClick={() => (own ? removeOwn(item) : onChange({ readyOff: [...off, item], readyDone: done.filter((d) => d !== item) }))}
              >
                {own ? "Quitar" : "No aplica"}
              </button>
            </li>
          );
        })}
      </ul>
      {items.length === 0 && <p className="mb-1 text-xs text-ink-faint">Este ticket no tiene requisitos todavía: puede empezar cuando quieras.</p>}
      <div className="mt-2 flex gap-1.5">
        <input className="field-sm min-w-0 flex-1" placeholder="Agregar un requisito para este ticket…" maxLength={200} value={draft} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addOwn(); } }} aria-label="Nuevo requisito del ticket" />
        <button type="button" className="btn-ghost btn-sm" disabled={!draft.trim()} onClick={addOwn}>Agregar</button>
      </div>
      {offItems.length > 0 && (
        <p className="mt-2 text-xs text-ink-faint">
          No aplican a este ticket:{" "}
          {offItems.map((o, i) => (
            <span key={o}>
              {i > 0 && " · "}
              <button type="button" className="underline hover:text-ink" title="Volver a pedirlo" onClick={() => onChange({ readyOff: off.filter((x) => x !== o) })}>{o}</button>
            </span>
          ))}
        </p>
      )}
    </section>
  );
}

// Subtareas: minitareas dentro de una tarea grande (por ejemplo, en "Rehacer la landing": mejorar el diseño, hacer las animaciones…).
// Cada una tiene su casilla, y opcionalmente responsable y fecha límite; el avance se ve en la barra y en la tarjeta.
function Checklist({ items, people, linked, onChange, onOpen, onConvert }: { items: ChecklistItem[]; people: UserRef[]; linked: Record<string, { key: string; title: string; status: IssueStatus }>; onChange: (items: ChecklistItem[]) => void; onOpen: (key: string) => void; onConvert: (itemId: string) => void | Promise<void> }) {
  const [draft, setDraft] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [editText, setEditText] = useState("");
  const done = items.filter((i) => i.done).length;
  const personName = (id?: string | null) => people.find((p) => p.id === id)?.name ?? null;

  function add() {
    const text = draft.trim();
    if (!text) return;
    setDraft("");
    onChange([...items, { id: Math.random().toString(36).slice(2, 10), text, done: false }]);
  }
  const update = (id: string, patch: Partial<ChecklistItem>) => onChange(items.map((x) => (x.id === id ? { ...x, ...patch } : x)));

  return (
    <section>
      <h3 className="mb-2 font-display text-sm font-bold text-ink">
        Subtareas {items.length > 0 && <span className="font-mono text-ink-faint">({done}/{items.length})</span>}
      </h3>
      {items.length > 0 && (
        <div className="mb-2 h-1.5 overflow-hidden rounded-full bg-paper-deep" aria-hidden="true">
          <div className="h-full rounded-full bg-moss" style={{ width: `${(done / items.length) * 100}%` }} />
        </div>
      )}
      {items.length === 0 && <p className="mb-2 text-xs text-ink-faint">Divide esta tarea en pasos pequeños (por ejemplo: «mejorar el diseño», «hacer las animaciones»). Cada una se marca al terminar y puede tener responsable y fecha.</p>}
      <ul className="space-y-1.5">
        {items.map((it) => (
          <li key={it.id} className="group rounded-md border border-line px-2.5 py-2 text-sm">
            <div className="flex items-start gap-2">
              {linked[it.id] ? (
                // Ya es un ticket: su casilla sigue al estado del ticket (se marca sola cuando está Hecho).
                <input type="checkbox" className="mt-1 h-4 w-4 shrink-0 accent-moss" checked={linked[it.id].status === "DONE"} disabled title="Se marca sola cuando el ticket está Hecho" aria-label={`«${it.text}» es el ticket ${linked[it.id].key}`} readOnly />
              ) : (
                <input type="checkbox" className="mt-1 h-4 w-4 shrink-0 accent-moss" checked={it.done} onChange={() => update(it.id, { done: !it.done })} aria-label={`Marcar «${it.text}»`} />
              )}
              {editing === it.id ? (
                <input
                  autoFocus
                  className="field field-sm min-w-0 flex-1"
                  value={editText}
                  maxLength={200}
                  onChange={(e) => setEditText(e.target.value)}
                  onBlur={() => {
                    const t = editText.trim();
                    if (t && t !== it.text) update(it.id, { text: t });
                    setEditing(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") (e.target as HTMLInputElement).blur();
                    if (e.key === "Escape") setEditing(null);
                  }}
                />
              ) : (
                <button type="button" className={cn("min-w-0 flex-1 break-words text-left", it.done ? "text-ink-faint line-through" : "text-ink")} onClick={() => { setEditing(it.id); setEditText(it.text); }} title="Clic para editar">
                  {it.text}
                </button>
              )}
              {linked[it.id] ? (
                <button type="button" className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-line-strong px-1.5 py-0.5 text-[11px] font-semibold text-ink-soft hover:border-rust hover:text-rust" onClick={() => onOpen(linked[it.id].key)} title={`Abrir ${linked[it.id].key}: ${linked[it.id].title}`}>
                  <span className="font-mono">{linked[it.id].key}</span>
                  <span style={{ color: STATUS_META[linked[it.id].status]?.color }}>{STATUS_META[linked[it.id].status]?.label ?? linked[it.id].status}</span>
                </button>
              ) : (
                <button className="shrink-0 text-xs text-ink-faint hover:text-rust sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100" onClick={() => void onConvert(it.id)} title="Crear un ticket con esta subtarea; sigue relacionada con este ticket" aria-label={`Convertir «${it.text}» en ticket`}>→ ticket</button>
              )}
              <button className="shrink-0 text-xs text-ink-faint hover:text-danger sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100" onClick={() => onChange(items.filter((x) => x.id !== it.id))} aria-label={`Quitar ${it.text}`}>quitar</button>
            </div>
            <div className="mt-1.5 flex flex-wrap items-center gap-2 pl-6">
              <label className="flex items-center gap-1 text-xs text-ink-faint">
                {it.assignee ? <Avatar name={personName(it.assignee)} userId={it.assignee} size={16} /> : null}
                <select className="max-w-[9rem] rounded border border-transparent bg-transparent py-0.5 text-xs text-ink-soft hover:border-line-strong focus:border-line-strong" value={it.assignee ?? ""} onChange={(e) => update(it.id, { assignee: e.target.value || null })} aria-label={`Responsable de ${it.text}`}>
                  <option value="">Sin responsable</option>
                  {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              </label>
              <input
                type="date"
                className={cn("w-[7.5rem] rounded border border-transparent bg-transparent px-1 py-0.5 text-xs text-ink-faint hover:border-line-strong focus:border-line-strong", isOverdue(it) && "font-semibold text-danger")}
                value={it.due ?? ""}
                title={isOverdue(it) ? "Vencida" : "Fecha límite de esta subtarea"}
                aria-label={`Fecha límite de ${it.text}`}
                onChange={(e) => update(it.id, { due: e.target.value || null })}
              />
            </div>
          </li>
        ))}
      </ul>
      <input
        className="field field-sm mt-2"
        placeholder="Agregar una subtarea y Enter"
        maxLength={200}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            add();
          }
        }}
      />
    </section>
  );
}

function Labels({ labels, onChange }: { labels: string[]; onChange: (l: string[]) => void }) {
  const [draft, setDraft] = useState("");
  function add() {
    const label = draft.trim().toLowerCase().slice(0, 30);
    setDraft("");
    if (!label || labels.includes(label) || labels.length >= 10) return;
    onChange([...labels, label]);
  }
  return (
    <Field label="Etiquetas">
      <div className="flex flex-wrap gap-1.5">
        {labels.map((l) => (
          <span key={l} className="inline-flex items-center gap-1 border border-line-strong px-1.5 py-0.5 text-[11px] font-semibold text-ink-soft rounded-md">
            {l}
            <button className="text-ink-faint hover:text-danger" onClick={() => onChange(labels.filter((x) => x !== l))} aria-label={`Quitar ${l}`}>
              <XIcon size={10} />
            </button>
          </span>
        ))}
      </div>
      <input
        className="field field-sm mt-1.5"
        placeholder="Agregar etiqueta + Enter"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            add();
          }
        }}
        onBlur={add}
      />
    </Field>
  );
}

function Attachments({ issueId, items, onChange }: { issueId: string; items: Attachment[]; onChange: () => void }) {
  const toast = useToast();
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);

  // Sube varios archivos de una vez (uno tras otro): un error en uno no frena a los demás.
  async function uploadMany(files: File[]) {
    if (files.length === 0) return;
    setBusy(true);
    let ok = 0;
    for (const file of files) {
      if (file.size > MAX_ATTACHMENT_BYTES) {
        toast.error(`${file.name}: supera el máximo de ${MAX_ATTACHMENT_BYTES / (1024 * 1024)} MB`);
        continue;
      }
      const form = new FormData();
      form.append("file", file);
      try {
        const res = await fetch(`/api/issues/${issueId}/attachments`, { method: "POST", body: form });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) toast.error(`${file.name}: ${json.error || "no se pudo subir"}`);
        else ok++;
      } catch {
        toast.error(`${file.name}: no hay conexión con el servidor`);
      }
    }
    if (ok > 0) {
      toast.success(ok === 1 ? "Archivo adjuntado" : `${ok} archivos adjuntados`);
      onChange();
      router.refresh();
    }
    setBusy(false);
  }

  async function remove(a: Attachment) {
    const res = await api(`/api/attachments/${a.id}`, "DELETE");
    if (!res.ok) toast.error(res.error);
    else {
      onChange();
      router.refresh();
    }
  }

  return (
    <section>
      <div className="mb-2 flex items-center justify-between">
        <h3 className="font-display text-sm font-bold text-ink">
          Adjuntos <span className="font-mono text-ink-faint">({items.length})</span>
        </h3>
        <button className="btn-ghost btn-sm" disabled={busy} onClick={() => inputRef.current?.click()}>
          <PaperclipIcon size={14} /> {busy ? "Subiendo…" : "Adjuntar"}
        </button>
        <input ref={inputRef} type="file" multiple className="hidden" onChange={(e) => { const fs = Array.from(e.target.files ?? []); e.target.value = ""; void uploadMany(fs); }} />
      </div>
      <div
        onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => { e.preventDefault(); setDragging(false); void uploadMany(Array.from(e.dataTransfer.files)); }}
        className={cn("border border-dashed p-2 transition-colors rounded-md", dragging ? "border-rust bg-card" : "border-line-strong")}
      >
        {items.length === 0 ? (
          <p className="px-1 py-2 text-center text-xs text-ink-faint">Arrastra uno o varios archivos aquí o usa “Adjuntar” (máx. 5 MB cada uno).</p>
        ) : (
          <ul className="space-y-1">
            {items.map((a) => (
              <li key={a.id} className="flex items-center gap-2 bg-card px-2 py-1.5 text-sm">
                <PaperclipIcon size={14} className="shrink-0 text-ink-faint" />
                <a href={`/api/attachments/${a.id}`} target="_blank" rel="noreferrer" className="min-w-0 flex-1 truncate font-medium text-ink hover:text-moss-ink">
                  {a.filename}
                </a>
                <span className="shrink-0 font-mono text-[11px] text-ink-faint">{formatBytes(a.size)}</span>
                <button className="shrink-0 text-ink-faint hover:text-danger" onClick={() => remove(a)} aria-label={`Borrar ${a.filename}`}>
                  <TrashIcon size={14} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

function Comments({
  people,
  issueId,
  items,
  viewers,
  viewsSince,
  currentUserId,
  currentUserRole,
  onChange,
}: {
  people: UserRef[];
  issueId: string;
  items: Comment[];
  viewers: Viewer[];
  viewsSince: string | null;
  currentUserId: string;
  currentUserRole: string;
  onChange: () => void;
}) {
  const toast = useToast();
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState("");

  async function send() {
    const body = draft.trim();
    if (!body) return;
    setBusy(true);
    const res = await api(`/api/issues/${issueId}/comments`, "POST", { body });
    setBusy(false);
    if (!res.ok) return toast.error(res.error);
    setDraft("");
    onChange();
  }

  async function saveEdit(id: string) {
    const body = editDraft.trim();
    if (!body) return;
    const res = await api(`/api/comments/${id}`, "PATCH", { body });
    if (!res.ok) return toast.error(res.error);
    setEditingId(null);
    onChange();
  }

  async function remove(id: string) {
    const res = await api(`/api/comments/${id}`, "DELETE");
    if (!res.ok) return toast.error(res.error);
    onChange();
  }

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <MentionTextarea
          people={people}
          rows={3}
          className="field"
          placeholder="Escribe un comentario… (usa @ para avisar a alguien)"
          value={draft}
          onChange={setDraft}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) send();
          }}
        />
        <div className="flex items-center gap-2">
          <button className="btn-primary btn-sm" disabled={busy || !draft.trim()} onClick={send}>
            <CommentIcon size={14} /> Comentar
          </button>
          <span className="text-[11px] text-ink-faint">Ctrl+Enter envía</span>
        </div>
      </div>

      <ul className="space-y-3">
        {items.map((c) => {
          const mine = c.author?.id === currentUserId || currentUserRole === "LEAD";
          const seen = commentSeenBy(c, viewers, currentUserId);
          return (
            <li key={c.id} className="flex gap-3">
              <Avatar name={c.author?.name} userId={c.author?.id} size={28} />
              <div className="min-w-0 flex-1">
                <p className="text-xs">
                  <span className="font-bold text-ink">{c.author?.name ?? "Usuario eliminado"}</span>{" "}
                  <span className="text-ink-faint">{timeAgo(c.createdAt)}{c.updatedAt !== c.createdAt ? " · editado" : ""}</span>
                </p>
                {editingId === c.id ? (
                  <div className="mt-1 space-y-2">
                    <MentionTextarea people={people} rows={3} className="field" value={editDraft} onChange={setEditDraft} autoFocus />
                    <div className="flex gap-2">
                      <button className="btn-primary btn-sm" onClick={() => saveEdit(c.id)}>Guardar</button>
                      <button className="btn-ghost btn-sm" onClick={() => setEditingId(null)}>Cancelar</button>
                    </div>
                  </div>
                ) : (
                  <Markdown text={c.body} className="mt-0.5 text-sm text-ink-soft" />
                )}
                {seen.length > 0 ? (
                  <p className="mt-1 text-[11px] text-ink-faint" title={seen.map((v) => v.name).join(", ")}>✓ Visto por {namesText(seen)}</p>
                ) : c.author?.id === currentUserId && !olderThanTracking(c.createdAt, viewsSince) ? (
                  <p className="mt-1 text-[11px] text-ink-faint">Nadie más lo ha visto todavía</p>
                ) : null}
                {mine && editingId !== c.id && (
                  <p className="mt-1 flex gap-3 text-[11px]">
                    <button className="text-ink-faint hover:text-ink" onClick={() => { setEditingId(c.id); setEditDraft(c.body); }}>Editar</button>
                    <button className="text-ink-faint hover:text-danger" onClick={() => remove(c.id)}>Borrar</button>
                  </p>
                )}
              </div>
            </li>
          );
        })}
        {items.length === 0 && <p className="text-sm text-ink-faint">Todavía no hay comentarios.</p>}
      </ul>
    </div>
  );
}

function Activity({ items }: { items: HistoryRow[] }) {
  const rows = useMemo(() => items.map((h) => ({ ...h, text: describeHistory(h) })), [items]);
  if (rows.length === 0) return <p className="text-sm text-ink-faint">Sin actividad registrada.</p>;
  return (
    <ul className="relative space-y-3 border-l border-line-strong pl-4">
      {rows.map((h) => (
        <li key={h.id} className="relative text-sm">
          <span className="absolute -left-[21px] top-1.5 h-2.5 w-2.5 border border-line bg-rust rounded-md" />
          <p className="text-ink">
            <span className="font-bold">{h.changedByName ?? "Alguien"}</span> · {h.text.label.toLowerCase()}
            {h.text.detail ? <span className="text-ink-soft"> {h.text.detail.replace(/^«.*?» — /, "")}</span> : null}
          </p>
          <p className="text-[11px] text-ink-faint">{timeAgo(h.changedAt)}</p>
        </li>
      ))}
    </ul>
  );
}


// Crea tareas, bugs (y, en una épica, historias) directo desde la card, ya asociados al padre.
function QuickChild({ projectId, parentId, isEpic, epicId, onCreated }: { projectId: string; parentId: string; isEpic: boolean; epicId: string | null; onCreated: () => void }) {
  const toast = useToast();
  const [title, setTitle] = useState("");
  const [type, setType] = useState<"TASK" | "BUG" | "STORY">("TASK");
  const [busy, setBusy] = useState(false);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    const t = title.trim();
    if (!t || busy) return;
    setBusy(true);
    // Una historia cuelga de la épica; tareas y bugs, de la historia (y heredan su épica).
    const body = isEpic ? { title: t, issueType: type, epicId: parentId } : { title: t, issueType: type, parentId, ...(epicId ? { epicId } : {}) };
    const res = await api(`/api/projects/${projectId}/issues`, "POST", body);
    setBusy(false);
    if (!res.ok) return toast.error(res.error);
    setTitle("");
    onCreated();
  }

  return (
    <form onSubmit={add} className="mb-2 flex gap-2">
      <select className="field-sm" value={type} onChange={(e) => setType(e.target.value as "TASK" | "BUG" | "STORY")} aria-label="Tipo">
        <option value="TASK">Tarea</option>
        <option value="BUG">Bug</option>
        {isEpic && <option value="STORY">Historia</option>}
      </select>
      <input className="field min-w-0 flex-1" placeholder={isEpic ? "Nuevo ticket de la épica… (Enter)" : "Nueva tarea o bug de la historia… (Enter)"} value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} />
      <button className="btn-primary btn-sm" disabled={busy || !title.trim()}>Agregar</button>
    </form>
  );
}


// Quién más abrió el ticket, con la hora de su última visita, y a quién de los que deberían conocerlo le falta abrirlo.
function SeenBy({ viewers, expected, createdAt, since, currentUserId }: { viewers: Viewer[]; expected: Array<UserRef | null>; createdAt: string; since: string | null; currentUserId: string }) {
  const others = viewers.filter((v) => v.id !== currentUserId);
  const missing = notOpenedBy(expected, viewers, currentUserId);
  const old = olderThanTracking(createdAt, since);
  return (
    <div className="space-y-1.5 text-xs">
      {others.length === 0 && missing.length === 0 && <p className="text-ink-faint">Nadie más lo ha abierto{old ? " desde que se registran las visitas" : " todavía"}.</p>}
      {others.length > 0 && (
        <ul className="max-h-40 space-y-1 overflow-y-auto">
          {others.map((v) => (
            <li key={v.id} className="flex items-center gap-1.5 text-ink-soft" title={`Última vez: ${formatDateTime(v.lastSeenAt)}`}>
              <Avatar name={v.name} userId={v.id} size={18} />
              <span className="min-w-0 flex-1 truncate">{v.name}</span>
              <span className="shrink-0 text-[11px] text-ink-faint">{timeAgo(v.lastSeenAt)}</span>
            </li>
          ))}
        </ul>
      )}
      {missing.length > 0 && (
        <p className="text-warn" title={missing.map((p) => p.name).join(", ")}>
          {old && since ? `Sin abrir desde el ${formatDateTime(since)}` : "Sin abrir todavía"}: {namesText(missing)}
        </p>
      )}
    </div>
  );
}

// Varias personas involucradas en un ticket (además del responsable): reciben aviso de comentarios y menciones.
function Involved({ issueId, people, current, onChange }: { issueId: string; people: UserRef[]; current: UserRef[]; onChange: () => void }) {
  const toast = useToast();
  async function save(ids: string[]) {
    const res = await api(`/api/issues/${issueId}/involved`, "PUT", { userIds: ids });
    if (!res.ok) return toast.error(res.error);
    onChange();
  }
  const ids = current.map((u) => u.id);
  const available = people.filter((p) => !ids.includes(p.id));
  return (
    <div className="space-y-1.5">
      {current.length > 0 && (
        <ul className="flex flex-wrap gap-1">
          {current.map((u) => (
            <li key={u.id} className="flex items-center gap-1 rounded-full border border-line-strong bg-surface py-0.5 pl-1 pr-2 text-xs text-ink">
              <Avatar name={u.name} userId={u.id} size={16} />
              {u.name}
              <button className="ml-0.5 text-ink-faint hover:text-danger" aria-label={`Quitar a ${u.name}`} onClick={() => save(ids.filter((x) => x !== u.id))}>×</button>
            </li>
          ))}
        </ul>
      )}
      {available.length > 0 && (
        <select className="field field-sm" value="" onChange={(e) => e.target.value && save([...ids, e.target.value])} aria-label="Agregar involucrado">
          <option value="">+ Agregar persona…</option>
          {available.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      )}
    </div>
  );
}


// Enlaces (Drive, Figma…) de este ticket. Se guardan en la sección Archivos del proyecto, asociados al ticket.
type TicketResource = { id: string; kind: "FILE" | "LINK"; title: string; url: string | null; service: string | null; uploadedBy: { id: string; name: string } | null };
function TicketLinks({ projectId, issueId, currentUserId, isLead }: { projectId: string; issueId: string; currentUserId: string; isLead: boolean }) {
  const toast = useToast();
  const [items, setItems] = useState<TicketResource[]>([]);
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const res = await api<TicketResource[]>(`/api/projects/${projectId}/resources?task=${issueId}`);
    if (res.ok) setItems(res.data);
  }, [projectId, issueId]);
  useEffect(() => {
    void load();
  }, [load]);

  async function add() {
    const value = url.trim();
    if (!value || busy) return;
    setBusy(true);
    const res = await api(`/api/projects/${projectId}/resources`, "POST", { url: value, taskId: issueId });
    setBusy(false);
    if (!res.ok) return toast.error(res.error);
    setUrl("");
    void load();
  }

  async function remove(id: string) {
    const res = await api(`/api/resources/${id}`, "DELETE");
    if (!res.ok) return toast.error(res.error);
    void load();
  }

  return (
    <section>
      <h3 className="mb-2 font-display text-sm font-bold text-ink">
        Enlaces y documentos {items.length > 0 && <span className="font-mono text-ink-faint">({items.length})</span>}
      </h3>
      {items.length > 0 && (
        <ul className="mb-2 space-y-1.5">
          {items.map((r) => (
            <li key={r.id} className="flex items-center gap-2 rounded-md border border-line-strong px-2.5 py-1.5 text-sm">
              <span className="shrink-0 rounded border border-blue px-1 text-[10px] font-bold uppercase text-blue">{r.kind === "LINK" ? r.service ?? "Enlace" : "Archivo"}</span>
              <a href={r.kind === "LINK" ? r.url! : `/api/resources/${r.id}/file`} target="_blank" rel="noopener noreferrer" className="min-w-0 flex-1 truncate font-medium text-ink hover:text-rust hover:underline">{r.title}</a>
              {(r.uploadedBy?.id === currentUserId || isLead) && (
                <button className="text-xs text-ink-faint hover:text-danger" onClick={() => remove(r.id)} aria-label={`Quitar ${r.title}`}>quitar</button>
              )}
            </li>
          ))}
        </ul>
      )}
      <input
        className="field field-sm"
        placeholder="Pega un enlace (Drive, Figma…) y Enter"
        value={url}
        onChange={(e) => setUrl(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            void add();
          }
        }}
      />
      <p className="mt-1 text-[11px] text-ink-faint">Para subir archivos o ver todo con etiquetas, usa la pestaña <a href={`/projects/${projectId}/files`} className="font-semibold text-rust hover:underline">Archivos</a>.</p>
    </section>
  );
}
