import { db } from "../../db/database";
import type { InstallMarkers, PerformedExerciseBlock, PerformedSeries, WorkoutSession } from "../../domain";

/**
 * Seed 69 — erreurs de saisie de la séance hors Fitness Park « poussée » du
 * 29/12/2026 (sauvegarde du 29/12 à 19:26), signalées par l'utilisateur :
 *
 * - les 3 séries notées sur le chest press (36, 36, 41 kg × 12) étaient de
 *   l'écarté au pec deck : elles passent sur la brique pec deck, et le chest
 *   press devient « non fait » ;
 * - la 4e série d'élévations latérales, validée à 0 kg × 0, n'a pas été
 *   faite : elle est retirée.
 *
 * Chaque correction ne s'applique que si la séance est exactement dans l'état
 * constaté. Une seule fois (marqueur `install.fixSaisies20261229`).
 */

export const POUSSEE_20261229_WORKOUT_ID = "workout-weekly-2026-12-29";
const BLOCK = (suffix: string) => `workout-block-libre-hors-fitness-park-poussee-${suffix}`;
const CHEST_PRESS_BLOCK_ID = BLOCK("chest-press");
const PEC_DECK_BLOCK_ID = BLOCK("pec-deck");
const ELEVATIONS_BLOCK_ID = BLOCK("elevations");
const ELEVATIONS_EMPTY_SET_ID = `${ELEVATIONS_BLOCK_ID}-set-4`;

function exerciseBlock(workout: WorkoutSession, id: string): PerformedExerciseBlock | undefined {
  const block = workout.blocks.find((item) => item.id === id);
  return block?.kind === "exercise" ? block : undefined;
}

function withBlocks(workout: WorkoutSession, changes: Readonly<Record<string, PerformedExerciseBlock>>): WorkoutSession {
  return { ...workout, blocks: workout.blocks.map((block) => changes[block.id] ?? block) };
}

function kgOf(set: PerformedSeries): number | undefined {
  return set.load?.kind === "total" ? set.load.kg : undefined;
}

/** Chest press → pec deck, si le chest press porte exactement 36/36/41 kg × 12 et le pec deck rien. */
export function moveChestPressToPecDeck(workout: WorkoutSession): WorkoutSession | undefined {
  const chest = exerciseBlock(workout, CHEST_PRESS_BLOCK_ID);
  const pecDeck = exerciseBlock(workout, PEC_DECK_BLOCK_ID);
  const done = chest?.series ?? [];
  if (
    chest?.exerciseId !== "chest-press" ||
    chest.status !== "performed" ||
    done.length !== 3 ||
    done.some((set) => set.status !== "completed" || set.reps !== 12) ||
    done.map(kgOf).join("/") !== "36/36/41" ||
    pecDeck?.exerciseId !== "pec-deck" ||
    pecDeck.status !== "not_performed" ||
    (pecDeck.series ?? []).some((set) => set.status !== "not_performed")
  ) {
    return undefined;
  }
  return withBlocks(workout, {
    [PEC_DECK_BLOCK_ID]: {
      ...pecDeck,
      status: "performed",
      series: done.map((set, index) => ({ ...set, id: `${PEC_DECK_BLOCK_ID}-set-${index + 1}`, position: index })),
    },
    [CHEST_PRESS_BLOCK_ID]: {
      ...chest,
      status: "not_performed",
      series: done.map((set, index): PerformedSeries => ({ id: set.id, position: index, status: "not_performed", ...(set.role ? { role: set.role } : {}) })),
    },
  });
}

/** Retire la 4e série d'élévations validée vide (0 kg × 0). */
export function removeEmptyElevationSet(workout: WorkoutSession): WorkoutSession | undefined {
  const elevations = exerciseBlock(workout, ELEVATIONS_BLOCK_ID);
  const series = elevations?.series ?? [];
  const empty = series.find((item) => item.id === ELEVATIONS_EMPTY_SET_ID);
  if (
    elevations?.exerciseId !== "elevations-laterales-halteres" ||
    series.length !== 4 ||
    !empty ||
    empty.status !== "completed" ||
    kgOf(empty) !== 0 ||
    empty.reps !== 0
  ) {
    return undefined;
  }
  return withBlocks(workout, { [ELEVATIONS_BLOCK_ID]: { ...elevations, series: series.filter((item) => item.id !== ELEVATIONS_EMPTY_SET_ID) } });
}

