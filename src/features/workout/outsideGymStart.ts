import { db } from "../../db/database";
import { getSessionTemplate } from "../../db/repositories/sessionTemplateRepository";
import type { Id, PerformedBlock, SessionTemplate } from "../../domain";
import { isHorsFitnessParkTemplate, isOutsideGym } from "../../domain/rules/workoutKindRules";
import { createWorkoutSnapshot } from "./createWorkoutSnapshot";
import { withPracticeLocks } from "./practiceLocks";

export interface OutsideGymOptions {
  /** Le modèle de Muscu dont on copie les exercices ; absent = séance vide. */
  baseTemplateId?: Id;
}

/**
 * Muscu hors Fitness Park (29/12/2026) : si le modèle lancé est
 * « Muscu hors Fitness Park », les briques de départ sont la copie du
 * contenu actuel du modèle choisi (Muscu A–D), ou rien (séance vide). Une
 * séance hors Fitness Park préparée (`libre-hors-fitness-park-…`) démarre
 * avec son propre contenu.
 * Jamais de version de cadre, de test ni d'ajustement du pari : la séance
 * ne servira à aucun calcul de charge. Autre modèle : `undefined`.
 */
export async function outsideGymStart(
  template: SessionTemplate,
  options: OutsideGymOptions,
): Promise<{ blocks: PerformedBlock[] } | undefined> {
  if (!isHorsFitnessParkTemplate(template.id)) return undefined;
  /* Séance hors Fitness Park préparée : son propre contenu, sans cadre. */
  if (options.baseTemplateId === undefined) return { blocks: createWorkoutSnapshot(template) };

  const base = await getSessionTemplate(options.baseTemplateId);
  if (!base) throw new Error("Modèle de départ introuvable");

  return { blocks: createWorkoutSnapshot(base) };
}

/** Les modèles dont on peut partir : Muscu A, B, C, D actifs, dans l'ordre des lettres. */
export async function outsideGymBases(): Promise<SessionTemplate[]> {
  return (await db.sessionTemplates.toArray())
    .filter((template) => template.status === "active" && template.category === "Musculation" && template.letter !== undefined && !isHorsFitnessParkTemplate(template.id))
    .sort((a, b) => (a.letter ?? "").localeCompare(b.letter ?? ""));
}

/**
 * Remplit une séance hors Fitness Park encore vide avec la copie du modèle
 * choisi (sans cadre, sans test, sans ajustement). Sans effet sur une autre
 * séance, une séance terminée ou déjà commencée.
 */
export async function fillOutsideGymFrom(workoutId: Id, baseTemplateId: Id, now: string = new Date().toISOString()): Promise<void> {
  const [base, exercises] = await Promise.all([getSessionTemplate(baseTemplateId), db.exercises.toArray()]);
  if (!base) throw new Error("Modèle de départ introuvable");
  const exerciseById = new Map(exercises.map((exercise) => [exercise.id, exercise]));
  await db.transaction("rw", db.workouts, async () => {
    const workout = await db.workouts.get(workoutId);
    if (!workout || !isOutsideGym(workout) || workout.status !== "in_progress" || workout.blocks.length > 0) return;
    /* Comme au démarrage : exercices « À valider » ou « Suspendus » sautés et verrouillés. */
    await db.workouts.put(withPracticeLocks({ ...workout, blocks: createWorkoutSnapshot(base), updatedAt: now }, exerciseById));
  });
}
