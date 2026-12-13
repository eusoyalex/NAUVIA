export type Assessment = {
  id: string;
  name: string;
  weight: number;
  score: number | null;
};

export type GradeStats = {
  earnedPoints: number;
  completedWeight: number;
  currentAverage: number | null;
  projectedFinal: number;
  maxPossible: number;
  minPossible: number;
  pendingWeight: number;
  completion: number;
};

const EPSILON = 1e-9;

function validItems(items: Assessment[]) {
  return items.every((item) =>
    Number.isFinite(item.weight) && item.weight > 0 && item.weight <= 1 &&
    (item.score === null || (Number.isFinite(item.score) && item.score >= 0 && item.score <= 20))
  );
}

/**
 * Calcula el aporte ponderado real y los límites posibles del curso.
 * Los pesos se expresan como decimales: 30% = 0.30.
 */
export function weightedAverage(items: Assessment[]): GradeStats {
  if (!validItems(items)) {
    throw new Error('Hay evaluaciones con pesos o notas inválidos.');
  }

  const completed = items.filter((item) => item.score !== null);
  const pending = items.filter((item) => item.score === null);
  const completedWeight = completed.reduce((sum, item) => sum + item.weight, 0);
  const pendingWeight = pending.reduce((sum, item) => sum + item.weight, 0);
  const totalWeight = completedWeight + pendingWeight;
  const earnedPoints = completed.reduce(
    (sum, item) => sum + item.weight * (item.score ?? 0),
    0,
  );
  const maxPossible = earnedPoints + pendingWeight * 20;
  const minPossible = earnedPoints;

  return {
    earnedPoints,
    completedWeight,
    currentAverage: completedWeight > EPSILON ? earnedPoints / completedWeight : null,
    // Proyección neutral: mantener el promedio acumulado en las evaluaciones pendientes.
    projectedFinal: completedWeight > EPSILON && totalWeight > EPSILON
      ? earnedPoints + (earnedPoints / completedWeight) * pendingWeight
      : 0,
    maxPossible,
    minPossible,
    pendingWeight,
    completion: totalWeight > EPSILON ? completedWeight / totalWeight : 0,
  };
}

export type RequiredScoreResult = {
  value: number;
  feasible: boolean;
  note: string;
};

/** Nota necesaria en una evaluación elegida suponiendo una nota uniforme en las demás pendientes. */
export function requiredScore(
  items: Assessment[],
  target: number,
  selectedId: string,
): RequiredScoreResult | null {
  if (!Number.isFinite(target) || target < 0 || target > 20 || !validItems(items)) return null;
  const selected = items.find((item) => item.id === selectedId);
  if (!selected || selected.score !== null) return null;

  const fixed = items
    .filter((item) => item.id !== selectedId && item.score !== null)
    .reduce((sum, item) => sum + item.weight * (item.score ?? 0), 0);
  const otherPendingWeight = items
    .filter((item) => item.id !== selectedId && item.score === null)
    .reduce((sum, item) => sum + item.weight, 0);
  const remainingWeight = selected.weight + otherPendingWeight;
  const neededWeightedPoints = target - fixed;
  const value = neededWeightedPoints / remainingWeight;
  const feasible = value <= 20 + EPSILON && value >= -EPSILON;

  return {
    value: Math.min(20, Math.max(0, value)),
    feasible,
    note: otherPendingWeight > EPSILON
      ? `Promedio ponderado que necesitarías entre esta evaluación y las demás pendientes: ${value.toFixed(2)}.`
      : 'Nota necesaria en esta evaluación, porque es la única que falta.',
  };
}

export type GradeScenario = { scores: number[]; final: number; weightedEffort: number };

/**
 * Encuentra combinaciones enteras de 0 a 20 para hasta cuatro evaluaciones pendientes.
 * Usa poda por máximo alcanzable para evitar recorrer ramas que ya no pueden aprobar.
 */
export function findScenarios(
  items: Assessment[],
  target: number,
  maxResults = 30,
): GradeScenario[] {
  if (!Number.isFinite(target) || target < 0 || target > 20 || !validItems(items)) return [];
  const fixed = items
    .filter((item) => item.score !== null)
    .reduce((sum, item) => sum + item.weight * (item.score ?? 0), 0);
  const pending = items.filter((item) => item.score === null);
  if (pending.length === 0 || pending.length > 4 || fixed + pending.reduce((s, x) => s + x.weight * 20, 0) + EPSILON < target) return [];

  const suffixMax = new Array<number>(pending.length + 1).fill(0);
  for (let i = pending.length - 1; i >= 0; i -= 1) {
    suffixMax[i] = suffixMax[i + 1] + pending[i].weight * 20;
  }

  const results: GradeScenario[] = [];
  const scores: number[] = [];
  const visit = (index: number, total: number, effort: number) => {
    if (total + suffixMax[index] + EPSILON < target) return;
    if (index === pending.length) {
      if (total + EPSILON >= target) {
        results.push({ scores: [...scores], final: total, weightedEffort: effort });
      }
      return;
    }

    const item = pending[index];
    // Explorar primero las notas bajas produce pronto soluciones de menor exigencia.
    for (let score = 0; score <= 20; score += 1) {
      scores.push(score);
      visit(index + 1, total + item.weight * score, effort + item.weight * score);
      scores.pop();
    }
  };

  visit(0, fixed, 0);
  return results
    .sort((a, b) => a.weightedEffort - b.weightedEffort || a.final - b.final)
    .slice(0, Math.max(1, maxResults));
}

export function formatGrade(value: number | null, digits = 2) {
  return value === null ? '—' : value.toFixed(digits);
}

export type SubstituteResult = {
  required: number;
  feasible: boolean;
  currentFinal: number;
  projectedFinal: number;
  replacedAssessment: string;
};

/** Calcula la nota del sustitutorio suponiendo que reemplaza una evaluación elegida. */
export function requiredSubstituteScore(
  items: Assessment[],
  target: number,
  replacedId: string,
): SubstituteResult | null {
  if (!Number.isFinite(target) || target < 0 || target > 20 || !validItems(items)) return null;
  const replaced = items.find((item) => item.id === replacedId);
  if (!replaced || replaced.score === null) return null;
  const currentFinal = items.reduce((sum, item) => sum + item.weight * (item.score ?? 0), 0);
  const fixedWithoutReplaced = items
    .filter((item) => item.id !== replacedId)
    .reduce((sum, item) => sum + item.weight * (item.score ?? 0), 0);
  const required = (target - fixedWithoutReplaced) / replaced.weight;
  return {
    required: Math.max(0, Math.min(20, required)),
    feasible: required <= 20 + EPSILON,
    currentFinal,
    projectedFinal: required <= 0 ? currentFinal : fixedWithoutReplaced + replaced.weight * Math.max(0, Math.min(20, required)),
    replacedAssessment: replaced.name,
  };
}
