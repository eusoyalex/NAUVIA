'use client';
import { useEffect, useMemo, useState } from 'react';
import { createClient } from '@/lib/supabase';
import { CheckCircle2, Circle, ListChecks, Plus, Trash2 } from 'lucide-react';

export type CourseTopic = {
  id: string;
  week: number | null;
  title: string;
  completed: boolean;
};

const field = 'rounded-lg border border-line bg-paper px-3 py-2 text-sm outline-none focus:border-accent';
const card = 'rounded-2xl border border-line bg-white p-5 sm:p-7';

export function normalizeTopics(raw: unknown): CourseTopic[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item, idx) => {
      if (!item || typeof item !== 'object') return null;
      const obj = item as Record<string, unknown>;
      const title = typeof obj.title === 'string' ? obj.title.replace(/\s+/g, ' ').trim().slice(0, 160) : '';
      if (!title) return null;
      const rawWeek = obj.week;
      const week =
        typeof rawWeek === 'number' && Number.isFinite(rawWeek) && rawWeek >= 1 && rawWeek <= 60
          ? Math.round(rawWeek)
          : null;
      const id = typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : `t-${idx + 1}-${title.slice(0, 12)}`;
      return {
        id,
        week,
        title,
        completed: Boolean(obj.completed),
      };
    })
    .filter(Boolean) as CourseTopic[];
}

