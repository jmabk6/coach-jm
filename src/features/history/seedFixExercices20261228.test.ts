import "fake-indexeddb/auto";

import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "../../db/database";
import type { InstallMarkers, PerformedExerciseBlock, StrengthMilestone, WorkoutSession } from "../../domain";
import { resetAndRestore } from "../backup/resetAndRestore";
import { parseBackup } from "../backup/restoreBackup";
import { resumeSeedsForTests, runSeeds } from "../seed/runSeeds";
import {
  ECARTE_20261226_MILESTONE_ID,
  FIX_EXERCICES_20261228,
  FIX_EXERCICES_20261228_WORKOUT_IDS,
  fixExercices20261228,
  seedFixExercices20261228,
} from "./seedFixExercices20261228";
import { FIX_SAISIES_20261228_WORKOUT_IDS } from "./seedFixSaisies20261228";
import { OUTSIDE_GYM_20261229 } from "./seedHorsFitnessPark20261229";

/**
 * Seed 64 (28/12/2026) : six briques saisies sous un autre exercice passent
 * sur l'exercice réellement fait, comme un remplacement en séance.
 */

const NOW = "2026-12-28T22:00:00.000Z";

function set(blockId: string, index: number, completedAt: string, kg = 10) {
  return {
    id: `${blockId}-set-${index}`, position: index - 1, status: "completed" as const, role: "travail" as const,
    load: { kind: "total" as const, kg }, reps: 12, rpe: 8, sideLimited: false, completedAt, restUnmeasured: true, restComparable: false,
    note: "note de série",
  };
}

function block(id: string, exerciseId: string, firstSetAt: string, extra: Partial<PerformedExerciseBlock> = {}): PerformedExerciseBlock {
  return {
    id, kind: "exercise", position: 0, addedDuringWorkout: false, exerciseId, status: "performed", note: "consigne du modèle",
    frameVersionId: "frame-x-v1",
    snapshotInstructions: { shape: "reps", sets: 3, reps: { min: 8, max: 12 }, restBetweenSetsSec: 90 },
    series: [set(id, 1, firstSetAt), set(id, 2, "2026-01-01T00:00:00.000Z")],
    ...extra,
  } as PerformedExerciseBlock;
}

function workout(id: string, blocks: PerformedExerciseBlock[]): WorkoutSession {
  return {
    id, source: "planned", status: "completed", date: "2026-12-01", startedAt: "x", completedAt: "x", endedAt: "x",
    lastActionAt: "x", activeDurationSec: 3600, createdAt: "x", updatedAt: "2026-12-01T00:00:00.000Z", blocks,
  } as WorkoutSession;
}

/** Les quatre séances telles que dans la sauvegarde du 28/12 à 12:16 (parties utiles). */
function observed(): WorkoutSession[] {
  return FIX_EXERCICES_20261228_WORKOUT_IDS.map((workoutId) =>
    workout(workoutId, [
      ...FIX_EXERCICES_20261228.filter((fix) => fix.workoutId === workoutId).map((fix) =>
        block(fix.blockId, fix.from, fix.firstSetCompletedAt, fix.planned !== undefined && fix.planned !== fix.from ? { originalExerciseId: fix.planned } : {}),
      ),
      block(`${workoutId}-autre`, "chest-press", "2026-12-01T10:00:00.000Z"),
    ]),
  );
}

const byId = (session: WorkoutSession, id: string) => session.blocks.find((item) => item.id === id) as PerformedExerciseBlock;

