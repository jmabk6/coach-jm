import "fake-indexeddb/auto";

import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "../../db/database";
import type { InstallMarkers, PerformedExerciseBlock, StrengthMilestone, WorkoutSession } from "../../domain";
import { detectStagnation, listVersionSessions, proposeRaise } from "../../domain/rules/strengthRules";
import { calculateSessionTemplateDuration } from "../../domain/rules/sessionTemplateRules";
import { HORS_FITNESS_PARK_TEMPLATE_ID } from "../../domain/rules/workoutKindRules";
import { readBackup, serializeBackup } from "../backup/exportBackup";
import { resetAndRestore } from "../backup/resetAndRestore";
import { parseBackup } from "../backup/restoreBackup";
import { betSessions } from "../goals/tractionBet";
import { dayTargetForTrack, loadDayTargetContext } from "../perspectives/dayTargets";
import { loadPerspectives } from "../perspectives/loadPerspectives";
import { resumeSeedsForTests, runSeeds } from "../seed/runSeeds";
import { currentLoadOf, lastSessionOutcome } from "../strength/frameReadings";
import { findLastOwnBlockPerformances, findLastPerformances } from "../workout/lastPerformance";
import { computeWorkoutRecords } from "../workout/workoutRecords";
import { compareVolumeToPrevious } from "../workout/workoutRecap";
import { OUTSIDE_GYM_20261229, seedHorsFitnessPark20261229, toOutsideGym } from "./seedHorsFitnessPark20261229";

const NOW = "2026-12-29T12:00:00.000Z";

function exerciseBlock(id: string, frameVersionId?: string): PerformedExerciseBlock {
  return {
    id,
    kind: "exercise",
    exerciseId: "chest-press",
    position: 0,
    status: "completed",
    addedDuringWorkout: false,
    ...(frameVersionId ? { frameVersionId } : {}),
    series: [{ id: `${id}-s1`, position: 0, status: "completed", reps: 8, load: { kind: "total", kg: 50 }, completedAt: "2026-12-28T08:00:00.000Z" }],
  } as unknown as PerformedExerciseBlock;
}

function muscuB(overrides: Partial<WorkoutSession> = {}): WorkoutSession {
  return {
    id: "workout-weekly-2026-12-28",
    plannedSessionId: "weekly-2026-12-28",
    sessionTemplateId: "v2-muscu-b",
    kind: "training",
    source: "planned",
    status: "completed",
    date: "2026-12-28",
    startedAt: "2026-12-28T07:30:00.000Z",
    endedAt: "2026-12-28T08:40:00.000Z",
    lastActionAt: "2026-12-28T08:40:00.000Z",
    activeDurationSec: 3701,
    blocks: [exerciseBlock("b1", "frame-v-chest")],
    createdAt: "2026-12-28T07:30:00.000Z",
    updatedAt: "2026-12-28T08:40:00.000Z",
    ...overrides,
  } as WorkoutSession;
}

describe("seed 66 — reclassement d'une séance", () => {
  it("passe en hors Fitness Park, retire le palier, garde séries, date, modèle et lien au planning", () => {
    const before = muscuB();
    const after = toOutsideGym(before, NOW)!;
    expect(after.kind).toBe("outside_gym");
    expect((after.blocks[0] as PerformedExerciseBlock).frameVersionId).toBeUndefined();
    expect((after.blocks[0] as PerformedExerciseBlock).series).toEqual((before.blocks[0] as PerformedExerciseBlock).series);
    expect([after.date, after.sessionTemplateId, after.plannedSessionId, after.activeDurationSec]).toEqual([
      before.date, before.sessionTemplateId, before.plannedSessionId, before.activeDurationSec,
    ]);
  });

  it("ne touche pas une séance dans un autre état", () => {
    expect(toOutsideGym(muscuB({ date: "2026-12-27" }), NOW)).toBeUndefined();
    expect(toOutsideGym(muscuB({ sessionTemplateId: "v2-muscu-a" }), NOW)).toBeUndefined();
    expect(toOutsideGym(muscuB({ status: "in_progress" }), NOW)).toBeUndefined();
    expect(toOutsideGym(muscuB({ id: "autre" }), NOW)).toBeUndefined();
  });
});

