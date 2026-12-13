'use client';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { createClient } from '@/lib/supabase';
import { ArrowLeft, Clock, MapPin, Plus, Trash2 } from 'lucide-react';

type CourseItem = { id: string; name: string; code?: string | null };
type ScheduleSlot = {
  id: string;
  day: 'Lunes' | 'Martes' | 'Miércoles' | 'Jueves' | 'Viernes' | 'Sábado';
  startTime: string;
  endTime: string;
  courseName: string;
  location: string;
};

const DAYS: ScheduleSlot['day'][] = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
const STORAGE_KEY = 'nauvia-class-schedule-v1';

const field = 'rounded-lg border border-line bg-paper px-3 py-2 text-sm outline-none focus:border-accent';

function loadSlots(): ScheduleSlot[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export default function HorarioPage() {
  const [courses, setCourses] = useState<CourseItem[]>([]);
  const [slots, setSlots] = useState<ScheduleSlot[]>(() => loadSlots());
  const [day, setDay] = useState<ScheduleSlot['day']>('Lunes');
  const [startTime, setStartTime] = useState('08:00');
  const [endTime, setEndTime] = useState('10:00');
  const [courseName, setCourseName] = useState('');
  const [location, setLocation] = useState('');
  const [msg, setMsg] = useState('');

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const db = createClient();
        const { data } = await db.from('courses').select('id,name,code').order('name');
        if (active && Array.isArray(data)) {
          setCourses(data as CourseItem[]);
          if (data[0] && !courseName) {
            setCourseName((data[0] as CourseItem).name);
          }
        }
      } catch {
        // Sin cursos cargados aún
      }
    })();
    return () => {
      active = false;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  function saveSlots(next: ScheduleSlot[]) {
    setSlots(next);
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignora errores de almacenamiento
      }
    }
  }

  function addSlot(e: React.FormEvent) {
    e.preventDefault();
    setMsg('');
    const cleanCourse = courseName.trim();
    if (!cleanCourse || !startTime || !endTime) return;
    if (endTime <= startTime) {
      setMsg('La hora de fin debe ser posterior a la hora de inicio.');
      return;
    }
    const newSlot: ScheduleSlot = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      day,
      startTime,
      endTime,
      courseName: cleanCourse,
      location: location.trim(),
    };
    saveSlots([...slots, newSlot]);
    setLocation('');
    setMsg('Bloque de clase agregado a tu horario.');
  }

  function removeSlot(id: string) {
    saveSlots(slots.filter((s) => s.id !== id));
    setMsg('Bloque eliminado.');
  }

  const byDay = useMemo(() => {
    const map = new Map<ScheduleSlot['day'], ScheduleSlot[]>();
    for (const d of DAYS) {
      map.set(
        d,
        slots
          .filter((s) => s.day === d)
          .sort((a, b) => a.startTime.localeCompare(b.startTime)),
      );
    }
    return map;
  }, [slots]);

  return (
    <main className="min-h-screen px-5 py-7 sm:px-10">
      <div className="mx-auto max-w-6xl">
        <Link href="/dashboard" className="inline-flex items-center gap-2 text-sm text-muted hover:text-ink">
          <ArrowLeft size={16} /> Volver al panel
        </Link>

        <header className="mt-7 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-sm text-muted">Organización semanal</p>
            <h1 className="mt-1 text-4xl font-semibold tracking-tight">Mi horario de clases</h1>
            <p className="mt-2 text-muted">
              Registra tus días, horas, cursos y aulas para tener tu semana clara de un vistazo.
            </p>
          </div>
        </header>

        <form onSubmit={addSlot} className="mt-7 grid gap-4 rounded-2xl border border-line bg-white p-5 sm:grid-cols-2 lg:grid-cols-6">
          <label className="text-sm font-medium lg:col-span-2">
            Curso
            <input
              list="nauvia-courses-list"
              required
              value={courseName}
              onChange={(e) => setCourseName(e.target.value)}
              placeholder="Ej. Cálculo II"
              className={`${field} mt-1.5 w-full`}
            />
            <datalist id="nauvia-courses-list">
              {courses.map((c) => (
                <option key={c.id} value={c.name} />
              ))}
            </datalist>
          </label>

          <label className="text-sm font-medium">
            Día
            <select
              value={day}
              onChange={(e) => setDay(e.target.value as ScheduleSlot['day'])}
              className={`${field} mt-1.5 w-full`}
            >
              {DAYS.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </label>

          <label className="text-sm font-medium">
            Inicio
            <input
              type="time"
              required
              value={startTime}
              onChange={(e) => setStartTime(e.target.value)}
              className={`${field} mt-1.5 w-full`}
            />
          </label>

          <label className="text-sm font-medium">
            Fin
            <input
              type="time"
              required
              value={endTime}
              onChange={(e) => setEndTime(e.target.value)}
              className={`${field} mt-1.5 w-full`}
            />
          </label>

          <label className="text-sm font-medium">
            Aula / lugar
            <input
              type="text"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="Ej. Pabellón B-204"
              className={`${field} mt-1.5 w-full`}
            />
          </label>

          <div className="flex items-end sm:col-span-2 lg:col-span-6">
            <button
              type="submit"
              className="inline-flex items-center gap-2 rounded-full bg-ink px-5 py-2.5 text-sm font-medium text-white hover:bg-accent"
            >
              <Plus size={16} /> Agregar clase al horario
            </button>
          </div>
        </form>

        {msg && (
          <p role="status" className="mt-4 rounded-xl bg-[#EEF4EF] px-4 py-2.5 text-sm text-accent">
            {msg}
          </p>
        )}

        <section className="mt-8 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {DAYS.map((d) => {
            const daySlots = byDay.get(d) ?? [];
            return (
              <div key={d} className="rounded-2xl border border-line bg-white p-5">
                <div className="flex items-center justify-between border-b border-line pb-3">
                  <h2 className="font-semibold">{d}</h2>
                  <span className="text-xs text-muted">
                    {daySlots.length} {daySlots.length === 1 ? 'clase' : 'clases'}
                  </span>
                </div>

                {daySlots.length === 0 ? (
                  <p className="mt-4 text-xs text-muted">Sin clases registradas este día.</p>
                ) : (
                  <ul className="mt-4 space-y-2.5">
                    {daySlots.map((slot) => (
                      <li key={slot.id} className="rounded-xl bg-paper p-3">
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-sm font-semibold text-ink">{slot.courseName}</p>
                          <button
                            type="button"
                            onClick={() => removeSlot(slot.id)}
                            aria-label={`Eliminar clase ${slot.courseName}`}
                            className="rounded-lg p-1 text-muted hover:bg-white hover:text-red-600"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                        <p className="mt-1.5 flex items-center gap-1.5 text-xs text-muted">
                          <Clock size={13} className="text-accent" />
                          {slot.startTime} – {slot.endTime}
                        </p>
                        {slot.location && (
                          <p className="mt-1 flex items-center gap-1.5 text-xs text-muted">
                            <MapPin size={13} className="text-accent" />
                            {slot.location}
                          </p>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            );
          })}
        </section>
      </div>
    </main>
  );
}