describe("correction des exercices saisis sous un autre nom (seed 64)", () => {
  it("chaque brique passe sur l'exercice réellement fait ; l'exercice prévu reste connu ; plus de cadre ; séries et autres briques identiques", () => {
    const expected: Record<string, [string, string | undefined]> = {
      "workout-block-v2-muscu-a-curl": ["curl-incline-halteres", "curl-halteres"],
      "workout-block-v2-muscu-d-crunch": ["crunch-poulie", "crunch-machine"],
      "workout-block-v2-muscu-d-rotary": ["pallof-press", "rotary"],
      "added-97554ee7-9627-4642-b009-dc372a43bf24": ["pec-deck", undefined],
      "workout-block-v2-muscu-b-extension-triceps": ["oiseau-pec-deck", "extension-triceps-poulie"],
      "workout-block-v2-muscu-b-crunch": ["curl-incline-halteres", "crunch-machine"],
    };
    for (const before of observed()) {
      const fixed = fixExercices20261228(before, NOW)!;
      expect(fixed.updatedAt).toBe(NOW);
      for (const item of before.blocks as PerformedExerciseBlock[]) {
        const after = byId(fixed, item.id);
        const target = expected[item.id];
        if (!target) {
          expect(after).toEqual(item);
          continue;
        }
        expect([after.exerciseId, after.originalExerciseId]).toEqual(target);
        expect(after.frameVersionId).toBeUndefined();
        expect(after.series).toEqual(item.series);
        expect(after.note).toMatch(/^Corrigé le 28\/12 : noté par erreur en /);
      }
    }
  });

  it("rien si la brique n'est plus dans l'état constaté (déjà corrigée, autre exercice, autre heure, séance non terminée)", () => {
    for (const before of observed()) {
      const fixed = fixExercices20261228(before, NOW)!;
      expect(fixExercices20261228(fixed, NOW)).toBeUndefined();
      expect(fixExercices20261228({ ...before, status: "in_progress" }, NOW)).toBeUndefined();
      const moved = structuredClone(before);
      for (const item of moved.blocks as PerformedExerciseBlock[]) item.series![0]!.completedAt = "2026-12-31T00:00:00.000Z";
      expect(fixExercices20261228(moved, NOW)).toBeUndefined();
      const other = structuredClone(before);
      for (const item of other.blocks as PerformedExerciseBlock[]) item.exerciseId = "face-pull";
      expect(fixExercices20261228(other, NOW)).toBeUndefined();
    }
  });
});

describe("seed 64", () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
    resumeSeedsForTests();
    await runSeeds();
    const markers = { ...((await db.settings.get("install"))!.value as InstallMarkers) };
    delete markers.fixExercices20261228;
    await db.settings.put({ key: "install", value: markers });
  });

  afterEach(async () => {
    db.close();
    await db.delete();
  });

  const milestone = (id: string, workoutId: string): StrengthMilestone =>
    ({ id, frameVersionId: "frame-v2-ecarte-poulie-v3", workoutId, date: "2026-12-26", value: 50, unit: "kg", createdAt: "x" }) as StrengthMilestone;

  it("une seule fois : corrige les séances, retire le jalon de l'écarté du 26/12, pose le marqueur ; le reste ne bouge pas", async () => {
    const other = workout("autre", [block("b", "curl-halteres", "2026-11-08T18:24:20.603Z")]);
    await db.workouts.bulkPut([...observed(), other]);
    const kept = milestone("milestone-autre", "autre");
    await db.strengthMilestones.bulkPut([milestone(ECARTE_20261226_MILESTONE_ID, "workout-weekly-2026-12-20"), kept]);

    await seedFixExercices20261228(NOW);

    expect(byId((await db.workouts.get("workout-weekly-2026-12-20"))!, "added-97554ee7-9627-4642-b009-dc372a43bf24").exerciseId).toBe("pec-deck");
    expect(byId((await db.workouts.get("workout-weekly-2026-11-19"))!, "workout-block-v2-muscu-d-rotary").exerciseId).toBe("pallof-press");
    expect(await db.workouts.get("autre")).toEqual(other);
    expect(await db.strengthMilestones.get(ECARTE_20261226_MILESTONE_ID)).toBeUndefined();
    expect(await db.strengthMilestones.get("milestone-autre")).toEqual(kept);
    expect(((await db.settings.get("install"))!.value as InstallMarkers).fixExercices20261228).toBe(NOW);

    /* Remise à la main : le seed ne repasse pas. */
    const back = structuredClone((await db.workouts.get("workout-weekly-2026-11-08"))!);
    byId(back, "workout-block-v2-muscu-a-curl").exerciseId = "curl-halteres";
    await db.workouts.put(back);
    await seedFixExercices20261228("2026-12-29T08:00:00.000Z");
    expect(byId((await db.workouts.get("workout-weekly-2026-11-08"))!, "workout-block-v2-muscu-a-curl").exerciseId).toBe("curl-halteres");
  });

  it("écarté du 26/12 déjà modifié : ni la brique ni le jalon ne bougent", async () => {
    const session = observed().find((item) => item.id === "workout-weekly-2026-12-20")!;
    byId(session, "added-97554ee7-9627-4642-b009-dc372a43bf24").series![0]!.completedAt = "2026-12-27T10:00:00.000Z";
    await db.workouts.put(session);
    const kept = milestone(ECARTE_20261226_MILESTONE_ID, "workout-weekly-2026-12-20");
    await db.strengthMilestones.put(kept);

    await seedFixExercices20261228(NOW);

    expect(await db.workouts.get(session.id)).toEqual(session);
    expect(await db.strengthMilestones.get(ECARTE_20261226_MILESTONE_ID)).toEqual(kept);
  });

  it("base sans ces séances : rien n'est écrit sauf le marqueur", async () => {
    const before = await db.workouts.toArray();
    await seedFixExercices20261228(NOW);
    expect(await db.workouts.toArray()).toEqual(before);
    expect(((await db.settings.get("install"))!.value as InstallMarkers).fixExercices20261228).toBe(NOW);
  });
});

