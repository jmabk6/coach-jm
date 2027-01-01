import "fake-indexeddb/auto";

import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { afterEach, describe, expect, it } from "vitest";
import { db } from "../../db/database";
import { resetAndRestore } from "../backup/resetAndRestore";
import { parseBackup } from "../backup/restoreBackup";
import { resumeSeedsForTests, runSeeds } from "../seed/runSeeds";
import { HORS_FP_TIRAGE_ID, PLANNED_20261230_ID } from "./seedHorsFpTirage20261230";
import { HORS_FP_SEANCE_D_ID, PLANNED_20270101_ID } from "./seedHorsFpSeanceD20270101";

const REAL = "C:/Users/JMA/Downloads/coach-jm-sauvegarde-2026-12-29-1926.json";
const realPath = existsSync(REAL) ? REAL : process.env.COACH_JM_BACKUP_20261229;

describe.skipIf(!realPath)("seeds 73 et 74 — planning du 30/12 et des vacances, sur la sauvegarde réelle du 29/12 à 19:26", () => {
  afterEach(async () => {
    db.close();
    await db.delete();
  });

  it("le 30/12, Muscu C devient la séance tirage ; le 31/12 et le reste du planning ne bougent pas", async () => {
    await db.delete();
    await db.open();
    await resetAndRestore(parseBackup(await readFile(realPath!, "utf8")), db);
    const before = await db.plannedSessions.toArray();
    resumeSeedsForTests();
    await runSeeds();
    const after = await db.plannedSessions.toArray();
    expect(await db.plannedSessions.get(PLANNED_20261230_ID)).toMatchObject({ date: "2026-12-30", status: "upcoming", sessionTemplateId: HORS_FP_TIRAGE_ID });
    /* Seed 74 : les séances faites en vacances s'affichent hors Fitness Park dans le planning. */
    const VACANCES = ["weekly-2026-12-23", "weekly-2026-12-24", "weekly-2026-12-20", "weekly-2026-12-28"];
    for (const id of VACANCES) expect(await db.plannedSessions.get(id), id).toMatchObject({ status: "done", sessionTemplateId: "libre-hors-fitness-park" });
    expect(await db.plannedSessions.get("weekly-2026-12-29")).toMatchObject({ sessionTemplateId: "libre-hors-fitness-park-poussee" });
    /* Les séances réalisées gardent leur modèle de départ. */
    expect((await db.workouts.get("workout-weekly-2026-12-23"))?.sessionTemplateId).toBe("v2-muscu-c");
    /* Seed 75 : la séance D du 01/01 ajoutée au planning (aucune séance ce jour-là). */
    expect(before.filter((item) => item.date === "2027-01-01")).toEqual([]);
    expect(await db.plannedSessions.get(PLANNED_20270101_ID)).toMatchObject({ date: "2027-01-01", status: "upcoming", sessionTemplateId: HORS_FP_SEANCE_D_ID });
    const untouched = new Set([PLANNED_20261230_ID, PLANNED_20270101_ID, ...VACANCES]);
    const others = (list: typeof after) => list.filter((item) => !untouched.has(item.id) && item.date <= "2027-01-31").sort((a, b) => a.id.localeCompare(b.id));
    expect(others(after)).toEqual(others(before));
  });
});
