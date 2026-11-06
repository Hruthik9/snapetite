/**
 * Exercise energy estimates from the 2024 Adult Compendium of Physical Activities (MET values).
 * kcal = MET × body weight (kg) × hours. Gross estimate (includes resting energy), as is standard
 * for consumer trackers; shown to users as an estimate.
 */
export type Intensity = "light" | "moderate" | "vigorous";

export interface ExerciseType {
  id: string;
  label: string;
  emoji: string;
  met: Record<Intensity, number>;
}

export const EXERCISES: ExerciseType[] = [
  { id: "walking", label: "Walking", emoji: "🚶", met: { light: 2.8, moderate: 3.5, vigorous: 5.0 } },
  { id: "running", label: "Running", emoji: "🏃", met: { light: 7.0, moderate: 9.8, vigorous: 11.8 } },
  { id: "cycling", label: "Cycling", emoji: "🚴", met: { light: 5.8, moderate: 7.5, vigorous: 10.0 } },
  { id: "weights", label: "Weight training", emoji: "🏋️", met: { light: 3.5, moderate: 5.0, vigorous: 6.0 } },
  { id: "hiit", label: "HIIT", emoji: "🔥", met: { light: 6.0, moderate: 8.0, vigorous: 10.0 } },
  { id: "swimming", label: "Swimming", emoji: "🏊", met: { light: 5.8, moderate: 7.0, vigorous: 9.8 } },
  { id: "yoga", label: "Yoga", emoji: "🧘", met: { light: 2.3, moderate: 3.0, vigorous: 4.0 } },
  { id: "sports", label: "Sports", emoji: "⚽", met: { light: 5.0, moderate: 7.0, vigorous: 9.0 } },
  { id: "rowing", label: "Rowing", emoji: "🚣", met: { light: 4.8, moderate: 7.0, vigorous: 8.5 } },
  { id: "dance", label: "Dance", emoji: "💃", met: { light: 4.5, moderate: 5.5, vigorous: 7.8 } },
  { id: "elliptical", label: "Elliptical", emoji: "⚙️", met: { light: 4.5, moderate: 5.0, vigorous: 6.5 } },
  { id: "other", label: "Other", emoji: "✨", met: { light: 3.0, moderate: 4.5, vigorous: 6.5 } },
];

export const INTENSITY_LABELS: Record<Intensity, string> = { light: "Light", moderate: "Moderate", vigorous: "Intense" };

export function exerciseById(id: string): ExerciseType {
  return EXERCISES.find((e) => e.id === id) ?? EXERCISES[EXERCISES.length - 1];
}

/** Estimated kcal burned; null when weight is unknown (never guessed). */
export function exerciseKcal(activityId: string, intensity: Intensity, minutes: number, weightKg: number | null | undefined): number | null {
  if (!weightKg || weightKg <= 0 || !(minutes > 0)) return null;
  const met = exerciseById(activityId).met[intensity];
  return Math.round(met * weightKg * (minutes / 60));
}
