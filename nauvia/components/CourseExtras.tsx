'use client';
import { useEffect, useMemo, useState } from 'react';
import { createClient } from '@/lib/supabase';
import type { Assessment } from '@/lib/grades';
import { describeRule, requiredSubstituteWithRules, type ParsedRules } from '@/lib/rules';
import { buildStudyPlan } from '@/lib/studyplan';
import { CalendarDays, Loader2, ShieldCheck } from 'lucide-react';

const field = 'rounded-lg border border-line bg-paper px-3 py-2 text-sm outline-none focus:border-accent';
const card = 'rounded-2xl border border-line bg-white p-5 sm:p-7';
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

/** Créditos del curso, usados para el promedio ponderado del historial. */
export function CreditsEditor({ courseId, credits, onSaved }: { courseId: string; credits: number | null; onSaved: (v: number | null) => void }) {
  const [value, setValue] = useState(credits === null ? '' : String(credits));
  const [msg, setMsg] = useState('');
  useEffect(() => setValue(credits === null ? '' : String(credits)), [credits]);
  async function save() {
    const v = value.trim() === '' ? null : Number(value);
    if (v !== null && (!Number.isFinite(v) || v <= 0 || v > 30)) { setMsg('Los créditos deben estar entre 0.5 y 30.'); return; }
    try {
      const { error } = await createClient().from('courses').update({ credits: v, updated_at: new Date().toISOString() }).eq('id', courseId);
      if (error) throw error; onSaved(v); setMsg('Créditos guardados.');
    } catch (e) { setMsg(e instanceof Error ? e.message : 'No se pudo guardar (¿ejecutaste el SQL actualizado?).'); }
  }
  return <div className="mt-4 flex flex-wrap items-center gap-3 rounded-2xl border border-line bg-white px-5 py-3">
    <label htmlFor="credits" className="text-sm font-medium">Créditos del curso</label>
    <input id="credits" type="number" min="0.5" max="30" step="0.5" value={value} onChange={e => setValue(e.target.value)} placeholder="—" className={`${field} w-24`} />
    <button onClick={save} className="rounded-lg bg-ink px-3 py-2 text-sm text-white">Guardar</button>
    <span className="text-xs text-muted">{msg || 'Se usan para tu promedio ponderado en el historial.'}</span>
  </div>;
}

/** Resumen de reglas activas del sílabo que afectan los cálculos. */
export function ActiveRulesNote({ saved }: { saved: { type: string; description: string; params?: any; enabled?: boolean }[] }) {
  const active = saved.filter(r => r.params && r.enabled !== false && r.type !== 'asistencia_minima');
  if (!active.length) return null;
  return <div className="mt-5 rounded-xl bg-[#EEF4EF] p-4 text-sm"><p className="flex items-center gap-2 font-medium text-accent"><ShieldCheck size={16}/> Reglas de tu sílabo aplicadas en estos cálculos</p>
    <ul className="mt-2 list-disc space-y-1 pl-5 text-muted">{active.map((r, i) => <li key={i}>{describeRule(r as any)}</li>)}</ul></div>;
}

/** Sustitutorio calculado con la regla extraída del sílabo. */
export function RuleSubstitute({ items, rules, target }: { items: Assessment[]; rules: ParsedRules; target: number }) {
  const res = useMemo(() => requiredSubstituteWithRules(items, rules, target), [items, rules, target]);
  return <div className={card}>
    <div className="flex items-center gap-2"><ShieldCheck className="text-accent" size={19}/><h2 className="text-lg font-semibold">Sustitutorio según tu sílabo</h2></div>
    <p className="mt-2 text-sm text-muted">{rules.substitute?.replaces === 'named' ? `Reemplaza la nota más baja entre: ${rules.substitute.names.join(', ')}.` : 'Reemplaza la nota más baja.'}{rules.substitute?.onlyIfHigher ? ' Solo cuenta si mejora la nota.' : ''}</p>
    {res === null ? <p className="mt-4 rounded-xl bg-paper p-4 text-sm text-muted">Registra todas las notas del curso para calcular cuánto necesitas en el sustitutorio.</p>
      : res.alreadyPasses ? <p className="mt-4 rounded-xl bg-[#EEF4EF] p-4 text-sm text-accent">Con tus notas actuales tu final es <strong>{res.currentRounded}</strong>{res.currentRounded !== res.currentRaw ? ` (${res.currentRaw.toFixed(2)} sin redondear)` : ''} y ya alcanzas la meta de {target}. No necesitas sustitutorio.</p>
      : res.feasible ? <div className="mt-4 rounded-xl bg-paper p-4 text-sm"><p>Tu final actual es <strong>{res.currentRounded}</strong> ({res.currentRaw.toFixed(2)} sin redondear), por debajo de la meta de {target}.</p>
          <p className="mt-2 text-2xl font-semibold">Necesitas al menos {res.required} en el sustitutorio</p>
          <p className="mt-2 text-muted">Reemplazaría tu nota de <strong className="text-ink">{res.replacedName}</strong> y tu final quedaría en {res.resultRounded}.</p></div>
      : <p className="mt-4 rounded-xl bg-red-50 p-4 text-sm text-red-800">Con la regla del sílabo, ni siquiera un 20 en el sustitutorio te lleva a la meta de {target} (final actual: {res.currentRounded}).</p>}
    <p className="mt-3 text-xs text-muted">Regla leída de tu sílabo: confirma que coincida con lo que indique tu docente antes de decidir.</p>
  </div>;
}

