'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase';
import { findScenarios, requiredSubstituteScore, type Assessment } from '@/lib/grades';
import SilaboPanel from '@/components/SilaboPanel';
import { ActiveRulesNote, CreditsEditor, RuleSubstitute, StudyPlanPanel } from '@/components/CourseExtras';
import TopicChecklist from '@/components/TopicChecklist';
import { courseFinal, courseStatsWithRules, findScenariosWithRules, hasGradeRules, parseRules } from '@/lib/rules';
import { ArrowLeft, Check, Save, Target, Calculator, Sparkles, Trash2, Pencil, X } from 'lucide-react';

type Course = { credits?: number | null; id: string; name: string; university: string | null; career: string | null; term: string | null; grading_target: number };
type Row = Assessment;

export default function CourseDetail() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [course, setCourse] = useState<Course | null>(null);
  const [items, setItems] = useState<Row[]>([]);
  const [target, setTarget] = useState('10.5');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const [tab, setTab] = useState<'grades' | 'checklist' | 'simulator' | 'substitute' | 'syllabus' | 'plan'>('grades');
  const [substituteId, setSubstituteId] = useState('');
  const [editingFormula, setEditingFormula] = useState(false);
  const [formulaDraft, setFormulaDraft] = useState<Row[]>([]);
  const [savedRules, setSavedRules] = useState<any[]>([]);
  const [savedTopics, setSavedTopics] = useState<any[]>([]);
  const [credits, setCredits] = useState<number | null>(null);

  const load = useCallback(async () => {
    try {
      const db = createClient();
      const { data: { user } } = await db.auth.getUser();
      if (!user) { router.replace('/login'); return; }
      const { data, error } = await db.from('courses').select('id,name,university,career,term,grading_target,assessments(id,name,weight,score)').eq('id', params.id).single();
      if (error) throw error;
      setCourse(data as Course);
      setTarget(String(data.grading_target));
      setItems((data.assessments ?? []) as Row[]);
      setFormulaDraft((data.assessments ?? []) as Row[]);
      try { const { data: ex } = await db.from('courses').select('credits,syllabus').eq('id', params.id).single(); setCredits((ex as any)?.credits ?? null); setSavedRules((ex as any)?.syllabus?.rules ?? []);
      setSavedTopics((ex as any)?.syllabus?.topics ?? []); } catch { /* columnas nuevas aún no creadas */ }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'No se pudo cargar el curso.');
    } finally { setLoading(false); }
  }, [params.id, router]);

  useEffect(() => { void load(); }, [load]);

  const pending = items.filter(x => x.score === null);
  const rules = useMemo(() => parseRules(savedRules), [savedRules]);
  const stats = useMemo(() => courseStatsWithRules(items, rules), [items, rules]);
  const scenarios = useMemo(() => hasGradeRules(rules) ? findScenariosWithRules(items, rules, Number(target) || 0, 25) : findScenarios(items, Number(target) || 0, 25), [items, target, rules]);
  const finalInfo = useMemo(() => courseFinal(items, rules), [items, rules]);
  const completed = items.filter(item => item.score !== null);
  const substitute = useMemo(() => substituteId ? requiredSubstituteScore(items, Number(target), substituteId) : null, [items, target, substituteId]);
  const maxPossible = stats.maxPossible;
  const minimumPossible = stats.minPossible;

  async function saveScore(item: Row, value: string) {
    setSaving(item.id); setMessage('');
    const score = value.trim() === '' ? null : Number(value);
    if (score !== null && (!Number.isFinite(score) || score < 0 || score > 20)) { setMessage('La nota debe estar entre 0 y 20.'); setSaving(null); return; }
    try {
      const db = createClient();
      const { error } = await db.from('assessments').update({ score, updated_at: new Date().toISOString() }).eq('id', item.id);
      if (error) throw error;
      setItems(old => old.map(x => x.id === item.id ? { ...x, score } : x));
      setMessage('Nota guardada correctamente.');
    } catch (error) { setMessage(error instanceof Error ? error.message : 'No se pudo guardar la nota.'); }
    finally { setSaving(null); }
  }

  async function saveFormula() {
    const total = formulaDraft.reduce((sum, item) => sum + Number(item.weight), 0);
    if (formulaDraft.length === 0 || formulaDraft.some(item => !item.name.trim() || !Number.isFinite(Number(item.weight)) || Number(item.weight) <= 0 || Number(item.weight) > 1) || Math.abs(total - 1) > 0.00001) {
      setMessage('Completa los nombres y verifica que los porcentajes sumen exactamente 100%.');
      return;
    }
    setSaving('formula'); setMessage('');
    try {
      const db = createClient();
      const { error } = await db.rpc('update_course_assessment_formula', {
        p_course_id: params.id,
        p_assessments: formulaDraft.map(item => ({ id: item.id, name: item.name.trim(), weight: Number(item.weight) })),
      });
      if (error) throw error;
      setItems(formulaDraft.map(item => ({ ...item, name: item.name.trim(), weight: Number(item.weight) })));
      setEditingFormula(false); setMessage('Fórmula actualizada correctamente.');
    } catch (error) { setMessage(error instanceof Error ? error.message : 'No se pudo actualizar la fórmula.'); }
    finally { setSaving(null); }
  }

  async function deleteCourse() {
    if (!window.confirm(`¿Eliminar el curso “${course?.name}” y todas sus evaluaciones? Esta acción no se puede deshacer.`)) return;
    try {
      const db = createClient();
      try { const { data: f } = await db.from('courses').select('syllabus_path').eq('id', params.id).single(); const path = (f as any)?.syllabus_path; if (path) await db.storage.from('syllabi').remove([path]); } catch { /* sin archivo */ }
      const { error } = await db.from('courses').delete().eq('id', params.id);
      if (error) throw error;
      router.replace('/dashboard'); router.refresh();
    } catch (error) { setMessage(error instanceof Error ? error.message : 'No se pudo eliminar el curso.'); }
  }

  async function saveTarget() {
    const value = Number(target);
    if (!Number.isFinite(value) || value < 0 || value > 20) { setMessage('La meta debe estar entre 0 y 20.'); return; }
    try {
      const db = createClient();
      const { error } = await db.from('courses').update({ grading_target: value, updated_at: new Date().toISOString() }).eq('id', params.id);
      if (error) throw error;
      setCourse(old => old ? { ...old, grading_target: value } : old);
      setMessage('Meta de aprobación actualizada.');
    } catch (error) { setMessage(error instanceof Error ? error.message : 'No se pudo actualizar la meta.'); }
  }

  if (loading) return <main className="mx-auto max-w-4xl px-5 py-12 text-sm text-muted">Cargando curso...</main>;
  if (!course) return <main className="mx-auto max-w-4xl px-5 py-12"><p className="text-sm text-muted">No se encontró el curso. {message}</p><Link href="/dashboard" className="mt-4 inline-block text-sm underline">Volver al panel</Link></main>;

  return <main className="min-h-screen px-5 py-7 sm:px-10"><div className="mx-auto max-w-5xl">
    <Link href="/dashboard" className="inline-flex items-center gap-2 text-sm text-muted hover:text-ink"><ArrowLeft size={16}/> Volver a mis cursos</Link>
    <header className="mt-8 flex flex-wrap items-start justify-between gap-4"><div><p className="text-xs uppercase tracking-[.16em] text-muted">Detalle del curso</p><h1 className="mt-2 text-3xl font-semibold tracking-tight">{course.name}</h1><p className="mt-2 text-sm text-muted">{[course.university, course.career, course.term].filter(Boolean).join(' · ')}</p></div><div className="flex items-center gap-2"><div className="rounded-2xl border border-line bg-white px-4 py-3"><p className="text-xs text-muted">Meta para aprobar</p><p className="mt-1 text-2xl font-semibold">{Number(target).toFixed(2)}</p></div><button onClick={deleteCourse} aria-label="Eliminar curso" title="Eliminar curso" className="rounded-xl border border-line bg-white p-3 text-muted hover:border-red-200 hover:text-red-600"><Trash2 size={18}/></button></div></header>
    <section className="mt-8 grid gap-3 sm:grid-cols-3"><div className="rounded-2xl border border-line bg-white p-5"><p className="text-sm text-muted">{stats.isFinal ? 'Promedio final' : 'Promedio acumulado'}</p><p className="mt-2 text-3xl font-semibold">{stats.currentAverage === null ? '—' : stats.currentAverage.toFixed(2)}</p><p className="mt-1 text-xs text-muted">{stats.isFinal && stats.currentRaw !== null && stats.currentAverage !== stats.currentRaw ? `${stats.currentRaw.toFixed(2)} sin redondear · reglas del sílabo` : stats.rulesApplied ? 'Aplicando reglas del sílabo' : 'Sobre el peso ya evaluado'}</p></div><div className="rounded-2xl border border-line bg-white p-5"><p className="text-sm text-muted">Peso evaluado</p><p className="mt-2 text-3xl font-semibold">{(stats.completedWeight * 100).toFixed(0)}%</p><p className="mt-1 text-xs text-muted">{items.length - pending.length} de {items.length} evaluaciones</p></div><div className="rounded-2xl border border-line bg-white p-5"><p className="text-sm text-muted">Máximo final posible</p><p className="mt-2 text-3xl font-semibold">{maxPossible.toFixed(2)}</p><p className="mt-1 text-xs text-muted">{stats.rulesApplied ? 'Con 20 en lo pendiente y reglas activas' : 'Si obtienes 20 en lo pendiente'}</p></div></section>
    <CreditsEditor courseId={params.id} credits={credits} onSaved={setCredits} />
    <div className="mt-8 flex gap-2 border-b border-line overflow-x-auto"><button onClick={() => setTab('grades')} className={`border-b-2 px-4 py-3 text-sm font-medium ${tab === 'grades' ? 'border-ink text-ink' : 'border-transparent text-muted'}`}>Mis calificaciones</button><button onClick={() => setTab('checklist')} className={`border-b-2 px-4 py-3 text-sm font-medium ${tab === 'checklist' ? 'border-ink text-ink' : 'border-transparent text-muted'}`}>Checklist de temas</button><button onClick={() => setTab('simulator')} className={`border-b-2 px-4 py-3 text-sm font-medium ${tab === 'simulator' ? 'border-ink text-ink' : 'border-transparent text-muted'}`}>¿Cuánto necesito?</button><button onClick={() => setTab('substitute')} className={`border-b-2 px-4 py-3 text-sm font-medium ${tab === 'substitute' ? 'border-ink text-ink' : 'border-transparent text-muted'}`}>Sustitutorio</button><button onClick={() => setTab('syllabus')} className={`border-b-2 px-4 py-3 text-sm font-medium ${tab === 'syllabus' ? 'border-ink text-ink' : 'border-transparent text-muted'}`}>Sílabo</button><button onClick={() => setTab('plan')} className={`border-b-2 px-4 py-3 text-sm font-medium ${tab === 'plan' ? 'border-ink text-ink' : 'border-transparent text-muted'}`}>Plan de estudio</button></div>
    {tab === 'grades' ? <section className="mt-6 rounded-2xl border border-line bg-white p-5 sm:p-7"><div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="text-lg font-semibold">Registro de evaluaciones</h2><p className="mt-1 text-sm text-muted">Guarda cada nota cuando la recibas. Puedes dejar vacías las que todavía no rendiste.</p></div><button onClick={() => { setFormulaDraft(items.map(item => ({ ...item }))); setEditingFormula(value => !value); }} className="inline-flex items-center gap-2 rounded-lg border border-line px-3 py-2 text-xs font-medium hover:border-accent">{editingFormula ? <X size={14}/> : <Pencil size={14}/>} {editingFormula ? 'Cancelar edición' : 'Editar fórmula'}</button></div>{editingFormula && <div className="mt-5 rounded-xl bg-paper p-4"><p className="text-sm font-medium">Editar evaluaciones y porcentajes</p><div className="mt-3 space-y-2">{formulaDraft.map((item, index) => <div key={item.id} className="grid grid-cols-[1fr_90px] gap-2"><input aria-label="Nombre de evaluación" value={item.name} onChange={e => setFormulaDraft(old => old.map((row, i) => i === index ? { ...row, name: e.target.value } : row))} className="min-w-0 rounded-lg border border-line bg-white px-3 py-2 text-sm"/><input aria-label="Peso porcentual" type="number" min="0.01" max="100" step="0.01" value={(item.weight * 100).toString()} onChange={e => setFormulaDraft(old => old.map((row, i) => i === index ? { ...row, weight: Number(e.target.value) / 100 } : row))} className="rounded-lg border border-line bg-white px-3 py-2 text-sm"/></div>)}</div><div className="mt-3 flex items-center justify-between"><span className={`text-xs font-medium ${Math.abs(formulaDraft.reduce((sum, item) => sum + item.weight, 0) - 1) < 0.00001 ? 'text-accent' : 'text-amber-700'}`}>Total: {(formulaDraft.reduce((sum, item) => sum + item.weight, 0) * 100).toFixed(2)}%</span><button disabled={saving === 'formula'} onClick={saveFormula} className="rounded-lg bg-ink px-4 py-2 text-xs font-medium text-white disabled:opacity-50">{saving === 'formula' ? 'Guardando...' : 'Guardar fórmula'}</button></div></div>}<div className="mt-6 space-y-3">{items.map(item => <AssessmentEditor key={item.id} item={item} busy={saving === item.id} onSave={value => saveScore(item, value)}/>)}</div><div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-paper p-4"><div><p className="text-sm font-medium">Nota mínima aprobatoria</p><p className="mt-1 text-xs text-muted">Puedes cambiarla según las reglas de tu curso.</p></div><div className="flex items-center gap-2"><input type="number" min="0" max="20" step="0.01" value={target} onChange={e => setTarget(e.target.value)} className="w-24 rounded-lg border border-line bg-white px-3 py-2 text-sm"/><button onClick={saveTarget} className="rounded-lg bg-ink px-3 py-2 text-sm text-white">Guardar</button></div></div></section> : tab === 'simulator' ? <section className="mt-6 space-y-5"><div className="rounded-2xl border border-line bg-white p-5 sm:p-7"><div className="flex items-center gap-2"><Target className="text-accent" size={19}/><h2 className="text-lg font-semibold">Simulador de aprobación</h2></div><p className="mt-2 text-sm text-muted">Elige tu meta y descubre combinaciones de notas para todas las evaluaciones pendientes.</p><div className="mt-5 flex flex-wrap items-end gap-3"><label className="text-sm font-medium">Quiero terminar con<input type="number" min="0" max="20" step="0.01" value={target} onChange={e => setTarget(e.target.value)} className="mt-2 block w-32 rounded-xl border border-line bg-paper px-4 py-3"/></label><span className="pb-3 text-sm text-muted">sobre 20</span></div>
      {pending.length === 0 ? <p className="mt-5 rounded-xl bg-paper p-4 text-sm">Ya registraste todas las evaluaciones. Tu promedio final es <strong>{(finalInfo?.rounded ?? minimumPossible).toFixed(2)}</strong>{finalInfo && finalInfo.rounded !== finalInfo.raw ? ` (${finalInfo.raw.toFixed(2)} sin redondear, según las reglas de tu sílabo)` : ''}.</p> : pending.length > 4 ? <p className="mt-5 rounded-xl bg-amber-50 p-4 text-sm text-amber-900">Tienes {pending.length} evaluaciones pendientes. El simulador admite hasta cuatro a la vez. Registra algunas notas para reducir la cantidad. Tu máximo posible es {maxPossible.toFixed(2)}.</p> : scenarios.length === 0 ? <p className="mt-5 rounded-xl bg-amber-50 p-4 text-sm text-amber-900">Con las notas actuales, no hay combinaciones de notas enteras que alcancen {target}. El máximo posible es {maxPossible.toFixed(2)} y el mínimo final es {minimumPossible.toFixed(2)}.</p> : <div className="mt-6"><div className="flex items-center justify-between gap-3"><h3 className="font-semibold">Combinaciones que te permiten aprobar</h3><span className="text-xs text-muted">Mostrando {scenarios.length}</span></div><p className="mt-1 text-xs text-muted">Ordenadas por menor aporte ponderado requerido. Se consideran notas enteras de 0 a 20 y hasta cuatro evaluaciones pendientes.</p><div className="mt-4 overflow-x-auto"><table className="w-full min-w-[440px] text-left text-sm"><thead><tr className="border-b border-line text-xs text-muted"><th className="py-3 pr-3">Combinación</th>{pending.map(p => <th key={p.id} className="px-2 py-3">{p.name}</th>)}<th className="py-3 pl-2 text-right">Final</th></tr></thead><tbody>{scenarios.map((s,i)=><tr key={i} className="border-b border-line last:border-0"><td className="py-3 pr-3 text-xs text-muted">#{i+1}</td>{s.scores.map((score,j)=><td key={j} className="px-2 py-3 font-medium">{score}</td>)}<td className="py-3 pl-2 text-right font-semibold text-accent">{s.final.toFixed(2)}</td></tr>)}</tbody></table></div></div>}
      <div className="mt-6 rounded-xl bg-paper p-4"><div className="flex items-center gap-2 text-sm font-medium"><Sparkles size={16}/> Consejo</div><p className="mt-2 text-sm text-muted">Estas combinaciones son simulaciones: no modifican tus notas guardadas. Si tu universidad redondea o aplica reglas especiales, revisa también el reglamento de tu curso.</p></div></div></section> : tab === 'substitute' ? <div className="space-y-5">{rules.substitute && <div className="mt-6"><RuleSubstitute items={items} rules={rules} target={Number(target) || 0} /></div>}<section className="mt-6 rounded-2xl border border-line bg-white p-5 sm:p-7"><div className="flex items-center gap-2"><Calculator className="text-accent" size={19}/><h2 className="text-lg font-semibold">Simulador de sustitutorio</h2></div><p className="mt-2 text-sm text-muted">Calcula qué nota necesitarías si el sustitutorio reemplaza una evaluación ya rendida. Esta simulación no modifica tus calificaciones.</p><div className="mt-5 grid gap-4 sm:grid-cols-2"><label className="text-sm font-medium">Evaluación que reemplazaría<select value={substituteId} onChange={e=>setSubstituteId(e.target.value)} className="mt-2 w-full rounded-xl border border-line bg-paper px-4 py-3"><option value="">Selecciona una evaluación</option>{completed.map(item=><option key={item.id} value={item.id}>{item.name} · nota {item.score}</option>)}</select></label><label className="text-sm font-medium">Nota objetivo<input type="number" min="0" max="20" step="0.01" value={target} onChange={e=>setTarget(e.target.value)} className="mt-2 w-full rounded-xl border border-line bg-paper px-4 py-3"/></label></div>{completed.length===0?<p className="mt-5 rounded-xl bg-paper p-4 text-sm text-muted">Primero registra al menos una nota para poder simular un reemplazo.</p>:substituteId&&substitute?<div className="mt-5 rounded-2xl bg-paper p-5"><p className="text-xs text-muted">NOTA NECESARIA EN EL SUSTITUTORIO</p><p className="mt-2 text-4xl font-semibold">{substitute.feasible?substitute.required.toFixed(2):'Más de 20'}</p><p className="mt-2 text-sm text-muted">Reemplazando {substitute.replacedAssessment}, tu promedio actual de {substitute.currentFinal.toFixed(2)} podría llegar a {substitute.projectedFinal.toFixed(2)}.</p><p className={`mt-3 text-sm font-medium ${substitute.feasible?'text-accent':'text-amber-800'}`}>{substitute.feasible?'La meta es matemáticamente alcanzable con esta regla de reemplazo.':'La meta no se alcanza reemplazando únicamente esta evaluación, ni con 20.'}</p></div>:<p className="mt-5 rounded-xl bg-paper p-4 text-sm text-muted">Selecciona qué evaluación reemplazaría el sustitutorio para calcular la nota requerida.</p>}<div className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900"><strong>Importante:</strong> cada universidad y docente puede aplicar reglas distintas para el sustitutorio. Este cálculo supone que reemplaza completamente la nota de la evaluación seleccionada y conserva su porcentaje. Ajusta la selección según el reglamento de tu curso.</div></section></div> : null}
    {tab === 'checklist' && <TopicChecklist courseId={params.id} initialTopics={savedTopics} onUpdated={() => void load()} />}
    {tab === 'plan' && <StudyPlanPanel courseId={params.id} />}
    {tab === 'syllabus' && <SilaboPanel courseId={params.id} hasScores={completed.length > 0} onApplied={() => void load()} />}
    {tab === 'simulator' && <ActiveRulesNote saved={savedRules} />}
    {message && <p role="status" className="mt-4 rounded-xl bg-[#EEF4EF] p-3 text-sm text-accent">{message}</p>}
  </div></main>;
}

function AssessmentEditor({ item, busy, onSave }: { item: Row; busy: boolean; onSave: (value: string) => void }) {
  const [value, setValue] = useState(item.score === null ? '' : String(item.score));
  useEffect(() => setValue(item.score === null ? '' : String(item.score)), [item.score]);
  return <div className="grid grid-cols-[1fr_92px_auto] items-center gap-3 rounded-xl border border-line p-3 sm:p-4"><div className="min-w-0"><p className="truncate text-sm font-medium">{item.name}</p><p className="mt-1 text-xs text-muted">Peso: {(item.weight * 100).toFixed(2)}%</p></div><label className="text-xs text-muted">Nota<input aria-label={`Nota de ${item.name}`} type="number" min="0" max="20" step="0.01" value={value} onChange={e => setValue(e.target.value)} placeholder="—" className="mt-1 w-full rounded-lg border border-line bg-paper px-3 py-2 text-sm text-ink"/></label><button disabled={busy} onClick={() => onSave(value)} className="mt-4 inline-flex items-center gap-1 rounded-lg bg-ink px-3 py-2 text-xs font-medium text-white disabled:opacity-50">{busy ? <Save size={14}/> : <Check size={14}/>} Guardar</button></div>;
}
