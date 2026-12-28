import "fake-indexeddb/auto";

import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "../../db/database";
import type { CardioStepSettings, InstallMarkers, PerformedExerciseBlock, SpeedInclineStepSettings, WorkoutSession } from "../../domain";
import { resetAndRestore } from "../backup/resetAndRestore";
import { parseBackup } from "../backup/restoreBackup";
import { resumeSeedsForTests, runSeeds } from "../seed/runSeeds";
import { FIX_EXERCICES_20261228_WORKOUT_IDS } from "./seedFixExercices20261228";
import { FIX_SAISIES_20261228_WORKOUT_IDS, fixSaisies20261228, seedFixSaisies20261228 } from "./seedFixSaisies20261228";
import { OUTSIDE_GYM_20261229 } from "./seedHorsFitnessPark20261229";

/** Seed 65 (28/12/2026) : erreurs de saisie de la sauvegarde du 28/12, corrigées une par une. */

const NOW = "2026-12-28T22:00:00.000Z";
const ROWING = "workout-block-v2-muscu-a-rowing";

function set(index: number, kg: number, reps: number, completedAt: string, rpe?: number) {
  return {
    id: `${ROWING}-set-${index}`, position: index - 1, status: "completed" as const, role: "travail" as const,
    load: { kind: "total" as const, kg }, reps, ...(rpe !== undefined ? { rpe } : {}), sideLimited: false, completedAt, restUnmeasured: true, restComparable: false,
  };
}

/** La Muscu A du 14/12 telle que dans la sauvegarde du 28/12 à 12:16 (parties utiles). */
function muscuA20261214(): WorkoutSession {
  return {
    id: "workout-weekly-2026-12-13", source: "planned", sessionTemplateId: "v2-muscu-a", status: "completed", date: "2026-12-14",
    startedAt: "x", completedAt: "x", endedAt: "x", lastActionAt: "x", activeDurationSec: 2940, createdAt: "x", updatedAt: "2026-12-14T15:01:26.070Z",
    blocks: [
      {
        id: ROWING, sourceBlockId: "v2-muscu-a-rowing", kind: "exercise", position: 2, addedDuringWorkout: false, exerciseId: "rowing-poulie-basse", status: "performed",
        frameVersionId: "frame-v1-rowing-poulie-basse-v4",
        snapshotInstructions: { shape: "reps", sets: 4, reps: { min: 6, max: 8 }, restBetweenSetsSec: 150 },
        series: [
          set(1, 50, 8, "2026-12-14T14:53:28.078Z", 8), set(2, 50, 8, "2026-12-14T14:56:31.691Z", 8), set(3, 50, 8, "2026-12-14T14:59:31.644Z", 9),
          set(4, 0, 0, "2026-12-14T15:00:29.137Z"),
        ],
      },
      {
        id: "workout-block-v2-muscu-a-curl", kind: "exercise", position: 4, addedDuringWorkout: false, exerciseId: "curl-halteres", status: "performed",
        snapshotInstructions: { shape: "reps", sets: 3, reps: { min: 8, max: 12 }, restBetweenSetsSec: 90 },
        series: [{ id: "c1", position: 0, status: "completed", role: "travail", load: { kind: "total", kg: 8 }, reps: 10, rpe: 8, completedAt: "2026-12-14T15:10:00.000Z" }],
      },
    ],
  } as WorkoutSession;
}

const TAPIS = "workout-block-v2-muscu-c-echauffement";
const step = (suffix: string) => `${TAPIS}-step-${suffix}`;
const RUN = step("b4f3dfad-4ee6-4f73-aa70-219262645d4a");

