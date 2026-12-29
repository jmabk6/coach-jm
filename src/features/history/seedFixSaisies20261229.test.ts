import "fake-indexeddb/auto";

import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { afterEach, describe, expect, it } from "vitest";
import { db } from "../../db/database";
import type { PerformedExerciseBlock } from "../../domain";
import { resetAndRestore } from "../backup/resetAndRestore";
import { parseBackup } from "../backup/restoreBackup";
import { resumeSeedsForTests, runSeeds } from "../seed/runSeeds";
import { POUSSEE_20261229_WORKOUT_ID, seedFixSaisies20261229 } from "./seedFixSaisies20261229";

const REAL = "C:/Users/JMA/Downloads/coach-jm-sauvegarde-2026-12-29-1926.json";
const realPath = existsSync(REAL) ? REAL : process.env.COACH_JM_BACKUP_20261229;

const block = (blocks: ReadonlyArray<{ id: string }>, suffix: string) =>
  blocks.find((item) => item.id === `workout-block-libre-hors-fitness-park-poussee-${suffix}`) as PerformedExerciseBlock;

describe.skipIf(!realPath)("seed 69 — saisies du 29/12, sur la sauvegarde réelle du 29/12 à 19:26", () => {
  afterEach(async () => {
    db.close();
    await db.delete();
  });

  it("les 3 séries passent du chest press au pec deck, la série vide d'élévations disparaît, le reste est intact", async () => {
    await db.delete();
    await db.open();
    await resetAndRestore(parseBackup(await readFile(realPath!, "utf8")), db);
    const before = (await db.workouts.get(POUSSEE_20261229_WORKOUT_ID))!;
    resumeSeedsForTests();
    await runSeeds();
    const after = (await db.workouts.get(POUSSEE_20261229_WORKOUT_ID))!;

    const pecDeck = block(after.blocks, "pec-deck");
    expect(pecDeck.status).toBe("performed");
    expect(pecDeck.series!.map((set) => [set.status, set.load?.kind === "total" ? set.load.kg : undefined, set.reps])).toEqual([
      ["completed", 36, 12],
      ["completed", 36, 12],
      ["completed", 41, 12],
    ]);
    /* Seed 70 : le chest press non fait a disparu, les briques sont renumérotées. */
    expect(block(after.blocks, "chest-press")).toBeUndefined();
    expect(after.blocks.map((item) => item.position)).toEqual(after.blocks.map((_, index) => index));
    expect(after.blocks).toHaveLength(before.blocks.length - 1);
    /* Seed 71 : le crunch était à la machine, mêmes séries. */
    expect(block(after.blocks, "crunch")).toMatchObject({ exerciseId: "crunch-machine", series: block(before.blocks, "crunch").series });
    expect(block(after.blocks, "elevations").series!.map((set) => set.load?.kind === "total" ? set.load.kg : undefined)).toEqual([6, 6, 6]);

    /* Les autres briques et la séance elle-même ne bougent pas. */
    const touched = new Set(["pec-deck", "chest-press", "elevations", "crunch"].map((suffix) => `workout-block-libre-hors-fitness-park-poussee-${suffix}`));
    const unpositioned = (blocks: typeof after.blocks) => blocks.filter((item) => !touched.has(item.id)).map((item) => ({ ...item, position: 0 }));
    expect(unpositioned(after.blocks)).toEqual(unpositioned(before.blocks));
    expect({ ...after, blocks: [], updatedAt: "" }).toEqual({ ...before, blocks: [], updatedAt: "" });
    expect(after.kind).toBe("outside_gym");

    /* Une seule fois. */
    const once = (await db.workouts.get(POUSSEE_20261229_WORKOUT_ID))!;
    await seedFixSaisies20261229("2027-01-01T00:00:00.000Z");
    expect(await db.workouts.get(POUSSEE_20261229_WORKOUT_ID)).toEqual(once);
  });
});