type EventRow = { id: string; title: string; kind: string; starts_at: string };
type Syl = { topics?: { week: number | null; title: string }[]; exams?: { title: string; date?: string; from_week: number | null; to_week: number | null }[] } | null;

/** Plan de estudio: reparte el temario en tareas con fecha hasta el examen. */
export function StudyPlanPanel({ courseId }: { courseId: string }) {
  const [events, setEvents] = useState<EventRow[]>([]);
  const [syl, setSyl] = useState<Syl>(null);
  const [loading, setLoading] = useState(true);
  const [examId, setExamId] = useState('');
  const [from, setFrom] = useState(1); const [to, setTo] = useState(1);
  const [dpw, setDpw] = useState<7 | 5 | 3 | 2>(5);
  const [busy, setBusy] = useState(false); const [msg, setMsg] = useState(''); const [err, setErr] = useState('');

  useEffect(() => { (async () => {
    try {
      const db = createClient();
      const [{ data: ev }, { data: c }] = await Promise.all([
        db.from('academic_events').select('id,title,kind,starts_at').eq('course_id', courseId).gte('starts_at', new Date().toISOString()).order('starts_at'),
        db.from('courses').select('syllabus').eq('id', courseId).single(),
      ]);
      const list = ((ev ?? []) as EventRow[]).filter(e => e.kind !== 'Otro');
      setEvents(list); setSyl(((c as any)?.syllabus ?? null) as Syl); if (list[0]) setExamId(list[0].id);
    } catch { /* sin datos */ } finally { setLoading(false); }
  })(); }, [courseId]);

  const topics = useMemo(() => (syl?.topics ?? []).map((t, i) => ({ week: t.week ?? i + 1, title: t.title })), [syl]);
  const maxWeek = topics.reduce((m, t) => Math.max(m, t.week), 1);
  const exam = events.find(e => e.id === examId);
  // Al cambiar de examen, usa las semanas que indicó el sílabo (si las dio) o todo el temario.
  useEffect(() => {
    if (!exam) return;
    const m = syl?.exams?.find(x => x.title.trim().toLowerCase() === exam.title.trim().toLowerCase() && x.from_week && x.to_week);
    setFrom(m?.from_week ?? 1); setTo(Math.min(maxWeek, m?.to_week ?? maxWeek));
  }, [examId, exam?.title, syl, maxWeek]); // eslint-disable-line react-hooks/exhaustive-deps

  const examDay = exam ? (() => { const d = new Date(exam.starts_at); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; })() : '';
  const chosen = topics.filter(t => t.week >= from && t.week <= to).map(t => t.title);
  const plan = useMemo(() => exam && chosen.length ? buildStudyPlan({ topics: chosen, examDate: examDay, today: today(), daysPerWeek: dpw }) : [], [exam, chosen.join('|'), examDay, dpw]); // eslint-disable-line react-hooks/exhaustive-deps
  const prefix = exam ? `[Plan ${exam.title}]` : '';

  async function create() {
    if (!exam || !plan.length) return;
    setBusy(true); setErr(''); setMsg('');
    try {
      const db = createClient(); const { data: { user } } = await db.auth.getUser(); if (!user) throw new Error('Sesión expirada.');
      const { data: old } = await db.from('academic_tasks').select('id,title,completed').eq('course_id', courseId);
      const prev = ((old ?? []) as { id: string; title: string; completed: boolean }[]).filter(t => t.title.startsWith(prefix) && !t.completed);
      if (prev.length && !window.confirm(`Ya hay ${prev.length} tareas pendientes de un plan anterior para este examen. ¿Reemplazarlas?`)) { setBusy(false); return; }
      for (const t of prev) { const { error } = await db.from('academic_tasks').delete().eq('id', t.id); if (error) throw error; }
      const { error } = await db.from('academic_tasks').insert(plan.map(p => ({ user_id: user.id, course_id: courseId, title: `${prefix} ${p.title}`.slice(0, 200), description: null, due_at: new Date(`${p.date}T20:00`).toISOString(), priority: p.review ? 'alta' : 'media' })));
      if (error) throw error;
      setMsg(`Listo: se crearon ${plan.length} tareas en tu To-do List.`);
    } catch (e) { setErr(e instanceof Error ? e.message : (e as any)?.message || 'No se pudo crear el plan.'); } finally { setBusy(false); }
  }

  if (loading) return <section className={`mt-6 ${card}`}><p className="text-sm text-muted">Cargando…</p></section>;
  const fmt = (d: string) => new Date(`${d}T12:00`).toLocaleDateString('es-PE', { weekday: 'short', day: 'numeric', month: 'short' });
  return <section className={`mt-6 ${card}`}>
    <div className="flex items-center gap-2"><CalendarDays className="text-accent" size={19}/><h2 className="text-lg font-semibold">Plan de estudio</h2></div>
    <p className="mt-1 text-sm text-muted">Reparte el temario de tu sílabo en tareas con fecha, hasta la víspera del examen. El último día queda para un repaso general.</p>
    {topics.length === 0 ? <p className="mt-5 rounded-xl bg-paper p-4 text-sm text-muted">Este curso aún no tiene temario. Sube el sílabo en la pestaña <strong>Sílabo</strong> y vuelve aquí.</p>
      : events.length === 0 ? <p className="mt-5 rounded-xl bg-paper p-4 text-sm text-muted">No hay exámenes o prácticas futuras de este curso en tu calendario. Agrégalos en <strong>Calendario</strong> o desde el sílabo.</p>
      : <>
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <label className="text-sm font-medium">Examen o práctica<select className={`${field} mt-2 w-full`} value={examId} onChange={e => setExamId(e.target.value)}>{events.map(e => <option key={e.id} value={e.id}>{e.title} · {new Date(e.starts_at).toLocaleDateString('es-PE', { day: 'numeric', month: 'short' })}</option>)}</select></label>
          <label className="text-sm font-medium">Días de estudio por semana<select className={`${field} mt-2 w-full`} value={dpw} onChange={e => setDpw(Number(e.target.value) as 7 | 5 | 3 | 2)}><option value={7}>Todos los días</option><option value={5}>Lunes a viernes</option><option value={3}>3 días (L, M, V)</option><option value={2}>2 días (Ma, Ju)</option></select></label>
          <label className="text-sm font-medium">Temas desde la semana<select className={`${field} mt-2 w-full`} value={from} onChange={e => { const v = Number(e.target.value); setFrom(v); if (to < v) setTo(v); }}>{Array.from({ length: maxWeek }, (_, i) => i + 1).map(w => <option key={w}>{w}</option>)}</select></label>
          <label className="text-sm font-medium">hasta la semana<select className={`${field} mt-2 w-full`} value={to} onChange={e => setTo(Number(e.target.value))}>{Array.from({ length: maxWeek }, (_, i) => i + 1).filter(w => w >= from).map(w => <option key={w}>{w}</option>)}</select></label>
        </div>
        {plan.length === 0 ? <p className="mt-5 rounded-xl bg-amber-50 p-4 text-sm text-amber-900">No hay días disponibles antes de este examen con esa frecuencia, o no elegiste temas. Prueba con más días por semana.</p>
          : <ol className="mt-5 divide-y divide-line rounded-xl border border-line">{plan.map((p, i) => <li key={i} className="flex gap-4 p-3 text-sm"><span className="w-28 shrink-0 text-muted">{fmt(p.date)}</span><span className={p.review ? 'font-medium' : ''}>{p.title}</span></li>)}</ol>}
        {plan.length > 0 && plan.length < chosen.length && <p className="mt-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">Quedan pocos días ({plan.length}) para {chosen.length} temas, así que se agrupan varios por día. Elige menos semanas de temario o más días de estudio si quieres un ritmo más tranquilo.</p>}
        {err && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-800">{err}</p>}
        {msg && <p role="status" className="mt-4 rounded-xl bg-[#EEF4EF] p-3 text-sm text-accent">{msg}</p>}
        <button onClick={create} disabled={busy || !plan.length} className="mt-5 inline-flex items-center gap-2 rounded-full bg-ink px-5 py-2.5 text-sm font-medium text-white disabled:opacity-40">{busy && <Loader2 className="animate-spin" size={16}/>} Crear {plan.length || ''} tareas en mi To-do List</button>
      </>}
  </section>;
}
