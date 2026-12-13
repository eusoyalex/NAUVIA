// Cliente Supabase simulado con persistencia en localStorage para modo demo (NEXT_PUBLIC_DEMO=1).
type Row = Record<string, any>;
type Tables = {
  profiles: Row[];
  courses: Row[];
  assessments: Row[];
  academic_events: Row[];
  academic_tasks: Row[];
};

const STORAGE_KEY = 'nauvia-demo-db-v1';
const uid = () => Math.random().toString(36).slice(2, 10);
const iso = (d: Date) => d.toISOString();
const inDays = (n: number, h = 9) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  d.setHours(h, 0, 0, 0);
  return iso(d);
};
const U = 'demo-user';

function seedTables(): Tables {
  const SUB = { type: 'sustitutorio', description: 'El sustitutorio reemplaza la nota más baja entre parcial y final, si la mejora.', params: { replaces: 'named', names: ['parcial', 'final'], only_if_higher: true }, enabled: true };
  const RND = { type: 'redondeo', description: 'La nota final se redondea al entero; 0.5 sube.', params: { mode: 'half_up', decimals: 0 }, enabled: true };
  const DRP = { type: 'nota_eliminada', description: 'Se elimina la práctica con la nota más baja.', params: { group: 'práctica', count: 1 }, enabled: true };
  const TOP = ['Límites y continuidad', 'Derivadas', 'Aplicaciones de la derivada', 'Optimización', 'Integral definida', 'Técnicas de integración', 'Integrales impropias', 'Series'].map((title, i) => ({ week: i + 1, title }));
  const SYL1 = { rules: [SUB, DRP, RND], topics: TOP, exams: [{ title: 'Examen final Cálculo II', date: inDays(9).slice(0, 10), from_week: 1, to_week: 8 }] };
  const SYL3 = { rules: [SUB, RND], topics: [], exams: [] };

  const courses: Row[] = [
    { id: 'c1', user_id: U, name: 'Cálculo II', code: 'MAT201', university: 'UNI', career: 'Ing. de Sistemas', term: '2026-II', grading_target: 11, credits: 4, created_at: inDays(-90), syllabus: SYL1 },
    { id: 'c2', user_id: U, name: 'Estructuras de Datos', code: 'INF210', university: 'UNI', career: 'Ing. de Sistemas', term: '2026-II', grading_target: 11, credits: 4, created_at: inDays(-89) },
    { id: 'c3', user_id: U, name: 'Física I', code: 'FIS101', university: 'UNI', career: 'Ing. de Sistemas', term: '2026-I', grading_target: 12, credits: 3, created_at: inDays(-300), syllabus: SYL3 },
    { id: 'c4', user_id: U, name: 'Programación I', code: 'INF101', university: 'UNI', career: 'Ing. de Sistemas', term: '2026-I', grading_target: 11, credits: 3, created_at: inDays(-299) },
  ];
  const A = (c: string, name: string, weight: number, score: number | null) => ({ id: uid(), course_id: c, user_id: U, name, weight, score });
  const assessments: Row[] = [
    A('c1', 'Práctica 1', 0.15, 14), A('c1', 'Parcial', 0.30, 9), A('c1', 'Práctica 2', 0.15, null), A('c1', 'Final', 0.40, null),
    A('c2', 'Laboratorio', 0.20, 17), A('c2', 'Parcial', 0.30, 15), A('c2', 'Proyecto', 0.20, 16), A('c2', 'Final', 0.30, null),
    A('c3', 'Práctica', 0.20, 12), A('c3', 'Parcial', 0.35, 8), A('c3', 'Final', 0.45, 11),
    A('c4', 'Tareas', 0.30, 18), A('c4', 'Parcial', 0.30, 16), A('c4', 'Final', 0.40, 17),
  ];
  const academic_events: Row[] = [
    { id: uid(), user_id: U, title: 'Práctica 2 Cálculo II', kind: 'Práctica calificada', starts_at: inDays(2, 8), ends_at: null, location: null, notes: null, course_id: 'c1', remind_minutes: 60 },
    { id: uid(), user_id: U, title: 'Exposición de proyecto', kind: 'Exposición', starts_at: inDays(5, 15), ends_at: null, location: null, notes: null, course_id: 'c2', remind_minutes: 1440 },
    { id: uid(), user_id: U, title: 'Examen final Cálculo II', kind: 'Examen final', starts_at: inDays(9, 10), ends_at: null, location: null, notes: null, course_id: 'c1', remind_minutes: 1440 },
  ];
  const academic_tasks: Row[] = [
    { id: uid(), user_id: U, title: 'Resolver guía de integrales', description: null, due_at: inDays(1, 20), priority: 'alta', course_id: 'c1', completed: false, completed_at: null },
    { id: uid(), user_id: U, title: 'Subir informe del proyecto', description: 'Incluir diagramas', due_at: inDays(4, 23), priority: 'media', course_id: 'c2', completed: false, completed_at: null },
    { id: uid(), user_id: U, title: 'Repasar árboles AVL', description: null, due_at: null, priority: 'baja', course_id: null, completed: true, completed_at: inDays(-1) },
  ];

  const profiles: Row[] = [{ id: U, full_name: 'Alexandre', university: 'UNI', career: 'Ing. de Sistemas' }];
  return { profiles, courses, assessments, academic_events, academic_tasks };
}

function loadTables(): Tables {
  if (typeof window === 'undefined') return seedTables();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return seedTables();
    const parsed = JSON.parse(raw);
    if (
      Array.isArray(parsed?.profiles) &&
      Array.isArray(parsed?.courses) &&
      Array.isArray(parsed?.assessments) &&
      Array.isArray(parsed?.academic_events) &&
      Array.isArray(parsed?.academic_tasks)
    ) {
      return parsed as Tables;
    }
  } catch {
    // Si el JSON está dañado o bloqueado, se usan los datos iniciales.
  }
  return seedTables();
}

