import type { Assessment } from './grades';
import { sanitizeRule, type SilaboRule } from './silabo';

const EPS = 1e-9;

export type Rounding = { mode: 'half_up' | 'down' | 'up' | 'none'; decimals: 0 | 1 };
export type ParsedRules = {
  substitute?: { replaces: 'lowest' | 'named'; names: string[]; onlyIfHigher: boolean };
  drops: { group: string; count: number }[];
  rounding?: Rounding;
  attendance?: number;
};

/** Reglas guardadas del sílabo → reglas activas que el motor sabe aplicar. */
export function parseRules(saved: unknown): ParsedRules {
  const out: ParsedRules = { drops: [] };
  if (!Array.isArray(saved)) return out;
  for (const raw of saved) {
    const r: SilaboRule | null = sanitizeRule(raw);
    if (!r || !r.params || r.enabled === false) continue;
    const p = r.params;
    if (r.type === 'sustitutorio' && p.replaces) out.substitute = { replaces: p.replaces, names: p.names ?? [], onlyIfHigher: p.only_if_higher !== false };
    else if (r.type === 'nota_eliminada' && p.group && p.count) out.drops.push({ group: p.group, count: p.count });
    else if (r.type === 'redondeo' && p.mode) out.rounding = { mode: p.mode, decimals: p.decimals ?? 0 };
    else if (r.type === 'asistencia_minima' && p.percent) out.attendance = p.percent;
  }
  return out;
}

export const hasGradeRules = (r: ParsedRules) => r.drops.length > 0 || !!r.rounding;

export function describeRule(rule: SilaboRule): string | null {
  const p = rule.params; if (!p) return null;
  if (rule.type === 'sustitutorio') return p.replaces === 'named' ? `Reemplaza la nota más baja entre: ${(p.names ?? []).join(', ')}${p.only_if_higher === false ? '' : ' (solo si mejora)'}` : `Reemplaza la nota más baja${p.only_if_higher === false ? '' : ' (solo si mejora)'}`;
  if (rule.type === 'nota_eliminada') return `Se elimina${p.count! > 1 ? `n las ${p.count} notas más bajas` : ' la nota más baja'} del grupo «${p.group}»`;
  if (rule.type === 'redondeo') return `Nota final ${{ half_up: '≥ .5 sube', down: 'hacia abajo', up: 'hacia arriba', none: 'sin redondeo' }[p.mode!]}${p.decimals === 1 ? ' (1 decimal)' : ' (entero)'}`;
  if (rule.type === 'asistencia_minima') return `Asistencia mínima ${p.percent}% (solo informativo)`;
  return null;
}

export function roundGrade(v: number, r?: Rounding) {
  if (!r || r.mode === 'none') return v;
  const f = r.decimals === 1 ? 10 : 1;
  const x = v * f;
  const y = r.mode === 'half_up' ? Math.floor(x + 0.5 + EPS) : r.mode === 'down' ? Math.floor(x + EPS) : Math.ceil(x - EPS);
  return y / f;
}

type Scored = { name: string; weight: number; score: number };

/** Nota final con todas las notas ya definidas: aplica eliminación, sustitutorio y redondeo. */
export function effectiveFinal(items: Scored[], rules: ParsedRules, substitute: number | null = null) {
  const w = items.map((i) => i.weight);
  const dropped = new Set<number>();
  for (const d of rules.drops) {
    const idx = items.map((_, i) => i).filter((i) => !dropped.has(i) && items[i].name.toLowerCase().includes(d.group));
    if (idx.length <= d.count) continue;
    const groupWeight = idx.reduce((s, i) => s + items[i].weight, 0);
    const out = [...idx].sort((a, b) => items[a].score - items[b].score || a - b).slice(0, d.count);
    out.forEach((i) => dropped.add(i));
    const kept = idx.filter((i) => !dropped.has(i));
    const keptWeight = kept.reduce((s, i) => s + items[i].weight, 0);
    kept.forEach((i) => { w[i] = items[i].weight * (groupWeight / keptWeight); });
    out.forEach((i) => { w[i] = 0; });
  }
  const scores = items.map((i) => i.score);
  let replacedIndex = -1;
  if (substitute !== null && rules.substitute) {
    const s = rules.substitute;
    const cands = items.map((_, i) => i).filter((i) => !dropped.has(i) && (s.replaces === 'lowest' || s.names.some((n) => items[i].name.toLowerCase().includes(n))));
    if (cands.length) {
      const low = cands.reduce((a, b) => (scores[b] < scores[a] ? b : a));
      if (!s.onlyIfHigher || substitute > scores[low] + EPS) { scores[low] = substitute; replacedIndex = low; }
    }
  }
  const raw = scores.reduce((sum, sc, i) => sum + w[i] * sc, 0);
  return { raw, rounded: roundGrade(raw, rules.rounding), replacedIndex };
}

/** Nota final del curso si todas las evaluaciones tienen nota; null si faltan. */
export function courseFinal(items: Assessment[], rules: ParsedRules) {
  if (items.length === 0 || items.some((i) => i.score === null)) return null;
  const r = effectiveFinal(items as Scored[], rules);
  return { raw: r.raw, rounded: r.rounded };
}

export type RuleSubstituteResult = {
  alreadyPasses: boolean; feasible: boolean; required: number | null;
  currentRaw: number; currentRounded: number; resultRounded: number | null; replacedName: string | null;
};

