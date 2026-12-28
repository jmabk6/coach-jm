import { db } from "../../db/database";
import type { CardioStepSettings, Id, InstallMarkers, PerformedExerciseBlock, SpeedInclineStepSettings, WorkoutSession } from "../../domain";

/**
 * Seed 65 — erreurs de saisie relevées le 28/12/2026 sur la sauvegarde du
 * 28/12 à 12:16, corrigées une par une avec l'utilisateur.
 *
 * Chaque correction ne s'applique que si sa séance est **exactement** dans
 * l'état constaté ; sinon elle n'est pas touchée. Une seule fois
 * (marqueur `install.fixSaisies20261228`).
 */

interface SaisieFix {
  workoutId: Id;
  /** Résumé lisible de la correction. */
  label: string;
  /** La séance corrigée, ou `undefined` si elle n'est pas dans l'état constaté. */
  apply: (workout: WorkoutSession) => WorkoutSession | undefined;
}

function exerciseBlock(workout: WorkoutSession, id: Id): PerformedExerciseBlock | undefined {
  const block = workout.blocks.find((item) => item.id === id);
  return block?.kind === "exercise" ? block : undefined;
}

function withBlock(workout: WorkoutSession, id: Id, change: (block: PerformedExerciseBlock) => PerformedExerciseBlock): WorkoutSession {
  return { ...workout, blocks: workout.blocks.map((block) => (block.id === id && block.kind === "exercise" ? change(block) : block)) };
}

/* 14/12, Muscu A : 4e série de rowing validée vide par erreur (0 kg × 0, 7 s après la 3e). */
const ROWING_20261214_WORKOUT_ID = "workout-weekly-2026-12-13";
const ROWING_20261214_BLOCK_ID = "workout-block-v2-muscu-a-rowing";
const ROWING_20261214_EMPTY_SET_ID = `${ROWING_20261214_BLOCK_ID}-set-4`;

function removeEmptyRowing20261214(workout: WorkoutSession): WorkoutSession | undefined {
  const rowing = exerciseBlock(workout, ROWING_20261214_BLOCK_ID);
  const series = rowing?.series;
  const empty = series?.find((item) => item.id === ROWING_20261214_EMPTY_SET_ID);
  if (
    rowing?.exerciseId !== "rowing-poulie-basse" ||
    series?.length !== 4 ||
    !empty ||
    empty.status !== "completed" ||
    empty.completedAt !== "2026-12-14T15:00:29.137Z" ||
    empty.load?.kind !== "total" ||
    empty.load.kg !== 0 ||
    empty.reps !== 0
  ) {
    return undefined;
  }
  return withBlock(workout, ROWING_20261214_BLOCK_ID, (block) => ({
    ...block,
    series: block.series!.filter((item) => item.id !== ROWING_20261214_EMPTY_SET_ID),
  }));
}

/*
 * 17/12, Muscu C : sur le fractionné du tapis, la fréquence cardiaque a été
 * tapée dans la case de la pente. Minute à 10 km/h notée pente 159 % sans
 * FC → pente 0 %, FC 159 ; les réglages « initialement » des minutes autour
 * portent les mêmes chiffres (159, 143, 159, 142, 159, 142, 156, 162 %)
 * → pente 0 %.
 */
const TAPIS_20261217_WORKOUT_ID = "workout-weekly-2026-12-16";
const TAPIS_20261217_BLOCK_ID = "workout-block-v2-muscu-c-echauffement";
const TAPIS_20261217_STEP = (suffix: string) => `${TAPIS_20261217_BLOCK_ID}-step-${suffix}`;
const TAPIS_20261217_RUN_STEP_ID = TAPIS_20261217_STEP("b4f3dfad-4ee6-4f73-aa70-219262645d4a");
/** Étape → pente « initialement » constatée, à remettre à 0 %. */
const TAPIS_20261217_ORIGINAL_INCLINES: Readonly<Record<Id, number>> = {
  [TAPIS_20261217_STEP("2b3bec77-9af7-4476-b8f4-9b7b38266ea4")]: 159,
  [TAPIS_20261217_RUN_STEP_ID]: 143,
  [TAPIS_20261217_STEP("90c28770-f5ff-4290-bd21-c90667fa859f")]: 159,
  [TAPIS_20261217_STEP("9f7ce534-3855-4c28-99f1-830725350a4a")]: 142,
  [TAPIS_20261217_STEP("5ab55dd9-dc26-4967-a018-53b99251a5e5")]: 159,
  [TAPIS_20261217_STEP("7f44d274-d8b1-417d-974c-8bf598379844")]: 142,
  [TAPIS_20261217_STEP("334ccecf-22fc-4ecc-b0ce-3fbfec7b2985")]: 156,
  [TAPIS_20261217_STEP("e317af16-5075-4b35-abca-68ccdfb3b8ee")]: 162,
};