/** Le tapis de la Muscu C du 17/12 tel que dans la sauvegarde du 28/12 à 12:16 (minutes 27 à 36). */
function muscuC20261217(): WorkoutSession {
  const s = (suffix: string, position: number, speedKmh: number, incline: number, original: [number, number] | undefined, completedAt: string, bpm?: number) => ({
    id: step(suffix), position, status: "completed" as const,
    settings: { durationSec: 60, speedKmh, inclinePercent: incline },
    ...(original ? { originalSettings: { durationSec: 360, speedKmh: original[0], inclinePercent: original[1] } } : {}),
    ...(bpm !== undefined ? { bpm } : {}), completedAt,
  });
  return {
    id: "workout-weekly-2026-12-16", source: "planned", sessionTemplateId: "v2-muscu-c", status: "completed", date: "2026-12-17",
    startedAt: "x", completedAt: "x", endedAt: "x", lastActionAt: "x", activeDurationSec: 6126, createdAt: "x", updatedAt: "2026-12-17T13:10:07.933Z",
    blocks: [{
      id: TAPIS, sourceBlockId: "v2-muscu-c-echauffement", kind: "exercise", position: 0, addedDuringWorkout: false, exerciseId: "tapis", status: "performed",
      snapshotInstructions: { shape: "steps", steps: [{ id: "p1", position: 0, durationSec: 480, speedKmh: 5, inclinePercent: 0 }] },
      cardioSteps: [
        s("dd55f4cc-4af7-4cac-b7ea-58a8f7c896dd", 26, 5, 0, [10, 0], "2026-12-17T11:43:53.744Z", 140),
        s("2426011d-4f4e-49cc-b72e-5b3de4d0fde8", 27, 10, 0, [5, 0], "2026-12-17T11:44:02.969Z", 159),
        s("2b3bec77-9af7-4476-b8f4-9b7b38266ea4", 28, 5, 0, [10, 159], "2026-12-17T11:45:40.148Z", 143),
        s("b4f3dfad-4ee6-4f73-aa70-219262645d4a", 29, 10, 159, [5, 143], "2026-12-17T11:46:02.489Z"),
        s("90c28770-f5ff-4290-bd21-c90667fa859f", 30, 5, 0, [10, 159], "2026-12-17T11:47:48.888Z", 142),
        s("9f7ce534-3855-4c28-99f1-830725350a4a", 31, 10, 0, [5, 142], "2026-12-17T11:48:13.867Z", 156),
        s("5ab55dd9-dc26-4967-a018-53b99251a5e5", 32, 5, 0, [10, 159], "2026-12-17T11:49:58.152Z", 142),
        s("7f44d274-d8b1-417d-974c-8bf598379844", 33, 10, 0, [5, 142], "2026-12-17T11:50:08.386Z", 156),
        s("334ccecf-22fc-4ecc-b0ce-3fbfec7b2985", 34, 5, 0, [10, 156], "2026-12-17T11:51:54.406Z", 162),
        s("e317af16-5075-4b35-abca-68ccdfb3b8ee", 35, 5, 0, [5, 162], "2026-12-17T11:55:49.541Z", 121),
      ],
    } as PerformedExerciseBlock],
  } as WorkoutSession;
}

const si = (settings: CardioStepSettings | undefined) => settings as SpeedInclineStepSettings | undefined;
const tapisSteps = (workout: WorkoutSession) => (workout.blocks.find((block) => block.id === TAPIS) as PerformedExerciseBlock).cardioSteps!;

const rowing = (workout: WorkoutSession) => workout.blocks.find((block) => block.id === ROWING) as PerformedExerciseBlock;

