import type { Assessment } from './grades';
import { effectiveFinal, parseRules, roundGrade, type ParsedRules } from './rules';

const EPS = 1e-6;

export type CoursePassSummary = {
  status: 'passed' | 'need_score' | 'impossible' | 'no_assessments';
  badgeLabel: string;
  detailText: string;
  requiredScore: number | null;
  currentAvg: number | null;
  target: number;
};

/**
 * Calcula qué nota promedio (0 a 20) se necesita en las evaluaciones pendientes
 * para alcanzar la meta del curso (`target`). Si el curso tiene reglas de sílabo
 * (eliminación de notas o redondeo), evalúa escenarios uniformes en las pendientes.
 */
export function getCoursePassSummary(
  assessments: Assessment[],
  targetRaw: number,
  rawSyllabus?: unknown,
): CoursePassSummary {
  const target = Number.isFinite(Number(targetRaw)) ? Number(targetRaw) : 10.5;
  if (!assessments || assessments.length === 0) {
    return {
      status: 'no_assessments',
      badgeLabel: `Meta ${target}`,
      detailText: 'Agrega evaluaciones para calcular cuánto necesitas.',
      requiredScore: null,
      currentAvg: null,
      target,
    };
  }

  const completed = assessments.filter((a) => a.score !== null && Number.isFinite(Number(a.score)));
  const pending = assessments.filter((a) => a.score === null || !Number.isFinite(Number(a.score)));

  const totalWeight = assessments.reduce((s, a) => s + Number(a.weight || 0), 0);
  const completedWeight = completed.reduce((s, a) => s + Number(a.weight || 0), 0);
  const currentAvg =
    completedWeight > EPS
      ? completed.reduce((s, a) => s + Number(a.weight || 0) * Number(a.score), 0) / completedWeight
      : null;

  const rules: ParsedRules = parseRules(
    rawSyllabus && typeof rawSyllabus === 'object' && 'rules' in rawSyllabus
      ? (rawSyllabus as { rules?: unknown }).rules
      : rawSyllabus,
  );

  // Si todas las evaluaciones ya tienen nota:
  if (pending.length === 0) {
    const finalRes = effectiveFinal(
      assessments.map((a) => ({
        name: a.name,
        weight: Number(a.weight || 0),
        score: Number(a.score ?? 0),
      })),
      rules,
    );
    const passed = finalRes.rounded + EPS >= target;
    return {
      status: passed ? 'passed' : 'impossible',
      badgeLabel: passed ? `Aprobado (${finalRes.rounded.toFixed(1)})` : `Final ${finalRes.rounded.toFixed(1)}`,
      detailText: passed
        ? `Cerraste con ${finalRes.rounded.toFixed(2)} (meta ${target}).`
        : `Cerraste en ${finalRes.rounded.toFixed(2)}; te faltaron ${(target - finalRes.rounded).toFixed(2)} pts para la meta.`,
      requiredScore: null,
      currentAvg: finalRes.rounded,
      target,
    };
  }

  // Si hay reglas activas (eliminación o redondeo), buscamos la mínima nota uniforme (0.0 a 20.0 en pasos de 0.1)
  if (rules.drops.length > 0 || rules.rounding) {
    let minNeeded: number | null = null;
    for (let tenths = 0; tenths <= 200; tenths += 1) {
      const candidate = tenths / 10;
      const merged = assessments.map((a) => ({
        name: a.name,
        weight: Number(a.weight || 0),
        score: a.score !== null && Number.isFinite(Number(a.score)) ? Number(a.score) : candidate,
      }));
      const res = effectiveFinal(merged, rules);
      if (res.rounded + EPS >= target) {
        minNeeded = candidate;
        break;
      }
    }

    if (minNeeded === null) {
      return {
        status: 'impossible',
        badgeLabel: 'Meta difícil',
        detailText: `Ni con 20.0 en lo pendiente alcanzas ${target} con las reglas actuales.`,
        requiredScore: null,
        currentAvg,
        target,
      };
    }

    if (minNeeded <= 0) {
      return {
        status: 'passed',
        badgeLabel: 'Meta asegurada',
        detailText: `Ya alcanzas la meta ${target} incluso con 0 en lo que falta.`,
        requiredScore: 0,
        currentAvg,
        target,
      };
    }

    const roundedNeeded = roundGrade(minNeeded, { mode: 'up', decimals: 1 });
    return {
      status: 'need_score',
      badgeLabel: `Necesitas ${roundedNeeded.toFixed(1)}`,
      detailText: `Necesitas ~${roundedNeeded.toFixed(1)} en tus ${pending.length} evaluación(es) pendiente(s) para llegar a ${target}.`,
      requiredScore: roundedNeeded,
      currentAvg,
      target,
    };
  }

  // Cálculo directo ponderado cuando no hay reglas especiales de eliminación/redondeo
  const pendingWeight = pending.reduce((s, a) => s + Number(a.weight || 0), 0);
  const earnedPoints = completed.reduce((s, a) => s + Number(a.weight || 0) * Number(a.score), 0);
  const scaleFactor = totalWeight > EPS ? 1 / totalWeight : 1;
  const maxPossible = (earnedPoints + pendingWeight * 20) * scaleFactor;

  if (maxPossible + EPS < target) {
    return {
      status: 'impossible',
      badgeLabel: 'Meta difícil',
      detailText: `Máximo posible ${maxPossible.toFixed(1)} (meta ${target}).`,
      requiredScore: null,
      currentAvg,
      target,
    };
  }

  if (pendingWeight <= EPS) {
    return {
      status: 'no_assessments',
      badgeLabel: `Meta ${target}`,
      detailText: 'Revisa los pesos de tus evaluaciones.',
      requiredScore: null,
      currentAvg,
      target,
    };
  }

  const neededRaw = (target / scaleFactor - earnedPoints) / pendingWeight;
  if (neededRaw <= EPS) {
    return {
      status: 'passed',
      badgeLabel: 'Meta asegurada',
      detailText: `Ya cubriste la meta ${target} con tus notas actuales.`,
      requiredScore: 0,
      currentAvg,
      target,
    };
  }

  const neededClamped = Math.min(20, Math.max(0, neededRaw));
  const neededDisplay = Math.ceil(neededClamped * 10) / 10;

  return {
    status: 'need_score',
    badgeLabel: `Necesitas ${neededDisplay.toFixed(1)}`,
    detailText: `Necesitas ${neededDisplay.toFixed(1)} en lo pendiente (${pending.length}) para llegar a ${target}.`,
    requiredScore: neededDisplay,
    currentAvg,
    target,
  };
}
