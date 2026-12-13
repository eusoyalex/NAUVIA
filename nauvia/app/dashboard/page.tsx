'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase';
import { resetDemoDb } from '@/lib/demo-db';
import { getCoursePassSummary } from '@/lib/pass-target';
import {
  BookOpen,
  Calculator,
  ChartNoAxesCombined,
  GraduationCap,
  LogOut,
  Pencil,
  Plus,
  RotateCcw,
  Target,
  CalendarDays,
  ListTodo,
  Bell,
} from 'lucide-react';

type Course = {
  id: string;
  name: string;
  code: string | null;
  term: string | null;
  grading_target: number;
  syllabus?: unknown;
  assessments: { id: string; name: string; weight: number; score: number | null }[];
};

function formatSpaceName(rawName: string) {
  const first = rawName.trim().split(/\s+/)[0];
  return first ? `${first} Space` : 'Mi Space';
}

export default function Dashboard() {
  const [userId, setUserId] = useState('');
  const [email, setEmail] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [courses, setCourses] = useState<Course[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const router = useRouter();

  const spaceName = formatSpaceName(displayName);

  useEffect(() => {
    document.title = spaceName;
  }, [spaceName]);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const db = createClient();
        const {
          data: { user },
        } = await db.auth.getUser();
        if (!user) {
          if (process.env.NEXT_PUBLIC_REQUIRE_AUTH === '1') {
            router.replace('/login');
            return;
          }
          if (active) {
            setUserId('demo-user');
            setEmail('');
            setDisplayName('Alexandre');
            const { data, error: coursesError } = await db
              .from('courses')
              .select('id,name,code,term,grading_target,syllabus,assessments(id,name,weight,score)')
              .order('created_at', { ascending: false });
            if (coursesError) throw coursesError;
            setCourses((data ?? []) as Course[]);
          }
          return;
        }
        if (!active) return;
        setUserId(user.id);
        setEmail(user.email ?? '');

        const [{ data: prof }, { data, error: coursesError }] = await Promise.all([
          db.from('profiles').select('full_name').eq('id', user.id).single(),
          db
            .from('courses')
            .select('id,name,code,term,grading_target,syllabus,assessments(id,name,weight,score)')
            .order('created_at', { ascending: false }),
        ]);

        const metaName = typeof user.user_metadata?.full_name === 'string' ? user.user_metadata.full_name : '';
        const profileName = typeof (prof as any)?.full_name === 'string' ? (prof as any).full_name : '';
        if (active) setDisplayName(profileName.trim() || metaName.trim() || 'Alexandre');

        if (coursesError) throw coursesError;
        if (active) setCourses((data ?? []) as Course[]);
      } catch (e) {
        if (active) setError(e instanceof Error ? e.message : 'No se pudieron cargar tus cursos.');
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [router]);

  async function logout() {
    const db = createClient();
    await db.auth.signOut();
    router.push('/');
    router.refresh();
  }

  async function editName() {
    const next = window.prompt('¿Cómo quieres que aparezca tu Space? (Escribe tu nombre)', displayName);
    if (next === null) return;
    const clean = next.trim();
    if (!clean) return;
    setDisplayName(clean);
    try {
      const db = createClient();
      await db.from('profiles').update({ full_name: clean, updated_at: new Date().toISOString() }).eq('id', userId);
    } catch {
      // Mantiene el nombre en pantalla incluso si falla la actualización silenciosa.
    }
  }

  const isDemo = process.env.NEXT_PUBLIC_DEMO === '1';

  function handleResetDemo() {
    if (!window.confirm('¿Reiniciar los datos de ejemplo del modo demo?')) return;
    resetDemoDb();
    window.location.reload();
  }

  return (
    <main className="min-h-screen px-5 py-6 sm:px-10">
      <header className="mx-auto flex max-w-6xl items-center justify-between">
        <div className="flex items-center gap-2">
          <Link href="/" className="flex items-center gap-2 font-semibold">
            <span className="rounded-xl bg-ink p-2 text-white">
              <GraduationCap size={19} />
            </span>{' '}
            {spaceName}
          </Link>
          <button
            onClick={editName}
            className="rounded-lg p-1.5 text-muted hover:bg-white hover:text-ink"
            title="Cambiar nombre de tu Space"
            aria-label="Cambiar nombre de tu Space"
          >
            <Pencil size={14} />
          </button>
        </div>
        <div className="flex items-center gap-4">
          {isDemo && (
            <button
              onClick={handleResetDemo}
              className="flex items-center gap-1.5 text-sm text-muted hover:text-ink"
              title="Restaurar datos de ejemplo"
            >
              <RotateCcw size={15} /> Reiniciar demo
            </button>
          )}
          {process.env.NEXT_PUBLIC_REQUIRE_AUTH === '1' && (
            <button onClick={logout} className="flex items-center gap-2 text-sm text-muted hover:text-ink">
              <LogOut size={16} /> Salir
            </button>
          )}
        </div>
      </header>
      <div className="mx-auto max-w-6xl py-12">
        <p className="text-sm text-muted">{email}</p>
        <div className="mt-2 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-4xl font-semibold tracking-tight">{spaceName}</h1>
            <p className="mt-2 text-muted">Organiza tus cursos y planifica tus próximos resultados.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link
              href="/historial"
              className="rounded-full border border-line bg-white px-5 py-3 text-sm font-medium hover:border-accent"
            >
              <ChartNoAxesCombined className="mr-2 inline" size={16} />
              Ver historial
            </Link>
            <Link
              href="/cursos/nuevo"
              className="rounded-full bg-ink px-5 py-3 text-sm font-medium text-white hover:bg-accent"
            >
              <Plus className="mr-2 inline" size={16} />
              Nuevo curso
            </Link>
          </div>
        </div>
        <div className="mt-9 grid gap-4 sm:grid-cols-3">
          <div className="rounded-2xl border border-line bg-white p-5">
            <BookOpen className="text-accent" />
            <p className="mt-4 text-sm text-muted">Cursos registrados</p>
            <p className="mt-1 text-3xl font-semibold">{courses.length}</p>
          </div>
          <div className="rounded-2xl border border-line bg-white p-5">
            <Target className="text-accent" />
            <p className="mt-4 text-sm text-muted">Meta promedio de tus cursos</p>
            <p className="mt-1 text-3xl font-semibold">
              {courses.length
                ? (courses.reduce((sum, c) => sum + Number(c.grading_target), 0) / courses.length).toFixed(2)
                : '—'}
            </p>
          </div>
          <div className="rounded-2xl border border-line bg-white p-5">
            <ChartNoAxesCombined className="text-accent" />
            <p className="mt-4 text-sm text-muted">Evaluaciones guardadas</p>
            <p className="mt-1 text-3xl font-semibold">
              {courses.reduce((n, c) => n + c.assessments.filter((a) => a.score !== null).length, 0)}
            </p>
          </div>
        </div>
        <div className="mt-12">
          <h2 className="text-xl font-semibold">Mis cursos</h2>
          {loading ? (
            <p className="mt-5 text-sm text-muted">Cargando tus cursos...</p>
          ) : error ? (
            <p className="mt-5 rounded-xl bg-white p-4 text-sm text-red-700">{error}</p>
          ) : courses.length === 0 ? (
            <div className="mt-5 rounded-2xl border border-dashed border-line bg-white p-10 text-center">
              <BookOpen className="mx-auto text-muted" size={28} />
              <h3 className="mt-4 font-semibold">Todavía no tienes cursos</h3>
              <p className="mt-2 text-sm text-muted">Crea tu primer curso y configura su fórmula de evaluación.</p>
              <Link href="/cursos/nuevo" className="mt-5 inline-block rounded-full bg-ink px-5 py-3 text-sm text-white">
                Agregar primer curso
              </Link>
            </div>
          ) : (
            <div className="mt-5 grid gap-4 md:grid-cols-2">
              {courses.map((c) => {
                const sim = getCoursePassSummary(c.assessments, c.grading_target, c.syllabus);
                const badgeClass =
                  sim.status === 'passed'
                    ? 'bg-[#EEF4EF] text-accent'
                    : sim.status === 'impossible'
                      ? 'bg-red-50 text-red-700'
                      : 'bg-paper text-ink';
                return (
                  <Link
                    key={c.id}
                    href={`/cursos/${c.id}`}
                    className="group rounded-2xl border border-line bg-white p-5 transition hover:-translate-y-0.5 hover:border-accent hover:shadow-sm"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <h3 className="font-semibold group-hover:text-accent">{c.name}</h3>
                        <p className="mt-1 text-xs text-muted">{[c.code, c.term].filter(Boolean).join(' · ') || 'Curso'}</p>
                      </div>
                      <span className={`shrink-0 rounded-full px-3 py-1 text-xs font-medium ${badgeClass}`}>
                        {sim.badgeLabel}
                      </span>
                    </div>
                    <p className="mt-4 text-xs font-medium text-ink">{sim.detailText}</p>
                    <p className="mt-2 text-xs text-muted">
                      {c.assessments.length} evaluaciones · {c.assessments.filter((a) => a.score !== null).length} registradas · Meta {c.grading_target}
                    </p>
                    <p className="mt-4 text-xs font-medium text-accent">Abrir simulador del curso →</p>
                  </Link>
                );
              })}
            </div>
          )}
        </div>
        <div className="mt-12 grid gap-3 sm:grid-cols-2">
          <Link href="/horario" className="rounded-2xl border border-line bg-white p-5 hover:border-accent">
            <CalendarDays className="text-accent" />
            <p className="mt-3 font-medium">Mi horario de clases</p>
            <p className="mt-1 text-sm text-muted">Registra tus días, horas, cursos y aulas de la semana.</p>
          </Link>
          <Link href="/agenda" className="rounded-2xl border border-line bg-white p-5 hover:border-accent">
            <CalendarDays className="text-accent" />
            <p className="mt-3 font-medium">Calendario de exámenes</p>
            <p className="mt-1 text-sm text-muted">Organiza parciales, finales, prácticas y entregas.</p>
          </Link>
          <Link href="/tareas" className="rounded-2xl border border-line bg-white p-5 hover:border-accent">
            <ListTodo className="text-accent" />
            <p className="mt-3 font-medium">Mi To-do List</p>
            <p className="mt-1 text-sm text-muted">Organiza pendientes, prioridades y fechas límite.</p>
          </Link>
          <Link href="/historial" className="rounded-2xl border border-line bg-white p-5 hover:border-accent">
            <ChartNoAxesCombined className="text-accent" />
            <p className="mt-3 font-medium">Historial por ciclos</p>
            <p className="mt-1 text-sm text-muted">Compara tus promedios y cursos de cada periodo académico.</p>
          </Link>
          <Link href="/cursos/nuevo" className="rounded-2xl border border-line bg-white p-5 hover:border-accent">
            <Calculator className="text-accent" />
            <p className="mt-3 font-medium">Configurar un curso</p>
            <p className="mt-1 text-sm text-muted">Define pesos, evaluaciones y nota mínima.</p>
          </Link>
          <Link href="/agenda" className="rounded-2xl border border-line bg-white p-5 hover:border-accent">
            <Bell className="text-accent" />
            <p className="mt-3 font-medium">Recordatorios</p>
            <p className="mt-1 text-sm text-muted">Consulta tus próximas evaluaciones y avisos.</p>
          </Link>
        </div>
      </div>
    </main>
  );
}
