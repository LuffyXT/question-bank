export function selectedIds(values: string[], limit = 100): number[] | null {
  const parts = values.flatMap((value) => value.split(",")).filter(Boolean);
  if (parts.length > limit || parts.some((value) => !/^[1-9]\d*$/.test(value) || !Number.isSafeInteger(Number(value)))) return null;
  return [...new Set(parts.map(Number))];
}

// Take turns across disciplines. A short discipline is exhausted before the
// remainder is assigned to the other selected disciplines.
export function balancedCounts(capacities: number[], requested: number): number[] | null {
  if (!Number.isSafeInteger(requested) || requested < 1 || requested > 100 || capacities.some((n) => !Number.isSafeInteger(n) || n < 0)) return null;
  if (capacities.reduce((sum, n) => sum + n, 0) < requested) return null;
  const counts = capacities.map(() => 0);
  for (let remaining = requested; remaining > 0;) {
    for (let index = 0; index < counts.length && remaining > 0; index++) {
      if (counts[index] < capacities[index]) { counts[index]++; remaining--; }
    }
  }
  return counts;
}
