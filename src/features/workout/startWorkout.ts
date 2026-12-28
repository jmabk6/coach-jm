import {
  getPlannedSession,
  savePlannedSession,
} from "../../db/repositories/programRepository";
import { getActiveRpeScaleVersion } from "../../db/repositories/rpeScaleRepository";
import { getSessionTemplate } from "../../db/repositories/sessionTemplateRepository";
import {
  getInProgressWorkout,
  saveWorkout,
} from "../../db/repositories/workoutRepository";
import { getTestProtocol } from "../../db/repositories/testRepository";
import type {
  Id,
  WorkoutSession,
} from "../../domain";
import { assertRoutineStartable } from "../../domain/rules/sessionTemplateRules";
import { loadActiveFrameVersions } from "../strength/activeFrameVersions";
import { createWorkoutSnapshot, type SnapshotTest } from "./createWorkoutSnapshot";
import { v6SnapshotAdjustments } from "../goals/tractionV6";
import { getAllExercises } from "../../db/repositories/exerciseRepository";
import { withPracticeLocks } from "./practiceLocks";
import { outsideGymStart, type OutsideGymOptions } from "./outsideGymStart";

export async function startWorkout(
  plannedSessionId: Id,
  now: string = new Date().toISOString(),
  /** Muscu hors Fitness Park : le modèle dont on copie les exercices (absent = séance vide). */
  options: OutsideGymOptions = {},
): Promise<WorkoutSession> {
  const plannedSession = await getPlannedSession(
    plannedSessionId,
  );

  if (!plannedSession) {
    throw new Error("Séance planifiée introuvable");
  }

  if (plannedSession.removedAt) {
    throw new Error(
      "Cette séance a été retirée du Planning",
    );
  }

  if (plannedSession.status === "done") {
    throw new Error(
      "Cette séance a déjà été réalisée",
    );
  }

  if (plannedSession.status === "in_progress") {
    throw new Error(
      "Cette séance est déjà en cours",
    );
  }

  const inProgressWorkout =
    await getInProgressWorkout();

  if (inProgressWorkout) {
    throw new Error(
      "Une séance est déjà en cours",
    );
  }

  const template = await getSessionTemplate(
    plannedSession.sessionTemplateId,
  );

  if (!template) {
    throw new Error(
      "Modèle de séance introuvable",
    );
  }

  /* Muscu hors Fitness Park (29/12/2026) : copie des exercices du modèle choisi,
     sans cadre, sans test, sans ajustement : rien ne servira aux charges. */
  const outside = await outsideGymStart(template, options);

  /* Tests attachés (lot G.3) : la version active de chaque protocole est
     capturée au démarrage ; un test replanifié ailleurs, ou d'un protocole
     disparu ou en pause, n'entre pas dans la séance. */
  const tests: SnapshotTest[] = [];
  for (const test of outside ? [] : (plannedSession.tests ?? [])) {
    if (test.rescheduledToPlannedSessionId !== undefined) continue;
    const protocol = await getTestProtocol(test.protocolId);
    if (!protocol || protocol.status !== "active") continue;
    tests.push({ test, protocolVersionId: protocol.activeVersionId });
  }

  /* Une routine vide ne démarre pas, sauf si ses tests en sont le contenu
     (Souplesse et Tronc le lundi soir de la semaine de tests). */
  if (tests.length === 0) assertRoutineStartable(template);

  /* Échelle de RPE en vigueur et versions de cadre actives, capturées au
     démarrage (v1.6, § 4.3 et § 4.5) ; l'échelle est absente seulement si
     aucune version n'existe encore. */
  const [rpeScale, frames] = await Promise.all([getActiveRpeScaleVersion(), loadActiveFrameVersions()]);

  const exercises = await getAllExercises();
  const workout: WorkoutSession = withPracticeLocks({
    id: `workout-${plannedSession.id}`,
    plannedSessionId: plannedSession.id,
    sessionTemplateId: template.id,
    kind: outside ? "outside_gym" : "training",
    ...(rpeScale ? { rpeScaleVersionId: rpeScale.id } : {}),
    source: "planned",
    status: "in_progress",
    date: plannedSession.date,
    startedAt: now,
    lastActionAt: now,
    activeDurationSec: 0,
    /* Pari traction V6 : semaines test allégées (Muscu B, Muscu C, Cardio C de la veille), négatives dès le 01/11. */
    blocks: outside
      ? outside.blocks
      : createWorkoutSnapshot(template, frames.versionIdByExercise, frames.versionById, tests, v6SnapshotAdjustments(template, plannedSession.date)),
    createdAt: now,
    updatedAt: now,
  /* Lot L2 : exercices « À valider » ou « Suspendus » sautés et verrouillés dès le démarrage. */
  }, new Map(exercises.map((exercise) => [exercise.id, exercise])));

  await saveWorkout(workout);

  await savePlannedSession({
    ...plannedSession,
    status: "in_progress",
    workoutId: workout.id,
    updatedAt: now,
  });

  return workout;
}