function speedIncline(settings: CardioStepSettings | undefined): SpeedInclineStepSettings | undefined {
  return settings !== undefined && "inclinePercent" in settings ? settings : undefined;
}

function fixTapisIncline20261217(workout: WorkoutSession): WorkoutSession | undefined {
  const tapis = exerciseBlock(workout, TAPIS_20261217_BLOCK_ID);
  const steps = tapis?.cardioSteps;
  const run = steps?.find((step) => step.id === TAPIS_20261217_RUN_STEP_ID);
  if (
    tapis?.exerciseId !== "tapis" ||
    !steps ||
    !run ||
    run.status !== "completed" ||
    run.completedAt !== "2026-12-17T11:46:02.489Z" ||
    speedIncline(run.settings)?.speedKmh !== 10 ||
    speedIncline(run.settings)?.inclinePercent !== 159 ||
    run.bpm !== undefined ||
    Object.entries(TAPIS_20261217_ORIGINAL_INCLINES).some(([id, incline]) => speedIncline(steps.find((step) => step.id === id)?.originalSettings)?.inclinePercent !== incline)
  ) {
    return undefined;
  }
  return withBlock(workout, TAPIS_20261217_BLOCK_ID, (block) => ({
    ...block,
    cardioSteps: block.cardioSteps!.map((step) => {
      let next = step;
      const settings = speedIncline(next.settings);
      if (step.id === TAPIS_20261217_RUN_STEP_ID && settings) next = { ...next, settings: { ...settings, inclinePercent: 0 }, bpm: 159 };
      const original = speedIncline(next.originalSettings);
      if (TAPIS_20261217_ORIGINAL_INCLINES[step.id] !== undefined && original) next = { ...next, originalSettings: { ...original, inclinePercent: 0 } };
      return next;
    }),
  }));
}

/*
 * 26/12, Muscu A : séance faite le matin (tapis de 8 h 14 à 8 h 31), séries
 * de muscu saisies le soir (22 h 27 – 22 h 39) et séance fermée à 22 h 40 :
 * durée active 14 h 25 (51 958 s). Durée estimée avec l'utilisateur d'après
 * les exercices faits : 1 h (tapis 35 min, suspension, traction, chest
 * press, pec deck, transitions). Les heures des séries ne bougent pas.
 */
const DUREE_20261226_WORKOUT_ID = "workout-weekly-2026-12-20";
const DUREE_20261226_OBSERVED_SEC = 51958;
const DUREE_20261226_ESTIMATED_SEC = 3600;

function fixDuree20261226(workout: WorkoutSession): WorkoutSession | undefined {
  if (workout.date !== "2026-12-26" || workout.activeDurationSec !== DUREE_20261226_OBSERVED_SEC) return undefined;
  return { ...workout, activeDurationSec: DUREE_20261226_ESTIMATED_SEC };
}

export const FIX_SAISIES_20261228: readonly SaisieFix[] = [
  { workoutId: DUREE_20261226_WORKOUT_ID, label: "26/12 : durée 14 h 25 (séries saisies le soir) → 1 h", apply: fixDuree20261226 },
  { workoutId: TAPIS_20261217_WORKOUT_ID, label: "17/12 tapis : FC 159 tapée dans la pente → pente 0 %, FC 159", apply: fixTapisIncline20261217 },
  { workoutId: ROWING_20261214_WORKOUT_ID, label: "14/12 rowing : 4e série vide (0 kg × 0) retirée", apply: removeEmptyRowing20261214 },
];

export const FIX_SAISIES_20261228_WORKOUT_IDS: readonly Id[] = [...new Set(FIX_SAISIES_20261228.map((fix) => fix.workoutId))];

/** La séance avec toutes ses corrections applicables, ou `undefined` si aucune ne s'applique. */
export function fixSaisies20261228(workout: WorkoutSession, now: string): WorkoutSession | undefined {
  if (workout.status !== "completed") return undefined;
  let current = workout;
  let changed = false;
  for (const fix of FIX_SAISIES_20261228) {
    if (fix.workoutId !== workout.id) continue;
    const next = fix.apply(current);
    if (next) {
      current = next;
      changed = true;
    }
  }
  return changed ? { ...current, updatedAt: now } : undefined;
}

export async function seedFixSaisies20261228(now: string = new Date().toISOString()): Promise<void> {
  await db.transaction("rw", db.workouts, db.settings, async () => {
    const install = (await db.settings.get("install"))?.value as InstallMarkers | undefined;
    if (install?.fixSaisies20261228 !== undefined) return;

    for (const id of FIX_SAISIES_20261228_WORKOUT_IDS) {
      const workout = await db.workouts.get(id);
      const fixed = workout ? fixSaisies20261228(workout, now) : undefined;
      if (fixed) await db.workouts.put(fixed);
    }

    await db.settings.put({ key: "install", value: { ...install, fixSaisies20261228: now } });
  });
}
