import type { WorkoutSession } from "../models";

/**
 * Séances « Muscu hors Fitness Park » (29/12/2026) : faites ailleurs
 * (vacances, autre salle), sur d'autres machines. Elles restent dans
 * l'historique et comptent pour l'assiduité (nombre de séances, temps,
 * calendrier), mais aucun calcul de performance ne s'en sert : charges
 * proposées, « Dernière fois », objectifs du jour, perspectives, cadres de
 * progression, records, comparaisons de volume, durées moyennes.
 *
 * La règle porte sur la séance (`kind`), jamais sur son modèle : une
 * séance passée reclassée garde l'identifiant de Muscu A–D.
 */

export const HORS_FITNESS_PARK_TEMPLATE_ID = "libre-hors-fitness-park";
export const OUTSIDE_GYM_LABEL = "Hors Fitness Park";

/** Le modèle « Muscu hors Fitness Park » (vide) ou une séance hors Fitness Park préparée (`libre-hors-fitness-park-…`). */
export function isHorsFitnessParkTemplate(templateId: string): boolean {
  return templateId === HORS_FITNESS_PARK_TEMPLATE_ID || templateId.startsWith(`${HORS_FITNESS_PARK_TEMPLATE_ID}-`);
}

export function isOutsideGym(workout: Pick<WorkoutSession, "kind">): boolean {
  return workout.kind === "outside_gym";
}

/** Vrai si la séance peut servir de référence de performance. */
export function countsForProgression(workout: Pick<WorkoutSession, "kind">): boolean {
  return !isOutsideGym(workout);
}

/** Les séances qui peuvent servir de référence de performance, dans le même ordre. */
export function progressionWorkouts<T extends Pick<WorkoutSession, "kind">>(workouts: ReadonlyArray<T>): T[] {
  return workouts.filter(countsForProgression);
}