describe("seed 66 — en base", () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
    resumeSeedsForTests();
    await runSeeds();
    const markers = { ...((await db.settings.get("install"))!.value as InstallMarkers) };
    delete markers.horsFitnessPark20261229;
    await db.settings.put({ key: "install", value: markers });
    await db.sessionTemplates.delete(HORS_FITNESS_PARK_TEMPLATE_ID);
  });

  afterEach(async () => {
    db.close();
    await db.delete();
  });

  it("installe le modèle, reclasse, retire le jalon, défige la version, une seule fois", async () => {
    await db.workouts.put(muscuB());
    const milestone = { id: "m-28", workoutId: "workout-weekly-2026-12-28", frameVersionId: "frame-v-chest", date: "2026-12-28" } as unknown as StrengthMilestone;
    await db.strengthMilestones.put(milestone);
    const version = await db.strengthFrameVersions.toCollection().first();
    if (version) {
      await db.strengthFrameVersions.put({ ...version, id: "frame-v-chest", firstOfficialWorkoutId: "workout-weekly-2026-12-28", frozenAt: "2026-12-28T08:40:00.000Z", currentTarget: { ...(version.currentTarget ?? {}), fromMilestoneId: "m-28" } as never });
    }

    await seedHorsFitnessPark20261229(NOW);

    const template = await db.sessionTemplates.get(HORS_FITNESS_PARK_TEMPLATE_ID);
    expect(template).toMatchObject({ name: "Muscu hors Fitness Park", category: "Musculation", status: "active", blocks: [] });
    expect((await db.workouts.get("workout-weekly-2026-12-28"))!.kind).toBe("outside_gym");
    expect(await db.strengthMilestones.get("m-28")).toBeUndefined();
    if (version) {
      const after = (await db.strengthFrameVersions.get("frame-v-chest"))!;
      expect(after.firstOfficialWorkoutId).toBeUndefined();
      expect(after.frozenAt).toBeUndefined();
      expect(after.currentTarget).toBeUndefined();
    }
    expect(((await db.settings.get("install"))!.value as InstallMarkers).horsFitnessPark20261229).toBe(NOW);

    const snapshot = await db.workouts.toArray();
    await seedHorsFitnessPark20261229("2026-12-30T00:00:00.000Z");
    expect(await db.workouts.toArray()).toEqual(snapshot);
  });

  it("une erreur au milieu : rien n'est écrit, pas de marqueur", async () => {
    await db.workouts.put(muscuB());
    const spy = vi.spyOn(db.strengthMilestones, "bulkDelete").mockImplementation(() => {
      throw new Error("panne");
    });
    await expect(seedHorsFitnessPark20261229(NOW)).rejects.toThrow("panne");
    spy.mockRestore();
    expect((await db.workouts.get("workout-weekly-2026-12-28"))!.kind).toBe("training");
    expect(await db.sessionTemplates.get(HORS_FITNESS_PARK_TEMPLATE_ID)).toBeUndefined();
    expect(((await db.settings.get("install"))!.value as InstallMarkers).horsFitnessPark20261229).toBeUndefined();
  });
});

const REAL = "C:/Users/JMA/Downloads/coach-jm-sauvegarde-2026-12-28-1216.json";
const realPath = existsSync(REAL) ? REAL : process.env.COACH_JM_BACKUP_20261228;
const OUTSIDE_IDS = new Set(OUTSIDE_GYM_20261229.map((item) => item.workoutId));

