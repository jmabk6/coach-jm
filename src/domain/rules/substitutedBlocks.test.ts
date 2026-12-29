import "fake-indexeddb/auto";

import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { afterEach, describe, expect, it } from "vitest";
import { db } from "../../db/database";
import type { PerformedExerciseBlock, WorkoutSession } from "../models";
import { resetAndRestore } from "../../features/backup/resetAndRestore";
import { parseBackup } from "../../features/backup/restoreBackup";
import { resumeSeedsForTests, runSeeds } from "../../features/seed/runSeeds";
import { findLastOwnBlockPerformances } from "../../features/workout/lastPerformance";
import { dayTargetOf, isSubstitutedBlock, trackResults } from "./progressionRules";

const block = (exerciseId: string, kg: number, originalExerciseId?: string): PerformedExerciseBlock =>
  ({
    id: "b",
    kind: "exercise",
    sourceBlockId: "v2-muscu-b-chest-press",
    exerciseId,
    ...(originalExerciseId ? { originalExerciseId } : {}),
    status: "performed",
    ownReference: true,
    dayTarget: { sets: [{ loadKg: 50, reps: 8 }] },
    series: [{ id: "s", position: 0, status: "completed", kind: "work", reps: 8, load: { kind: "total", kg }, completedAt: "x" }],
  }) as unknown as PerformedExerciseBlock;

const workout = (id: string, date: string, item: PerformedExerciseBlock): WorkoutSession =>
  ({ id, status: "completed", date, startedAt: `${date}T08:00:00.000Z`, sessionTemplateId: "v2-muscu-b", blocks: [item] }) as unknown as WorkoutSession;

describe("exercice remplacé à Fitness Park", () => {
  it("une brique est remplacée seulement si l'exercice fait diffère du prévu", () => {
    expect(isSubstitutedBlock(block("chest-press", 50))).toBe(false);
    expect(isSubstitutedBlock(block("developpe-couche-barre", 50, "chest-press"))).toBe(true);
    expect(isSubstitutedBlock(block("chest-press", 50, "chest-press"))).toBe(false);
  });

  it("la piste du chest press ignore la séance où il a été remplacé", () => {
    const results = trackResults(
      [workout("w1", "2026-12-14", block("chest-press", 50)), workout("w2", "2026-12-21", block("developpe-couche-barre", 76.5, "chest-press"))],
      ["v2-muscu-b-chest-press"],
    );
    expect(results.map((item) => item.workoutId)).toEqual(["w1"]);
  });

  it("l'objectif du jour du prévu ne s'affiche pas sur le remplaçant", () => {
    expect(dayTargetOf(block("chest-press", 50))).toBeDefined();
    expect(dayTargetOf(block("developpe-couche-barre", 50, "chest-press"))).toBeUndefined();
  });

  it("la référence propre d'une brique ignore une séance où elle a été remplacée", () => {
    const last = findLastOwnBlockPerformances(
      [workout("w1", "2026-12-14", block("chest-press", 50)), workout("w2", "2026-12-21", block("developpe-couche-barre", 76.5, "chest-press"))],
      "v2-muscu-b",
    );
    expect(last.get("v2-muscu-b-chest-press")?.workoutId).toBe("w1");
  });
});

const REAL = "C:/Users/JMA/Downloads/coach-jm-sauvegarde-2026-12-28-1216.json";
const realPath = existsSync(REAL) ? REAL : process.env.COACH_JM_BACKUP_20261228;

describe.skipIf(!realPath)("exercice remplacé — sur la sauvegarde réelle du 28/12", () => {
  afterEach(async () => {
    db.close();
    await db.delete();
  });

  it("aucune piste ne reprend les séries d'un exercice remplacé", async () => {
    await db.delete();
    await db.open();
    await resetAndRestore(parseBackup(await readFile(realPath!, "utf8")), db);
    resumeSeedsForTests();
    await runSeeds();
    const completed = await db.workouts.where("status").equals("completed").toArray();
    const substituted = completed.flatMap((item) =>
      item.blocks.filter((entry): entry is PerformedExerciseBlock => entry.kind === "exercise" && entry.status === "performed" && isSubstitutedBlock(entry) && entry.sourceBlockId !== undefined).map((entry) => ({ workoutId: item.id, sourceBlockId: entry.sourceBlockId! })),
    );
    expect(substituted.length).toBeGreaterThan(0);
    for (const { workoutId, sourceBlockId } of substituted) {
      expect(trackResults(completed, [sourceBlockId]).some((result) => result.workoutId === workoutId), `${workoutId} / ${sourceBlockId}`).toBe(false);
    }
  });
});
