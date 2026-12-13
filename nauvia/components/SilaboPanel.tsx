'use client';
import { useEffect, useRef, useState } from 'react';
import { createClient } from '@/lib/supabase';
import { EVENT_KINDS, sanitizeExtraction, weightsTotal, type SilaboExtraction } from '@/lib/silabo';
import { describeRule } from '@/lib/rules';
import { AlertTriangle, CalendarDays, ExternalLink, FileText, FileUp, Link2, Loader2, ScrollText, Trash2, Check } from 'lucide-react';

const BUCKET = 'syllabi';
const EXT: Record<string, string> = { 'application/pdf': 'pdf', 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };
type FileInfo = { path: string | null; name: string | null; link: string | null };
const safeUrl = (v: string) => { try { const u = new URL(v.trim()); return u.protocol === 'https:' || u.protocol === 'http:' ? u.toString() : null; } catch { return null; } };

type Props = { courseId: string; hasScores: boolean; onApplied: () => void };
type EventDraft = { title: string; kind: string; date: string; time: string; use: boolean; from_week: number | null; to_week: number | null };
type Saved = { rules?: { type: string; description: string; params?: unknown; enabled?: boolean }[]; topics?: { week: number | null; title: string }[]; extracted_at?: string } | null;

const RULE_LABEL: Record<string, string> = { sustitutorio: 'Sustitutorio', nota_eliminada: 'Nota eliminada', asistencia_minima: 'Asistencia', redondeo: 'Redondeo', otro: 'Otra regla' };