describe("erreurs de saisie du 28/12 (seed 65)", () => {
  it("14/12 rowing : la 4e série vide est retirée ; les trois autres et les autres exercices sont identiques", () => {
    const before = muscuA20261214();
    const fixed = fixSaisies20261228(before, NOW)!;
    expect(rowing(fixed).series).toEqual(rowing(before).series!.slice(0, 3));
    expect({ ...rowing(fixed), series: undefined }).toEqual({ ...rowing(before), series: undefined });
    expect(fixed.blocks[1]).toEqual(before.blocks[1]);
    expect(fixed).toEqual({ ...before, blocks: fixed.blocks, updatedAt: NOW });
  });

  it("14/12 rowing : rien si la 4e série n'est plus vide, plus là, ou si la séance n'est pas terminée", () => {
    const fixed = fixSaisies20261228(muscuA20261214(), NOW)!;
    expect(fixSaisies20261228(fixed, NOW)).toBeUndefined();
    const filled = muscuA20261214();
    rowing(filled).series![3] = { ...rowing(filled).series![3]!, load: { kind: "total", kg: 50 }, reps: 6 };
    expect(fixSaisies20261228(filled, NOW)).toBeUndefined();
    expect(fixSaisies20261228({ ...muscuA20261214(), status: "in_progress" }, NOW)).toBeUndefined();
  });
});

describe("erreurs de saisie du 28/12 — tapis du 17/12", () => {
  it("la minute à 10 km/h passe en pente 0 % avec FC 159 ; les pentes « initialement » (FC tapées dans la pente) passent à 0 % ; rien d'autre ne bouge", () => {
    const before = muscuC20261217();
    const fixed = fixSaisies20261228(before, NOW)!;
    expect(tapisSteps(fixed).map((item) => [si(item.settings)!.speedKmh, si(item.settings)!.inclinePercent, si(item.originalSettings)?.inclinePercent, item.bpm])).toEqual([
      [5, 0, 0, 140], [10, 0, 0, 159], [5, 0, 0, 143], [10, 0, 0, 159], [5, 0, 0, 142], [10, 0, 0, 156],
      [5, 0, 0, 142], [10, 0, 0, 156], [5, 0, 0, 162], [5, 0, 0, 121],
    ]);
    expect(tapisSteps(fixed).map((item) => [item.id, item.completedAt, item.settings.durationSec, si(item.originalSettings)?.speedKmh])).toEqual(
      tapisSteps(before).map((item) => [item.id, item.completedAt, item.settings.durationSec, si(item.originalSettings)?.speedKmh]),
    );
    expect(fixed.updatedAt).toBe(NOW);
    expect(fixSaisies20261228(fixed, NOW)).toBeUndefined();
  });

  it("rien si la minute a déjà une FC ou une autre pente", () => {
    const withBpm = muscuC20261217();
    tapisSteps(withBpm).find((item) => item.id === RUN)!.bpm = 158;
    expect(fixSaisies20261228(withBpm, NOW)).toBeUndefined();
    const otherIncline = muscuC20261217();
    si(tapisSteps(otherIncline).find((item) => item.id === RUN)!.settings)!.inclinePercent = 2;
    expect(fixSaisies20261228(otherIncline, NOW)).toBeUndefined();
  });
});

describe("erreurs de saisie du 28/12 — durée du 26/12", () => {
  const muscuA20261226 = () => ({
    id: "workout-weekly-2026-12-20", source: "planned", sessionTemplateId: "v2-muscu-a", status: "completed", date: "2026-12-26",
    startedAt: "2026-12-26T07:14:43.619Z", completedAt: "2026-12-26T21:40:41.421Z", endedAt: "2026-12-26T21:40:41.421Z",
    lastActionAt: "2026-12-26T21:40:41.421Z", activeDurationSec: 51958, createdAt: "x", updatedAt: "2026-12-26T21:40:51.212Z", blocks: [],
  }) as unknown as WorkoutSession;

  it("14 h 25 → 1 h ; heures et contenu inchangés", () => {
    const before = muscuA20261226();
    expect(fixSaisies20261228(before, NOW)).toEqual({ ...before, activeDurationSec: 3600, updatedAt: NOW });
  });

  it("rien si la durée a déjà été modifiée", () => {
    expect(fixSaisies20261228({ ...muscuA20261226(), activeDurationSec: 4000 }, NOW)).toBeUndefined();
  });
});