export default function TopicChecklist({
  courseId,
  initialTopics,
  onUpdated,
}: {
  courseId: string;
  initialTopics: unknown;
  onUpdated?: () => void;
}) {
  const [topics, setTopics] = useState<CourseTopic[]>(() => normalizeTopics(initialTopics));
  const [newWeek, setNewWeek] = useState('');
  const [newTitle, setNewTitle] = useState('');
  const [filter, setFilter] = useState<'all' | 'pending' | 'done'>('all');
  const [statusMsg, setStatusMsg] = useState('');

  useEffect(() => {
    setTopics(normalizeTopics(initialTopics));
  }, [initialTopics]);

  async function persistTopics(nextTopics: CourseTopic[], msg?: string) {
    setTopics(nextTopics);
    setStatusMsg('');
    try {
      const db = createClient();
      const { data: current } = await db.from('courses').select('syllabus').eq('id', courseId).single();
      const existingSyllabus =
        current && typeof (current as any).syllabus === 'object' && (current as any).syllabus !== null
          ? ((current as any).syllabus as Record<string, unknown>)
          : {};
      const { error } = await db
        .from('courses')
        .update({
          syllabus: {
            ...existingSyllabus,
            topics: nextTopics,
          },
          updated_at: new Date().toISOString(),
        })
        .eq('id', courseId);
      if (error) throw error;
      if (msg) setStatusMsg(msg);
      onUpdated?.();
    } catch (e) {
      setStatusMsg(e instanceof Error ? e.message : 'Guardado localmente; revisa tu conexión.');
    }
  }

  function toggleTopic(id: string) {
    const next = topics.map((t) => (t.id === id ? { ...t, completed: !t.completed } : t));
    void persistTopics(next);
  }

  function addTopic(e: React.FormEvent) {
    e.preventDefault();
    const cleanTitle = newTitle.replace(/\s+/g, ' ').trim();
    if (!cleanTitle) return;
    const parsedWeek = newWeek.trim() === '' ? null : Number(newWeek);
    const weekVal =
      parsedWeek !== null && Number.isFinite(parsedWeek) && parsedWeek >= 1 && parsedWeek <= 60
        ? Math.round(parsedWeek)
        : null;
    const item: CourseTopic = {
      id: `topic-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      week: weekVal,
      title: cleanTitle,
      completed: false,
    };
    setNewTitle('');
    setNewWeek('');
    void persistTopics([...topics, item], 'Tema agregado al checklist.');
  }

  function deleteTopic(id: string) {
    const next = topics.filter((t) => t.id !== id);
    void persistTopics(next, 'Tema eliminado.');
  }

  const completedCount = topics.filter((t) => t.completed).length;
  const pct = topics.length > 0 ? Math.round((completedCount / topics.length) * 100) : 0;

  const visibleTopics = useMemo(() => {
    return topics.filter((t) => {
      if (filter === 'pending') return !t.completed;
      if (filter === 'done') return t.completed;
      return true;
    });
  }, [topics, filter]);

  const groupedByWeek = useMemo(() => {
    const groups: { weekLabel: string; items: CourseTopic[] }[] = [];
    const map = new Map<string, CourseTopic[]>();
    for (const t of visibleTopics) {
      const key = t.week !== null ? `Semana ${t.week}` : 'Temas generales';
      if (!map.has(key)) {
        const arr: CourseTopic[] = [];
        map.set(key, arr);
        groups.push({ weekLabel: key, items: arr });
      }
      map.get(key)!.push(t);
    }
    return groups;
  }, [visibleTopics]);

  return (
    <section className={`mt-6 ${card}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <ListChecks className="text-accent" size={19} />
            <h2 className="text-lg font-semibold">Checklist de temas del sílabo</h2>
          </div>
          <p className="mt-1 text-sm text-muted">
            Se arma automáticamente al leer tu sílabo con IA y puedes marcar lo que ya avanzaste.
          </p>
        </div>
        <div className="rounded-xl bg-paper px-3.5 py-2 text-right">
          <p className="text-xs text-muted">Avance del temario</p>
          <p className="text-base font-semibold text-accent">
            {completedCount}/{topics.length} ({pct}%)
          </p>
        </div>
      </div>

      {topics.length > 0 && (
        <div className="mt-4">
          <div className="h-2 w-full overflow-hidden rounded-full bg-paper">
            <div
              className="h-full rounded-full bg-accent transition-all duration-300"
              style={{ width: `${pct}%` }}
            />
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setFilter('all')}
              className={`rounded-full px-3 py-1 text-xs font-medium ${
                filter === 'all' ? 'bg-ink text-white' : 'bg-paper text-muted hover:text-ink'
              }`}
            >
              Todos ({topics.length})
            </button>
            <button
              type="button"
              onClick={() => setFilter('pending')}
              className={`rounded-full px-3 py-1 text-xs font-medium ${
                filter === 'pending' ? 'bg-ink text-white' : 'bg-paper text-muted hover:text-ink'
              }`}
            >
              Pendientes ({topics.length - completedCount})
            </button>
            <button
              type="button"
              onClick={() => setFilter('done')}
              className={`rounded-full px-3 py-1 text-xs font-medium ${
                filter === 'done' ? 'bg-ink text-white' : 'bg-paper text-muted hover:text-ink'
              }`}
            >
              Completados ({completedCount})
            </button>
          </div>
        </div>
      )}

      <form onSubmit={addTopic} className="mt-5 grid gap-2 sm:grid-cols-[110px_1fr_auto]">
        <input
          type="number"
          min={1}
          max={60}
          value={newWeek}
          onChange={(e) => setNewWeek(e.target.value)}
          placeholder="Semana"
          aria-label="Semana del tema"
          className={field}
        />
        <input
          type="text"
          value={newTitle}
          onChange={(e) => setNewTitle(e.target.value)}
          placeholder="Agregar tema o subtema..."
          aria-label="Título del tema"
          className={field}
        />
        <button
          type="submit"
          className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-ink px-4 py-2 text-sm font-medium text-white hover:bg-accent"
        >
          <Plus size={16} /> Añadir tema
        </button>
      </form>

      {statusMsg && (
        <p role="status" className="mt-3 rounded-xl bg-[#EEF4EF] px-3 py-2 text-xs text-accent">
          {statusMsg}
        </p>
      )}

      {topics.length === 0 ? (
        <p className="mt-5 rounded-xl bg-paper p-4 text-sm text-muted">
          Aún no hay temas cargados. Sube el sílabo en la pestaña <strong>Sílabo</strong> para que la IA organice el temario o agrega temas arriba.
        </p>
      ) : visibleTopics.length === 0 ? (
        <p className="mt-5 rounded-xl bg-paper p-4 text-sm text-muted">
          No hay temas en este filtro.
        </p>
      ) : (
        <div className="mt-5 space-y-5">
          {groupedByWeek.map((group) => (
            <div key={group.weekLabel} className="rounded-xl border border-line p-4">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-muted">
                {group.weekLabel}
              </h3>
              <ul className="mt-3 space-y-2">
                {group.items.map((t) => (
                  <li
                    key={t.id}
                    className="flex items-center justify-between gap-3 rounded-lg bg-paper px-3 py-2.5 text-sm"
                  >
                    <button
                      type="button"
                      onClick={() => toggleTopic(t.id)}
                      className="flex min-w-0 flex-1 items-center gap-3 text-left"
                    >
                      {t.completed ? (
                        <CheckCircle2 className="shrink-0 text-accent" size={18} />
                      ) : (
                        <Circle className="shrink-0 text-muted" size={18} />
                      )}
                      <span
                        className={`truncate ${
                          t.completed ? 'text-muted line-through' : 'font-medium text-ink'
                        }`}
                      >
                        {t.title}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteTopic(t.id)}
                      aria-label={`Eliminar ${t.title}`}
                      className="rounded-lg p-1.5 text-muted hover:bg-white hover:text-red-600"
                    >
                      <Trash2 size={15} />
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
