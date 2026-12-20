// Límite diario de análisis: cada uno consume cuota de Gemini. Sin imports, para probarlo solo.
export const MAX_PER_PERSON = 20;
export const MAX_TOTAL = 100;

export interface Usage {
  day: string;
  total: number;
  people: Record<string, number>;
}

// Gasta un análisis. Si no quedan, dice qué límite se alcanzó y no cambia el contador.
export function spend(prev: Usage | undefined, who: string, day: string): Usage | 'person' | 'total' {
  const usage = prev?.day === day ? prev : { day, total: 0, people: {} };
  const used = usage.people[who] ?? 0;
  if (usage.total >= MAX_TOTAL) return 'total';
  if (used >= MAX_PER_PERSON) return 'person';
  return { day, total: usage.total + 1, people: { ...usage.people, [who]: used + 1 } };
}