const tables: Record<string, Row[]> = loadTables();

function saveTables() {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(tables));
  } catch {
    // Ignora errores de cuota o modo privado.
  }
}

/** Restaura los datos de ejemplo del modo demo. */
export function resetDemoDb() {
  const fresh = seedTables();
  tables.profiles = fresh.profiles;
  tables.courses = fresh.courses;
  tables.assessments = fresh.assessments;
  tables.academic_events = fresh.academic_events;
  tables.academic_tasks = fresh.academic_tasks;
  if (typeof window !== 'undefined') {
    try { window.localStorage.removeItem(STORAGE_KEY); } catch { /* noop */ }
  }
}

class Q implements PromiseLike<{ data: any; error: any }> {
  private op = 'select';
  private payload: any;
  private filters: ((r: Row) => boolean)[] = [];
  private orders: { c: string; asc: boolean }[] = [];
  private embed = false;
  private one = false;
  private ret = false;

  constructor(private t: string) {}
  select(cols?: string) { if (this.op === 'select') this.op = 'select'; else this.ret = true; this.embed = /assessments\(/.test(cols ?? ''); return this; }
  insert(p: any) { this.op = 'insert'; this.payload = p; return this; }
  update(p: any) { this.op = 'update'; this.payload = p; return this; }
  delete() { this.op = 'delete'; return this; }
  eq(c: string, v: any) { this.filters.push((r) => r[c] === v); return this; }
  gte(c: string, v: any) { this.filters.push((r) => r[c] >= v); return this; }
  order(c: string, o?: { ascending?: boolean }) { this.orders.push({ c, asc: o?.ascending !== false }); return this; }
  single() { this.one = true; return this; }

  private run() {
    const rows = tables[this.t];
    const match = (r: Row) => this.filters.every((f) => f(r));

    if (this.op === 'insert') {
      const list = (Array.isArray(this.payload) ? this.payload : [this.payload]).map((p: Row) => ({ id: uid(), created_at: iso(new Date()), ...p }));
      rows.push(...list);
      saveTables();
      return { data: this.one ? list[0] : list, error: null };
    }

    if (this.op === 'update') {
      rows.filter(match).forEach((r) => Object.assign(r, this.payload));
      saveTables();
      return { data: null, error: null };
    }

    if (this.op === 'delete') {
      for (let i = rows.length - 1; i >= 0; i--) {
        if (match(rows[i])) {
          if (this.t === 'courses') {
            for (let j = tables.assessments.length - 1; j >= 0; j--) {
              if (tables.assessments[j].course_id === rows[i].id) tables.assessments.splice(j, 1);
            }
          }
          rows.splice(i, 1);
        }
      }
      saveTables();
      return { data: null, error: null };
    }

    let out = rows.filter(match).map((r) => ({ ...r }));
    for (const o of [...this.orders].reverse()) {
      out.sort((a, b) => {
        const x = a[o.c], y = b[o.c];
        if (x === y) return 0;
        if (x == null) return 1;
        if (y == null) return -1;
        return (x > y ? 1 : -1) * (o.asc ? 1 : -1);
      });
    }
    if (this.embed) {
      out = out.map((r) => ({
        ...r,
        assessments: tables.assessments.filter((a) => a.course_id === r.id).map((a) => ({ ...a })),
      }));
    }
    return { data: this.one ? out[0] ?? null : out, error: this.one && !out[0] ? { message: 'No encontrado' } : null };
  }

  then<T1, T2>(ok?: any, err?: any): Promise<T1 | T2> {
    return Promise.resolve(this.run()).then(ok, err);
  }
}

const blobs = new Map<string, File>();

export function createDemoClient(): any {
  return {
    storage: {
      from: () => ({
        upload: async (path: string, f: File) => { blobs.set(path, f); return { data: { path }, error: null }; },
        createSignedUrl: async (path: string) => {
          const f = blobs.get(path);
          return f
            ? { data: { signedUrl: URL.createObjectURL(f) }, error: null }
            : { data: null, error: { message: 'En modo demo, el archivo binario solo dura mientras no recargues la página.' } };
        },
        remove: async (paths: string[]) => { paths.forEach((p) => blobs.delete(p)); return { data: null, error: null }; },
      }),
    },
    auth: {
      getUser: async () => ({ data: { user: { id: U, email: 'alexandre@nauvia.app', user_metadata: { full_name: tables.profiles[0]?.full_name ?? 'Alexandre' } } }, error: null }),
      getSession: async () => ({ data: { session: null }, error: null }),
      signOut: async () => ({ error: null }),
      signInWithPassword: async () => ({ data: {}, error: null }),
      signUp: async () => ({ data: {}, error: null }),
    },
    from: (t: string) => new Q(t),
    rpc: async (fn: string, args: any) => {
      if (fn === 'update_course_assessment_formula') {
        for (const a of args.p_assessments) {
          const r = tables.assessments.find((x) => x.id === a.id);
          if (r) { r.name = a.name; r.weight = a.weight; }
        }
        saveTables();
      }
      if (fn === 'replace_course_assessments') {
        for (let i = tables.assessments.length - 1; i >= 0; i--) {
          if (tables.assessments[i].course_id === args.p_course_id) tables.assessments.splice(i, 1);
        }
        for (const a of args.p_assessments) {
          tables.assessments.push({ id: uid(), course_id: args.p_course_id, user_id: U, name: a.name, weight: a.weight, score: null });
        }
        saveTables();
      }
      return { data: null, error: null };
    },
  };
}
