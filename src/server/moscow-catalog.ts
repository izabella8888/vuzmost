// Национальные места RAEX-100 2026. Порядок применяется только к планам московских площадок.
export const moscowRankedUniversityIds = [
  "msu", "bmstu", "mephi", "hse", "mgimo", "financial-university", "rudn", "misis", "mai", "miit",
] as const;

// Эти московские площадки идут после вузов с подтверждённым местом.
export const otherMoscowUniversityIds = ["mgutm", "nib-moscow"] as const;

export const moscowUniversityIds = [...moscowRankedUniversityIds, ...otherMoscowUniversityIds] as const;
export type MoscowUniversityId = typeof moscowUniversityIds[number];

export function parseTargetUniversity(value: unknown): MoscowUniversityId | undefined {
  return moscowUniversityIds.find((id) => id === value);
}
