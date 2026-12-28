import { getActiveRpeScaleVersion } from "../../db/repositories/rpeScaleRepository";
import {
  getInProgressWorkout,
  saveWorkout,
} from "../../db/repositories/workoutRepository";
import type { SessionTemplate, WorkoutSession } from "../../domain";
import { assertRoutineStartable } from "../../domain/rules/sessionTemplateRules";
import { loadActiveFrameVersions } from "../strength/activeFrameVersions";
import { createWorkoutSnapshot } from "./createWorkoutSnapshot";
import { getAllExercises } from "../../db/repositories/exerciseRepository";
import { withPracticeLocks } from "./practiceLocks";
import { outsideGymStart, type OutsideGymOptions } from "./outsideGymStart";

/**
 * Démarre une réalisation libre (§10) : sans modèle, la séance part vide
 * et se construit exercice par exercice ; avec un modèle (séance
 * supplémentaire, ou modèle sans planifiée aujourd'hui), les consignes
 * sont copiées comme pour une planifiée. Dans les deux cas, aucune
 * instance n'est créée : le Programme ne bouge pas.
 */
export async function startFreeWorkout(
  date: string,
  now: string = new Date().toISOString(),
  template?: SessionTemplate,
  /** Muscu hors Fitness Park : le modèle dont on copie les exercices (absent = séance vide). */
  options: OutsideGymOptions = {},
): Promise<WorkoutSession> {
  const inProgressWorkout =
    await getInProgressWorkout();

  if (inProgressWorkout) {
    throw new Error(
      "Une séance est déjà en cours",
    );
  }

  if (template) assertRoutineStartable(template);
  const outside = template ? await outsideGymStart(template, options) : undefined;

  /* Échelle de RPE et versions de cadre actives, capturées au démarrage (v1.6, § 4.3, § 4.5). */
  const [rpeScale, frames] = await Promise.all([getActiveRpeScaleVersion(), loadActiveFrameVersions()]);

  const exercises = template ? await getAllExercises() : [];
  const blocks = outside ? outside.blocks : template ? createWorkoutSnapshot(template, frames.versionIdByExercise, frames.versionById) : [];
  const workout: WorkoutSession = withPracticeLocks({
    id: `free-${date}-${now}`,
    ...(template ? { sessionTemplateId: template.id } : {}),
    kind: outside ? "outside_gym" : "training",
    ...(rpeScale ? { rpeScaleVersionId: rpeScale.id } : {}),
    source: "free",
    status: "in_progress",
    date,
    startedAt: now,
    lastActionAt: now,
    activeDurationSec: 0,
    blocks,
    createdAt: now,
    updatedAt: now,
  /* Lot L2 : exercices « À valider » ou « Suspendus » sautés et verrouillés dès le démarrage. */
  }, new Map(exercises.map((exercise) => [exercise.id, exercise])));

  await saveWorkout(workout);

  return workout;
}