export async function seedFixSaisies20261229(now: string = new Date().toISOString()): Promise<void> {
  await db.transaction("rw", db.workouts, db.settings, async () => {
    const install = (await db.settings.get("install"))?.value as InstallMarkers | undefined;
    if (install?.fixSaisies20261229 !== undefined) return;
    const original = await db.workouts.get(POUSSEE_20261229_WORKOUT_ID);
    if (original) {
      let workout = original;
      for (const fix of [moveChestPressToPecDeck, removeEmptyElevationSet]) workout = fix(workout) ?? workout;
      if (workout !== original) await db.workouts.put({ ...workout, updatedAt: now });
    }
    await db.settings.put({ key: "install", value: { ...install, fixSaisies20261229: now } });
  });
}

/**
 * Seed 70 — à la demande de l'utilisateur, le chest press resté « non fait »
 * (après le seed 69) est retiré de la séance du 29/12 ; les briques suivantes
 * se renumérotent. Seulement s'il ne porte aucune série validée. Une fois.
 */
export function removeEmptyChestPress(workout: WorkoutSession): WorkoutSession | undefined {
  const chest = exerciseBlock(workout, CHEST_PRESS_BLOCK_ID);
  if (
    chest?.exerciseId !== "chest-press" ||
    chest.status !== "not_performed" ||
    (chest.series ?? []).some((set) => set.status === "completed" || set.load !== undefined || set.reps !== undefined)
  ) {
    return undefined;
  }
  return {
    ...workout,
    blocks: workout.blocks.filter((block) => block.id !== CHEST_PRESS_BLOCK_ID).map((block, position) => ({ ...block, position })),
  };
}

export async function seedRetraitChestPress20261229(now: string = new Date().toISOString()): Promise<void> {
  await db.transaction("rw", db.workouts, db.settings, async () => {
    const install = (await db.settings.get("install"))?.value as InstallMarkers | undefined;
    if (install?.retraitChestPress20261229 !== undefined) return;
    const original = await db.workouts.get(POUSSEE_20261229_WORKOUT_ID);
    const workout = original ? removeEmptyChestPress(original) : undefined;
    if (workout) await db.workouts.put({ ...workout, updatedAt: now });
    await db.settings.put({ key: "install", value: { ...install, retraitChestPress20261229: now } });
  });
}

/**
 * Seed 71 — le crunch de la séance du 29/12 a été fait à la machine, pas à la
 * poulie : la brique passe sur `crunch-machine`, séries inchangées. Seulement
 * si elle porte encore le crunch poulie debout avec 36, 50, 59 kg. Une fois.
 */
const CRUNCH_BLOCK_ID = BLOCK("crunch");

export function crunchToMachine(workout: WorkoutSession): WorkoutSession | undefined {
  const crunch = exerciseBlock(workout, CRUNCH_BLOCK_ID);
  const done = crunch?.series ?? [];
  if (crunch?.exerciseId !== "crunch-poulie-debout" || crunch.originalExerciseId !== undefined || done.map(kgOf).join("/") !== "36/50/59") return undefined;
  return withBlocks(workout, { [CRUNCH_BLOCK_ID]: { ...crunch, exerciseId: "crunch-machine" } });
}

export async function seedCrunchMachine20261229(now: string = new Date().toISOString()): Promise<void> {
  await db.transaction("rw", db.workouts, db.settings, async () => {
    const install = (await db.settings.get("install"))?.value as InstallMarkers | undefined;
    if (install?.crunchMachine20261229 !== undefined) return;
    const original = await db.workouts.get(POUSSEE_20261229_WORKOUT_ID);
    const workout = original ? crunchToMachine(original) : undefined;
    if (workout) await db.workouts.put({ ...workout, updatedAt: now });
    await db.settings.put({ key: "install", value: { ...install, crunchMachine20261229: now } });
  });
}