export default function SilaboPanel({ courseId, hasScores, onApplied }: Props) {
  const [phase, setPhase] = useState<'idle' | 'reading' | 'review'>('idle');
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const [demo, setDemo] = useState(false);
  const [data, setData] = useState<SilaboExtraction | null>(null);
  const [events, setEvents] = useState<EventDraft[]>([]);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState<Saved>(null);
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [keepCopy, setKeepCopy] = useState(true);
  const [fileInfo, setFileInfo] = useState<FileInfo>({ path: null, name: null, link: null });
  const [linkDraft, setLinkDraft] = useState('');
  const [fileMsg, setFileMsg] = useState('');

  async function loadSaved() {
    try {
      const db = createClient();
      let { data: c, error } = await db.from('courses').select('syllabus,syllabus_path,syllabus_name,syllabus_link').eq('id', courseId).single();
      if (error) { const r = await db.from('courses').select('syllabus').eq('id', courseId).single(); c = r.data; } // columnas nuevas aún no creadas
      const row = c as any;
      setSaved(row?.syllabus ?? null);
      setFileInfo({ path: row?.syllabus_path ?? null, name: row?.syllabus_name ?? null, link: row?.syllabus_link ?? null });
      setLinkDraft(row?.syllabus_link ?? '');
    } catch { /* sin datos guardados */ }
  }
  useEffect(() => { void loadSaved(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [courseId]);

  async function readFile(file: File) {
    setError(''); setDone(''); setFileMsg(''); setFile(null); setPhase('reading');
    try {
      const db = createClient();
      const { data: { session } } = await db.auth.getSession?.() ?? { data: { session: null } };
      const form = new FormData(); form.append('file', file);
      const res = await fetch('/api/silabo', { method: 'POST', body: form, headers: session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {} });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || 'No se pudo leer el sílabo.');
      const ex = sanitizeExtraction(body.extraction);
      if (ex.assessments.length === 0) throw new Error('No se encontraron evaluaciones en el archivo. Prueba con otro documento o créalas manualmente.');
      setDemo(Boolean(body.demo)); setFile(file);
      setData({ ...ex, rules: ex.rules.map(r => ({ ...r, enabled: r.params ? true : undefined })) });
      setEvents(ex.events.filter(e => e.date).map(e => ({ title: e.title, kind: e.kind, date: e.date!, time: '08:00', use: true, from_week: e.from_week ?? null, to_week: e.to_week ?? null })));
      setPhase('review');
    } catch (e) { setError(e instanceof Error ? e.message : 'No se pudo leer el sílabo.'); setPhase('idle'); }
    finally { if (input.current) input.current.value = ''; }
  }

  const total = data ? weightsTotal(data.assessments) : 0;
  const totalOk = Math.abs(total - 100) < 0.01;
  const patch = (i: number, p: Partial<SilaboExtraction['assessments'][number]>) => setData(d => d && ({ ...d, assessments: d.assessments.map((a, k) => k === i ? { ...a, ...p } : a) }));

  async function viewFile() {
    setFileMsg('');
    try {
      const { data: signed, error: e } = await createClient().storage.from(BUCKET).createSignedUrl(fileInfo.path!, 300);
      if (e || !signed?.signedUrl) throw e ?? new Error('Sin enlace');
      window.open(signed.signedUrl, '_blank', 'noopener,noreferrer');
    } catch (e) { setFileMsg((e as any)?.message || 'No se pudo abrir el archivo.'); }
  }
  async function removeFile() {
    if (!fileInfo.path || !window.confirm('¿Eliminar el archivo original guardado? Las evaluaciones y reglas del curso no cambian.')) return;
    setFileMsg('');
    try {
      const db = createClient();
      const { error: e1 } = await db.storage.from(BUCKET).remove([fileInfo.path]);
      if (e1) throw e1;
      const { error: e2 } = await db.from('courses').update({ syllabus_path: null, syllabus_name: null }).eq('id', courseId);
      if (e2) throw e2;
      setFileMsg('Archivo eliminado.'); await loadSaved();
    } catch (e) { setFileMsg((e as any)?.message || 'No se pudo eliminar el archivo.'); }
  }
  async function saveLink() {
    setFileMsg('');
    const v = linkDraft.trim();
    const url = v === '' ? null : safeUrl(v);
    if (v !== '' && !url) { setFileMsg('Escribe un enlace válido que empiece con http:// o https://.'); return; }
    try {
      const { error: e } = await createClient().from('courses').update({ syllabus_link: url }).eq('id', courseId);
      if (e) throw e; setFileMsg(url ? 'Enlace guardado.' : 'Enlace eliminado.'); await loadSaved();
    } catch (e) { setFileMsg((e as any)?.message || 'No se pudo guardar el enlace (¿ejecutaste el SQL actualizado?).'); }
  }

  async function apply() {
    if (!data || !totalOk) return;
    if (data.assessments.some(a => !a.name.trim() || !(a.weight_percent > 0))) { setError('Completa el nombre y el peso de todas las evaluaciones.'); return; }
    if (hasScores && !window.confirm('Este curso ya tiene notas guardadas. Al aplicar el sílabo se reemplazarán las evaluaciones y esas notas se perderán. ¿Continuar?')) return;
    setSaving(true); setError('');
    try {
      const db = createClient();
      const { data: { user } } = await db.auth.getUser();
      if (!user) throw new Error('Sesión expirada. Vuelve a iniciar sesión.');
      const { error: rpcErr } = await db.rpc('replace_course_assessments', {
        p_course_id: courseId,
        p_assessments: data.assessments.map(a => ({ name: a.name.trim(), weight: Math.round(a.weight_percent * 100) / 10000 })),
      });
      if (rpcErr) throw rpcErr;
      const chosen = events.filter(e => e.use && e.title.trim() && e.date);
      const normalizedTopics = data.topics.map((t, idx) => ({
        id: t.id || `silabo-t-${idx + 1}-${Date.now().toString(36)}`,
        week: t.week ?? null,
        title: t.title.trim(),
        completed: Boolean(t.completed),
      }));
      const course: Record<string, unknown> = { syllabus: { rules: data.rules, topics: normalizedTopics, exams: chosen.map(e => ({ title: e.title.trim(), date: e.date, from_week: e.from_week, to_week: e.to_week })), extracted_at: new Date().toISOString() }, updated_at: new Date().toISOString() };
      if (data.passing_grade !== null) course.grading_target = data.passing_grade;
      const { error: upErr } = await db.from('courses').update(course).eq('id', courseId);
      if (upErr) throw upErr;
      if (chosen.length) {
        const { error: evErr } = await db.from('academic_events').insert(chosen.map(e => ({ user_id: user.id, course_id: courseId, title: e.title.trim(), kind: e.kind, starts_at: new Date(`${e.date}T${e.time || '08:00'}`).toISOString(), remind_minutes: 1440, notes: null })));
        if (evErr) throw evErr;
      }
      let fileNote = '';
      if (keepCopy && file) {
        try {
          const path = `${user.id}/${courseId}/syllabus.${EXT[file.type] ?? 'bin'}`;
          if (fileInfo.path && fileInfo.path !== path) await db.storage.from(BUCKET).remove([fileInfo.path]);
          const { error: upl } = await db.storage.from(BUCKET).upload(path, file, { upsert: true, contentType: file.type });
          if (upl) throw upl;
          const { error: colErr } = await db.from('courses').update({ syllabus_path: path, syllabus_name: file.name.slice(0, 120) }).eq('id', courseId);
          if (colErr) throw colErr;
          fileNote = ' El archivo original quedó guardado de forma privada.';
        } catch (e) { fileNote = ` Pero no se pudo guardar el archivo original (${(e as any)?.message || 'error'}). Revisa que ejecutaste el SQL actualizado.`; }
      }
      setDone(`Listo: ${data.assessments.length} evaluaciones${chosen.length ? `, ${chosen.length} eventos en tu calendario` : ''} y las reglas del sílabo quedaron guardadas.${fileNote}`);
      setPhase('idle'); setData(null); setFile(null); await loadSaved(); onApplied();
    } catch (e) { setError(e instanceof Error ? e.message : (e as any)?.message || 'No se pudo guardar.'); }
    finally { setSaving(false); }
  }

  const card = 'rounded-2xl border border-line bg-white p-5 sm:p-7';
  const field = 'rounded-lg border border-line bg-paper px-3 py-2 text-sm outline-none focus:border-accent';

  return <section className="mt-6 space-y-5">
    {done && <p role="status" className="rounded-xl bg-[#EEF4EF] p-3 text-sm text-accent">{done}</p>}
    {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800">{error}</p>}

    {phase !== 'review' && <div className={card}>
      <h2 className="text-lg font-semibold">Leer sílabo con IA</h2>
      <p className="mt-1 text-sm text-muted">Sube el sílabo del curso (PDF o foto, máx. 8 MB). La IA propondrá evaluaciones, pesos, reglas y fechas; tú lo revisas antes de guardar nada.</p>
      <input ref={input} type="file" accept="application/pdf,image/png,image/jpeg,image/webp" className="hidden" onChange={e => e.target.files?.[0] && void readFile(e.target.files[0])} />
      <button disabled={phase === 'reading'} onClick={() => input.current?.click()} className="mt-5 flex w-full flex-col items-center gap-2 rounded-2xl border-2 border-dashed border-line bg-paper px-4 py-10 text-sm text-muted transition hover:border-accent disabled:opacity-70">
        {phase === 'reading' ? <><Loader2 className="animate-spin" size={22}/> Leyendo el sílabo…</> : <><FileUp size={22}/> <span className="font-medium text-ink">Elegir archivo</span> <span>PDF, PNG, JPG o WEBP</span></>}
      </button>
      <p className="mt-3 text-xs text-muted">El archivo se envía a un servicio de IA para extraer los datos. Al aplicar el sílabo podrás elegir si guardas una copia privada.</p>
    </div>}

    {phase === 'review' && data && <div className={card}>
      <h2 className="text-lg font-semibold">Revisa lo que entendió la IA</h2>
      <p className="mt-1 text-sm text-muted">Corrige lo necesario. Al aplicar, se reemplazan las evaluaciones actuales de este curso.</p>
      {demo && <p className="mt-3 flex items-center gap-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-900"><AlertTriangle size={16}/> Modo demo: datos de ejemplo, no de tu archivo.</p>}
      {data.warnings.filter(w => !(demo && w.startsWith('Modo demo'))).length > 0 && <ul className="mt-3 space-y-1 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">{data.warnings.filter(w => !(demo && w.startsWith('Modo demo'))).map((w, i) => <li key={i} className="flex gap-2"><AlertTriangle size={16} className="mt-0.5 shrink-0"/>{w}</li>)}</ul>}

      <h3 className="mt-6 text-sm font-semibold">Evaluaciones y pesos</h3>
      <div className="mt-3 space-y-2">{data.assessments.map((a, i) => <div key={i} className="grid grid-cols-[1fr_88px_auto] items-center gap-2">
        <input aria-label="Nombre" className={field} value={a.name} onChange={e => patch(i, { name: e.target.value })} />
        <div className="relative"><input aria-label="Peso %" type="number" min={0} max={100} step={0.5} className={`${field} w-full pr-7`} value={a.weight_percent} onChange={e => patch(i, { weight_percent: Number(e.target.value) })} /><span className="pointer-events-none absolute right-3 top-2 text-sm text-muted">%</span></div>
        <button aria-label="Quitar" onClick={() => setData(d => d && ({ ...d, assessments: d.assessments.filter((_, k) => k !== i) }))} className="rounded-lg p-2 text-muted hover:bg-paper"><Trash2 size={16}/></button>
      </div>)}</div>
      <div className="mt-2 flex items-center justify-between">
        <button onClick={() => setData(d => d && ({ ...d, assessments: [...d.assessments, { name: '', weight_percent: 0 }] }))} className="text-sm text-accent underline">+ Añadir evaluación</button>
        <p className={`text-sm font-medium ${totalOk ? 'text-accent' : 'text-red-700'}`}>Total: {total}% {totalOk ? '✓' : '(debe sumar 100%)'}</p>
      </div>

      <div className="mt-5 flex flex-wrap items-center gap-3"><label className="text-sm font-medium" htmlFor="pg">Nota mínima aprobatoria</label>
        <input id="pg" type="number" min={0} max={20} step={0.5} className={`${field} w-24`} value={data.passing_grade ?? ''} placeholder="—" onChange={e => setData(d => d && ({ ...d, passing_grade: e.target.value === '' ? null : Number(e.target.value) }))} /></div>

      {data.rules.length > 0 && <><h3 className="mt-6 text-sm font-semibold">Reglas detectadas</h3>
        <ul className="mt-3 space-y-2">{data.rules.map((r, i) => <li key={i} className="rounded-xl bg-paper p-3 text-sm"><div className="flex gap-3"><span className="shrink-0 self-start rounded-full bg-white px-2 py-0.5 text-xs font-medium">{RULE_LABEL[r.type]}</span><span>{r.description}</span></div>
          {r.params && r.type !== 'asistencia_minima' ? <label className="mt-2 flex items-start gap-2 text-xs text-muted"><input type="checkbox" className="mt-0.5" checked={r.enabled !== false} onChange={e => setData(d => d && ({ ...d, rules: d.rules.map((x, k) => k === i ? { ...x, enabled: e.target.checked } : x) }))} /><span><strong className="text-ink">Aplicar en mis cálculos:</strong> {describeRule(r)}</span></label> : <p className="mt-2 text-xs text-muted">Solo informativa: no se aplica automáticamente en los cálculos.</p>}</li>)}</ul>
        <p className="mt-2 text-xs text-muted">Las reglas activadas se usan en el simulador, el sustitutorio y la nota final. Desactiva las que no coincidan con tu sílabo.</p></>}

      {events.length > 0 && <><h3 className="mt-6 flex items-center gap-2 text-sm font-semibold"><CalendarDays size={16}/> Fechas para tu calendario</h3>
        <div className="mt-3 space-y-2">{events.map((e, i) => <div key={i} className="grid grid-cols-[auto_1fr_auto_auto] items-center gap-2">
          <input type="checkbox" aria-label="Incluir" checked={e.use} onChange={ev => setEvents(l => l.map((x, k) => k === i ? { ...x, use: ev.target.checked } : x))} />
          <input aria-label="Título" className={field} value={e.title} onChange={ev => setEvents(l => l.map((x, k) => k === i ? { ...x, title: ev.target.value } : x))} />
          <select aria-label="Tipo" className={field} value={e.kind} onChange={ev => setEvents(l => l.map((x, k) => k === i ? { ...x, kind: ev.target.value } : x))}>{EVENT_KINDS.map(k => <option key={k}>{k}</option>)}</select>
          <input aria-label="Fecha" type="date" className={field} value={e.date} onChange={ev => setEvents(l => l.map((x, k) => k === i ? { ...x, date: ev.target.value } : x))} />
        </div>)}</div></>}

      {data.topics.length > 0 && <details className="mt-6"><summary className="cursor-pointer text-sm font-semibold">Temario ({data.topics.length} temas)</summary>
        <ol className="mt-3 space-y-1 text-sm text-muted">{data.topics.map((t, i) => <li key={i}>{t.week ? `Semana ${t.week}: ` : ''}{t.title}</li>)}</ol></details>}

      <div className="mt-7 flex flex-wrap gap-3">
        {file && <label className="flex w-full items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={keepCopy} onChange={e => setKeepCopy(e.target.checked)} /><span>Guardar una copia privada del archivo ({file.name}) para consultarla después. Puedes eliminarla cuando quieras.</span></label>}
        <button onClick={apply} disabled={!totalOk || saving} className="inline-flex items-center gap-2 rounded-full bg-ink px-5 py-2.5 text-sm font-medium text-white disabled:opacity-40">{saving ? <Loader2 className="animate-spin" size={16}/> : <Check size={16}/>} Aplicar al curso</button>
        <button onClick={() => { setPhase('idle'); setData(null); setFile(null); }} disabled={saving} className="rounded-full border border-line px-5 py-2.5 text-sm">Descartar</button>
      </div>
    </div>}

    {phase !== 'review' && <div className={card}>
      <h2 className="flex items-center gap-2 text-lg font-semibold"><FileText size={18}/> Archivo del sílabo</h2>
      {fileInfo.path ? <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-paper p-3 text-sm"><span className="min-w-0 truncate">{fileInfo.name ?? 'Sílabo'}<span className="ml-2 text-xs text-muted">copia privada</span></span>
        <span className="flex gap-2"><button onClick={viewFile} className="inline-flex items-center gap-1 rounded-lg border border-line bg-white px-3 py-1.5 text-sm"><ExternalLink size={14}/> Ver original</button><button onClick={removeFile} className="inline-flex items-center gap-1 rounded-lg border border-line bg-white px-3 py-1.5 text-sm text-red-700"><Trash2 size={14}/> Eliminar</button></span></div>
        : <p className="mt-3 text-sm text-muted">No hay una copia guardada. Se ofrece guardarla al aplicar un sílabo.</p>}
      <div className="mt-4"><label htmlFor="silabo-link" className="flex items-center gap-2 text-sm font-medium"><Link2 size={15}/> Enlace al sílabo (opcional)</label>
        <div className="mt-2 flex flex-wrap gap-2"><input id="silabo-link" type="url" className={`${field} min-w-0 flex-1`} placeholder="https://drive.google.com/..." value={linkDraft} onChange={e => setLinkDraft(e.target.value)} /><button onClick={saveLink} className="rounded-lg bg-ink px-3 py-2 text-sm text-white">Guardar</button></div>
        {fileInfo.link && safeUrl(fileInfo.link) && <a href={safeUrl(fileInfo.link)!} target="_blank" rel="noopener noreferrer" className="mt-2 inline-flex items-center gap-1 text-sm text-accent underline"><ExternalLink size={14}/> Abrir enlace</a>}</div>
      {fileMsg && <p role="status" className="mt-3 text-sm text-accent">{fileMsg}</p>}
    </div>}

    {phase !== 'review' && saved && (saved.rules?.length || saved.topics?.length) ? <div className={card}>
      <h2 className="flex items-center gap-2 text-lg font-semibold"><ScrollText size={18}/> Sílabo guardado</h2>
      {saved.rules && saved.rules.length > 0 && <ul className="mt-4 space-y-2">{saved.rules.map((r, i) => <li key={i} className="flex gap-3 rounded-xl bg-paper p-3 text-sm"><span className="shrink-0 self-start rounded-full bg-white px-2 py-0.5 text-xs font-medium">{RULE_LABEL[r.type] ?? 'Regla'}</span><span>{r.description}{(r as any).params && (r as any).enabled !== false && r.type !== 'asistencia_minima' ? <em className="mt-1 block text-xs not-italic text-accent">Se aplica en cálculos: {describeRule(r as any)}</em> : null}</span></li>)}</ul>}
      {saved.topics && saved.topics.length > 0 && <details className="mt-4"><summary className="cursor-pointer text-sm font-semibold">Temario ({saved.topics.length} temas)</summary><ol className="mt-3 space-y-1 text-sm text-muted">{saved.topics.map((t, i) => <li key={i}>{t.week ? `Semana ${t.week}: ` : ''}{t.title}</li>)}</ol></details>}
    </div> : null}
  </section>;
}
