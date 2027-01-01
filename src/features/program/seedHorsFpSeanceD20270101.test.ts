import "fake-indexeddb/auto";

import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { afterEach, describe, expect, it } from "vitest";
import { db } from "../../db/database";
import { resetAndRestore } from "../backup/resetAndRestore";
import { parseBackup } from "../backup/restoreBackup";
import { resumeSeedsForTests, runSeeds } from "../seed/runSeeds";
import { HORS_FP_SEANCE_D_ID, MOVED_MUSCU_D_ID, PLANNED_20270101_ID } from "./seedHorsFpSeanceD20270101";

const REAL = "C:/Users/JMA/Downloads/coach-jm-sauvegarde-2027-01-01-1025.json";
const realPath = existsSync(REAL) ? REAL : process.env.COACH_JM_BACKUP_20270101;

describe.skipIf(!realPath)("seed 75 — séance D du 01/01, sur la sauvegarde réelle du 01/01 à 10:25", () => {
  afterEach(async () => {
    db.close();
    await db.delete();
  });

  it("la Muscu D déplacée au 01/01 devient la séance D ; rien d'autre ne bouge dans le planning", async () => {
    await db.delete();
    await db.open();
    await resetAndRestore(parseBackup(await readFile(realPath!, "utf8")), db);
    const before = await db.plannedSessions.toArray();
    expect(await db.plannedSessions.get(MOVED_MUSCU_D_ID)).toMatchObject({ date: "2027-01-01", status: "upcoming", sessionTemplateId: "v2-muscu-d" });
    resumeSeedsForTests();
    await runSeeds();
    const after = await db.plannedSessions.toArray();
    expect(await db.plannedSessions.get(MOVED_MUSCU_D_ID)).toMatchObject({ date: "2027-01-01", status: "upcoming", sessionTemplateId: HORS_FP_SEANCE_D_ID });
    expect(await db.plannedSessions.get(PLANNED_20270101_ID)).toBeUndefined();
    expect(after.filter((item) => item.date === "2027-01-01" && item.removedAt === undefined)).toHaveLength(1);
    const others = (list: typeof after) => list.filter((item) => item.id !== MOVED_MUSCU_D_ID).sort((a, b) => a.id.localeCompare(b.id));
    expect(others(after)).toEqual(others(before));
  });
});