/* La sauvegarde de l'utilisateur du 28/12 à 12:16 : dans Téléchargements, ou celle de COACH_JM_BACKUP_20261228. */
const REAL = "C:/Users/JMA/Downloads/coach-jm-sauvegarde-2026-12-28-1216.json";
const realPath = existsSync(REAL) ? REAL : process.env.COACH_JM_BACKUP_20261228;

describe.skipIf(!realPath)("seed 64 — sur la sauvegarde réelle du 28/12", () => {
  afterEach(async () => {
    db.close();
    await db.delete();
  });

  it("les six briques sont corrigées, le jalon de l'écarté retiré ; aucune autre séance ni aucun autre jalon ne bouge", async () => {
    const file = parseBackup(await readFile(realPath!, "utf8"));
    await db.delete();
    await db.open();
    await resetAndRestore(file, db);
    resumeSeedsForTests();
    const before = await db.workouts.toArray();
    const milestonesBefore = await db.strengthMilestones.toArray();
    await runSeeds();

    const after = await db.workouts.toArray();
    /* Le seed 65 corrige aussi des erreurs de saisie : ses séances sont vérifiées dans son propre test. */
    /* Le seed 66 reclasse aussi 4 séances (hors Fitness Park) : vérifié dans son propre test. */
    const touched = new Set<string>([...FIX_EXERCICES_20261228_WORKOUT_IDS, ...FIX_SAISIES_20261228_WORKOUT_IDS, ...OUTSIDE_GYM_20261229.map((item) => item.workoutId)]);
    expect(after.filter((item) => !touched.has(item.id))).toEqual(before.filter((item) => !touched.has(item.id)));
    for (const fix of FIX_EXERCICES_20261228) {
      const corrected = byId(after.find((item) => item.id === fix.workoutId)!, fix.blockId);
      expect(corrected.exerciseId, fix.blockId).toBe(fix.to);
      expect(corrected.frameVersionId, fix.blockId).toBeUndefined();
    }
    expect((await db.strengthMilestones.toArray()).map((item) => item.id).sort()).toEqual(
      /* Les jalons des séances hors Fitness Park sont retirés par le seed 66. */
      milestonesBefore.filter((item) => !OUTSIDE_GYM_20261229.some((outside) => outside.workoutId === item.workoutId)).map((item) => item.id).filter((id) => id !== ECARTE_20261226_MILESTONE_ID).sort(),
    );
    for (const id of ["pec-deck", "oiseau-pec-deck", "curl-incline-halteres"]) expect(await db.exercises.get(id), id).toBeDefined();

    /* Second lancement : plus rien ne bouge. */
    resumeSeedsForTests();
    await runSeeds();
    expect(await db.workouts.toArray()).toEqual(after);
  });
});