/** Nota mínima entera (0–20) del sustitutorio que logra la meta, aplicando las reglas del sílabo. */
export function requiredSubstituteWithRules(items: Assessment[], rules: ParsedRules, target: number): RuleSubstituteResult | null {
  if (!rules.substitute || items.length === 0 || items.some((i) => i.score === null) || !Number.isFinite(target)) return null;
  const base = effectiveFinal(items as Scored[], rules);
  const res: RuleSubstituteResult = { alreadyPasses: base.rounded + EPS >= target, feasible: false, required: null, currentRaw: base.raw, currentRounded: base.rounded, resultRounded: null, replacedName: null };
  if (res.alreadyPasses) return { ...res, feasible: true };
  for (let s = 0; s <= 20; s += 1) {
    const r = effectiveFinal(items as Scored[], rules, s);
    if (r.rounded + EPS >= target) return { ...res, feasible: true, required: s, resultRounded: r.rounded, replacedName: r.replacedIndex >= 0 ? items[r.replacedIndex].name : null };
  }
  return res;
}

/** Combinaciones enteras de notas pendientes (máx. 4) que alcanzan la meta aplicando las reglas. */
export function findScenariosWithRules(items: Assessment[], rules: ParsedRules, target: number, maxResults = 25) {
  const pending = items.map((it, i) => ({ it, i })).filter((x) => x.it.score === null);
  if (pending.length === 0 || pending.length > 4 || !Number.isFinite(target)) return [];

  const limit = Math.max(1, maxResults);
  const full: Scored[] = items.map((x) => ({ name: x.name, weight: x.weight, score: x.score ?? 20 }));
  const out: { scores: number[]; final: number; weightedEffort: number }[] = [];
  const cur: number[] = [];
  let worstEffort = Infinity;

  const insertResult = (entry: { scores: number[]; final: number; weightedEffort: number }) => {
    out.push(entry);
    out.sort((a, b) => a.weightedEffort - b.weightedEffort || a.final - b.final);
    if (out.length > limit) out.length = limit;
    if (out.length === limit) worstEffort = out[limit - 1].weightedEffort;
  };

  const visit = (k: number, effort: number) => {
    if (out.length >= limit && effort > worstEffort + EPS) return;

    if (k === pending.length) {
      const final = effectiveFinal(full, rules).rounded;
      if (final + EPS >= target) {
        insertResult({ scores: [...cur], final, weightedEffort: effort });
      }
      return;
    }

    if (effectiveFinal(full, rules).rounded + EPS < target) return;

    const { it, i } = pending[k];
    for (let s = 0; s <= 20; s += 1) {
      const nextEffort = effort + it.weight * s;
      if (out.length >= limit && nextEffort > worstEffort + EPS) break;
      full[i].score = s;
      cur.push(s);
      visit(k + 1, nextEffort);
      cur.pop();
    }
    full[i].score = 20;
  };

  visit(0, 0);
  return out;
}

export type RuleCourseStats = {
  currentAverage: number | null;
  currentRaw: number | null;
  completedWeight: number;
  maxPossible: number;
  minPossible: number;
  isFinal: boolean;
  rulesApplied: boolean;
};

/** KPIs del curso aplicando nota_eliminada y redondeo del sílabo. */
export function courseStatsWithRules(items: Assessment[], rules: ParsedRules): RuleCourseStats {
  const rulesApplied = hasGradeRules(rules);
  if (items.length === 0) {
    return { currentAverage: null, currentRaw: null, completedWeight: 0, maxPossible: 0, minPossible: 0, isFinal: false, rulesApplied };
  }

  const maxRes = effectiveFinal(
    items.map((x) => ({ name: x.name, weight: x.weight, score: x.score ?? 20 })),
    rules,
  );
  const minRes = effectiveFinal(
    items.map((x) => ({ name: x.name, weight: x.weight, score: x.score ?? 0 })),
    rules,
  );

  const completed = items.filter((x): x is Assessment & { score: number } => x.score !== null);
  const isFinal = completed.length === items.length;

  if (completed.length === 0) {
    return {
      currentAverage: null,
      currentRaw: null,
      completedWeight: 0,
      maxPossible: maxRes.rounded,
      minPossible: minRes.rounded,
      isFinal: false,
      rulesApplied,
    };
  }

  if (isFinal) {
    const fin = effectiveFinal(completed, rules);
    return {
      currentAverage: fin.rounded,
      currentRaw: fin.raw,
      completedWeight: 1,
      maxPossible: fin.rounded,
      minPossible: fin.rounded,
      isFinal: true,
      rulesApplied,
    };
  }

  const w = completed.map((i) => i.weight);
  const dropped = new Set<number>();
  for (const d of rules.drops) {
    const idx = completed.map((_, i) => i).filter((i) => !dropped.has(i) && completed[i].name.toLowerCase().includes(d.group));
    if (idx.length <= d.count) continue;
    const groupWeight = idx.reduce((s, i) => s + completed[i].weight, 0);
    const out = [...idx].sort((a, b) => completed[a].score - completed[b].score || a - b).slice(0, d.count);
    out.forEach((i) => dropped.add(i));
    const kept = idx.filter((i) => !dropped.has(i));
    const keptWeight = kept.reduce((s, i) => s + completed[i].weight, 0);
    kept.forEach((i) => { w[i] = completed[i].weight * (groupWeight / keptWeight); });
    out.forEach((i) => { w[i] = 0; });
  }

  const completedWeight = w.reduce((s, x) => s + x, 0);
  const earned = completed.reduce((s, item, i) => s + w[i] * item.score, 0);
  const currentRaw = completedWeight > EPS ? earned / completedWeight : null;

  return {
    currentAverage: currentRaw,
    currentRaw,
    completedWeight,
    maxPossible: maxRes.rounded,
    minPossible: minRes.rounded,
    isFinal: false,
    rulesApplied,
  };
}
