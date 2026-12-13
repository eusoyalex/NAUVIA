export type PlanItem = { date: string; title: string; review: boolean };
const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const parse = (s: string) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const DAYS: Record<number, number[]> = { 7: [0, 1, 2, 3, 4, 5, 6], 5: [1, 2, 3, 4, 5], 3: [1, 3, 5], 2: [2, 4] };

/**
 * Reparte los temas en los días disponibles entre hoy y la víspera del examen.
 * El último día de estudio queda para un repaso general. Devuelve [] si no hay días.
 */
export function buildStudyPlan(opts: { topics: string[]; examDate: string; today: string; daysPerWeek: 7 | 5 | 3 | 2 }): PlanItem[] {
  const { topics, examDate, today, daysPerWeek } = opts;
  const exam = parse(examDate), start = parse(today);
  const days: string[] = [];
  for (let d = new Date(start); d < exam; d.setDate(d.getDate() + 1)) if (DAYS[daysPerWeek].includes(d.getDay())) days.push(ymd(d));
  if (days.length === 0 || topics.length === 0) return [];
  const plan: PlanItem[] = [];
  const reviewDay = days.length >= 2 ? days[days.length - 1] : null;
  const studyDays = reviewDay ? days.slice(0, -1) : days;
  const byDay = new Map<string, string[]>();
  topics.forEach((t, i) => {
    const day = studyDays[Math.min(studyDays.length - 1, Math.floor((i * studyDays.length) / topics.length))];
    byDay.set(day, [...(byDay.get(day) ?? []), t]);
  });
  for (const day of studyDays) if (byDay.has(day)) plan.push({ date: day, title: `Repasar: ${byDay.get(day)!.join('; ')}`, review: false });
  if (reviewDay) plan.push({ date: reviewDay, title: 'Repaso general y práctica de ejercicios', review: true });
  return plan;
}