describe("seed 65", () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
    resumeSeedsForTests();
    await runSeeds();
    const markers = { ...((await db.settings.get("install"))!.value as InstallMarkers) };
    delete markers.fixSaisies20261228;
    await db.settings.put({ key: "install", value: markers });
  });

  afterEach(async () => {
    db.close();
    await db.delete();
  });

  it("une seule fois : corrige, pose le marqueur, ne touche pas aux autres séances", async () => {
    const other = { ...muscuA20261214(), id: "autre" } as WorkoutSession;
    await db.workouts.bulkPut([muscuA20261214(), other]);

    await seedFixSaisies20261228(NOW);

    expect(rowing((await db.workouts.get("workout-weekly-2026-12-13"))!).series).toHaveLength(3);
    expect(await db.workouts.get("autre")).toEqual(other);
    expect(((await db.settings.get("install"))!.value as InstallMarkers).fixSaisies20261228).toBe(NOW);

    await db.workouts.put(muscuA20261214());
    await seedFixSaisies20261228("2026-12-29T08:00:00.000Z");
    expect(rowing((await db.workouts.get("workout-weekly-2026-12-13"))!).series).toHaveLength(4);
  });

  it("base sans ces séances : rien n'est écrit sauf le marqueur", async () => {
    const before = await db.workouts.toArray();
    await seedFixSaisies20261228(NOW);
    expect(await db.workouts.toArray()).toEqual(before);
    expect(((await db.settings.get("install"))!.value as InstallMarkers).fixSaisies20261228).toBe(NOW);
  });
});

/* La sauvegarde de l'utilisateur du 28/12 à 12:16 : dans Téléchargements, ou celle de COACH_JM_BACKUP_20261228. */
const REAL = "C:/Users/JMA/Downloads/coach-jm-sauvegarde-2026-12-28-1216.json";
const realPath = existsSync(REAL) ? REAL : process.env.COACH_JM_BACKUP_20261228;

describe.skipIf(!realPath)("seed 65 — sur la sauvegarde réelle du 28/12", () => {
  afterEach(async () => {
    db.close();
    await db.delete();
  });

  it("chaque correction s'applique ; aucune autre séance ne bouge ; second lancement sans effet", async () => {
    const file = parseBackup(await readFile(realPath!, "utf8"));
    await db.delete();
    await db.open();
    await resetAndRestore(file, db);
    resumeSeedsForTests();
    const before = await db.workouts.toArray();
    await runSeeds();
    const after = await db.workouts.toArray();

    /* Le seed 66 reclasse aussi 4 séances (hors Fitness Park) : vérifié dans son propre test. */
    const touched = new Set<string>([...FIX_EXERCICES_20261228_WORKOUT_IDS, ...FIX_SAISIES_20261228_WORKOUT_IDS, ...OUTSIDE_GYM_20261229.map((item) => item.workoutId)]);
    expect(after.filter((item) => !touched.has(item.id))).toEqual(before.filter((item) => !touched.has(item.id)));

    const muscuA = after.find((item) => item.id === "workout-weekly-2026-12-13")!;
    expect(rowing(muscuA).series!.map((item) => [item.load, item.reps])).toEqual([
      [{ kind: "total", kg: 50 }, 8], [{ kind: "total", kg: 50 }, 8], [{ kind: "total", kg: 50 }, 8],
    ]);

    const tapis = tapisSteps(after.find((item) => item.id === "workout-weekly-2026-12-16")!);
    expect(tapis.some((item) => si(item.settings)!.inclinePercent > 20 || (si(item.originalSettings)?.inclinePercent ?? 0) > 20)).toBe(false);
    expect(tapis.find((item) => item.id === RUN)).toMatchObject({ settings: { speedKmh: 10, inclinePercent: 0 }, bpm: 159 });

    expect(after.find((item) => item.id === "workout-weekly-2026-12-20")!.activeDurationSec).toBe(3600);

    resumeSeedsForTests();
    await runSeeds();
    expect(await db.workouts.toArray()).toEqual(after);
  });
});