/** Tout ce qui fixe tes charges et ta progression, calculé sur la base ouverte. */
async function performanceReading() {
  const completed = await db.workouts.where("status").equals("completed").toArray();
  const [versions, milestones, templates] = await Promise.all([
    db.strengthFrameVersions.toArray(),
    db.strengthMilestones.toArray(),
    db.sessionTemplates.toArray(),
  ]);
  const context = await loadDayTargetContext(completed);
  const fitnessPark = completed.filter((workout) => !OUTSIDE_IDS.has(workout.id));
  const exerciseById = new Map((await db.exercises.toArray()).map((exercise) => [exercise.id, exercise]));
  const lastByTemplate = ["v2-muscu-a", "v2-muscu-b", "v2-muscu-c", "v2-muscu-d"].map((id) =>
    fitnessPark.filter((workout) => workout.sessionTemplateId === id).sort((a, b) => b.startedAt.localeCompare(a.startedAt))[0],
  );
  return {
    dayTargets: context.tracks.map((track) => [track.id, dayTargetForTrack(track.id, "2027-01-04", context, NOW)]),
    perspectives: await loadPerspectives("2027-01-04", NOW),
    lastPerformances: [...findLastPerformances(completed)],
    ownBlocks: ["v2-muscu-a", "v2-muscu-b", "v2-muscu-c", "v2-muscu-d"].map((id) => [...findLastOwnBlockPerformances(completed, id)]),
    frames: versions.map((version) => ({
      id: version.id,
      version,
      raise: proposeRaise(version, milestones.filter((item) => item.frameVersionId === version.id), completed),
      stagnation: detectStagnation(version, completed, milestones),
      sessions: listVersionSessions(version, completed),
      last: lastSessionOutcome(version, completed),
    })),
    currentLoads: [...exerciseById.keys()].map((id) => [id, currentLoadOf(id, "kg", completed)]),
    milestones: milestones.sort((a, b) => a.id.localeCompare(b.id)),
    records: lastByTemplate.map((workout) => workout && computeWorkoutRecords(workout, completed, exerciseById)),
    volumes: lastByTemplate.map((workout) => workout && compareVolumeToPrevious(workout, completed, exerciseById)),
    bet: betSessions(completed),
    durations: templates.sort((a, b) => a.id.localeCompare(b.id)).map((template) => [template.id, calculateSessionTemplateDuration(template, completed)]),
  };
}

async function restoreAndSeed(text: string): Promise<void> {
  db.close();
  await db.delete();
  await db.open();
  await resetAndRestore(parseBackup(text), db);
  resumeSeedsForTests();
  await runSeeds();
}

describe.skipIf(!realPath)("seed 66 — sur la sauvegarde réelle du 28/12", () => {
  afterEach(async () => {
    db.close();
    await db.delete();
  });

  it("tes charges Fitness Park sont exactement celles d'une base sans les 4 séances de vacances", async () => {
    const text = await readFile(realPath!, "utf8");

    /* B : tous les seeds, puis les 4 séances retirées. */
    await restoreAndSeed(text);
    await db.workouts.bulkDelete([...OUTSIDE_IDS]);
    const withoutThem = await performanceReading();

    /* A : tous les seeds ; les 4 séances restent, hors Fitness Park. */
    await restoreAndSeed(text);
    const withThem = await performanceReading();

    expect(withThem).toEqual(withoutThem);
  });

  it("aucune donnée perdue : séries, notes, dates et liens au planning des 4 séances intacts ; le reste ne bouge pas", async () => {
    const text = await readFile(realPath!, "utf8");
    await restoreAndSeed(text);
    const markers = { ...((await db.settings.get("install"))!.value as InstallMarkers) };
    delete markers.horsFitnessPark20261229;
    await db.settings.put({ key: "install", value: markers });
    const before = await db.workouts.toArray();
    await seedHorsFitnessPark20261229(NOW);
    const after = await db.workouts.toArray();

    expect(after.length).toBe(before.length);
    expect(after.filter((item) => !OUTSIDE_IDS.has(item.id))).toEqual(before.filter((item) => !OUTSIDE_IDS.has(item.id)));
    for (const id of OUTSIDE_IDS) {
      const was = before.find((item) => item.id === id)!;
      const now = after.find((item) => item.id === id)!;
      expect(now.kind).toBe("outside_gym");
      const strip = (workout: WorkoutSession) => ({
        ...workout,
        kind: undefined,
        updatedAt: undefined,
        blocks: workout.blocks.map((block) => (block.kind === "exercise" ? { ...block, frameVersionId: undefined } : block)),
      });
      expect(strip(now)).toEqual(strip(was));
    }
  });

  it("export puis restauration : les 4 séances restent hors Fitness Park", async () => {
    await restoreAndSeed(await readFile(realPath!, "utf8"));
    const exported = serializeBackup(await readBackup(db, { now: new Date(NOW), buildTime: "b", userAgent: "t", standalone: true }));
    await restoreAndSeed(exported);
    const kinds = (await db.workouts.bulkGet([...OUTSIDE_IDS])).map((workout) => workout?.kind);
    expect(kinds).toEqual(["outside_gym", "outside_gym", "outside_gym", "outside_gym"]);
  });
});
