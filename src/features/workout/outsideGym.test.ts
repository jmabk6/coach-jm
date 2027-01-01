import "fake-indexeddb/auto";

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "../../db/database";
import type { PerformedExerciseBlock, WorkoutSession } from "../../domain";
import { countsForProgression, HORS_FITNESS_PARK_TEMPLATE_ID } from "../../domain/rules/workoutKindRules";
import { resumeSeedsForTests, runSeeds } from "../seed/runSeeds";
import { findLastPerformances } from "./lastPerformance";
import { buildExerciseHistory } from "./workoutBlockDetail";
import { fillOutsideGymFrom, outsideGymBases } from "./outsideGymStart";
import { startFreeWorkout } from "./startFreeWorkout";
import { startWorkout } from "./startWorkout";

describe("countsForProgression", () => {
  it("compte une séance normale, ancienne ou importée ; pas une séance hors Fitness Park, même au modèle de Muscu A", () => {
    expect(countsForProgression({})).toBe(true);
    expect(countsForProgression({ kind: "training" })).toBe(true);
    expect(countsForProgression({ kind: "outside_gym" })).toBe(false);
    expect(countsForProgression({ kind: "outside_gym", sessionTemplateId: "v2-muscu-a" } as WorkoutSession)).toBe(false);
  });

  it("« Dernière fois » ignore une séance hors Fitness Park plus récente", () => {
    const at = (id: string, startedAt: string, kg: number, kind?: WorkoutSession["kind"]) =>
      ({
        id,
        status: "completed",
        ...(kind ? { kind } : {}),
        date: startedAt.slice(0, 10),
        startedAt,
        blocks: [{ id: `${id}-b`, kind: "exercise", exerciseId: "chest-press", status: "completed", series: [{ id: `${id}-s`, status: "completed", reps: 8, load: { kind: "total", kg } }] }],
      }) as unknown as WorkoutSession;
    const last = findLastPerformances([at("fp", "2026-12-14T08:00:00.000Z", 50), at("ailleurs", "2026-12-28T08:00:00.000Z", 76.5, "outside_gym")]);
    expect(last.get("chest-press")?.workoutId).toBe("fp");
  });
});

describe("lancer une Muscu hors Fitness Park", () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
    resumeSeedsForTests();
    await runSeeds();
  });

  afterEach(async () => {
    db.close();
    await db.delete();
  });

  it("le modèle existe, actif, en Musculation ; on peut partir de Muscu A, B, C ou D", async () => {
    expect(await db.sessionTemplates.get(HORS_FITNESS_PARK_TEMPLATE_ID)).toMatchObject({ status: "active", category: "Musculation" });
    const bases = await outsideGymBases();
    expect(bases.length).toBeGreaterThan(0);
    expect(bases.every((template) => template.letter !== undefined && template.id !== HORS_FITNESS_PARK_TEMPLATE_ID)).toBe(true);
  });

  it("séance libre : vide et hors Fitness Park ; « Partir de » copie les exercices sans palier", async () => {
    const template = (await db.sessionTemplates.get(HORS_FITNESS_PARK_TEMPLATE_ID))!;
    const started = await startFreeWorkout("2026-12-30", "2026-12-30T09:00:00.000Z", template);
    expect(started.kind).toBe("outside_gym");
    expect(started.blocks).toEqual([]);

    const base = (await outsideGymBases())[0]!;
    await fillOutsideGymFrom(started.id, base.id, "2026-12-30T09:01:00.000Z");
    const filled = (await db.workouts.get(started.id))!;
    expect(filled.kind).toBe("outside_gym");
    expect(filled.blocks.length).toBeGreaterThan(0);
    expect(filled.blocks.filter((block): block is PerformedExerciseBlock => block.kind === "exercise").every((block) => block.frameVersionId === undefined)).toBe(true);

    /* Une seconde fois : déjà remplie, rien ne change. */
    await fillOutsideGymFrom(started.id, base.id);
    expect((await db.workouts.get(started.id))!.blocks).toEqual(filled.blocks);
  });

  it("séance planifiée avec un modèle de départ : copie sans palier ; un autre modèle reste une séance normale", async () => {
    const base = (await outsideGymBases())[0]!;
    await db.plannedSessions.put({ id: "p-hfp", sessionTemplateId: HORS_FITNESS_PARK_TEMPLATE_ID, date: "2026-12-30", status: "planned", createdAt: "x", updatedAt: "x" } as never);
    const outside = await startWorkout("p-hfp", "2026-12-30T09:00:00.000Z", { baseTemplateId: base.id });
    expect(outside.kind).toBe("outside_gym");
    expect(outside.blocks.length).toBeGreaterThan(0);
    expect(outside.blocks.some((block) => block.kind === "exercise" && block.frameVersionId !== undefined)).toBe(false);
    await db.workouts.clear();

    await db.plannedSessions.put({ id: "p-b", sessionTemplateId: base.id, date: "2026-12-31", status: "planned", createdAt: "x", updatedAt: "x" } as never);
    const normal = await startWorkout("p-b", "2026-12-31T09:00:00.000Z", { baseTemplateId: "v2-muscu-c" });
    expect(normal.kind).toBe("training");
  });
});

describe("historiques d'exercice", () => {
  const at = (id: string, startedAt: string, kg: number, kind?: WorkoutSession["kind"]) =>
    ({
      id,
      status: "completed",
      ...(kind ? { kind } : {}),
      date: startedAt.slice(0, 10),
      startedAt,
      blocks: [{ id: `${id}-b`, kind: "exercise", exerciseId: "chest-press", status: "completed", series: [{ id: `${id}-s`, status: "completed", reps: 8, load: { kind: "total", kg }, completedAt: startedAt }] }],
    }) as unknown as WorkoutSession;
  const workouts = [at("fp", "2026-12-14T08:00:00.000Z", 50), at("ailleurs", "2026-12-28T08:00:00.000Z", 76.5, "outside_gym")];

  it("détail d'une brique : seulement les séances Fitness Park", () => {
    expect(buildExerciseHistory("chest-press", workouts, undefined, undefined).map((entry) => entry.workoutId)).toEqual(["fp"]);
  });
});

describe("séance hors Fitness Park préparée du 29/12 (seed 67)", () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
    resumeSeedsForTests();
    await runSeeds();
  });

  afterEach(async () => {
    db.close();
    await db.delete();
  });

  it("démarre remplie de ses 11 exercices, hors Fitness Park, sans palier ; tous les exercices existent", async () => {
    const template = (await db.sessionTemplates.get("libre-hors-fitness-park-poussee"))!;
    expect(template).toMatchObject({ name: "Muscu hors Fitness Park — poussée", category: "Musculation", status: "active" });
    for (const item of template.blocks) {
      if (item.kind === "exercise") expect(await db.exercises.get(item.exerciseId), item.exerciseId).toBeDefined();
    }
    await db.plannedSessions.put({ id: "p-30", sessionTemplateId: template.id, date: "2026-12-30", status: "upcoming", createdAt: "x", updatedAt: "x" } as never);
    const started = await startWorkout("p-30", "2026-12-30T09:00:00.000Z");
    expect(started.kind).toBe("outside_gym");
    expect(started.blocks).toHaveLength(11);
    expect(started.blocks.some((item) => item.kind === "exercise" && item.frameVersionId !== undefined)).toBe(false);
    expect((await outsideGymBases()).some((item) => item.id === template.id)).toBe(false);
  });

  it("la séance tirage du 30/12 démarre remplie de ses 7 exercices, hors Fitness Park, sans palier", async () => {
    const template = (await db.sessionTemplates.get("libre-hors-fitness-park-tirage"))!;
    expect(template).toMatchObject({ name: "Muscu hors Fitness Park — tirage", category: "Musculation", status: "active" });
    for (const item of template.blocks) {
      if (item.kind === "exercise") expect(await db.exercises.get(item.exerciseId), item.exerciseId).toBeDefined();
    }
    await db.plannedSessions.put({ id: "p-30t", sessionTemplateId: template.id, date: "2026-12-30", status: "upcoming", createdAt: "x", updatedAt: "x" } as never);
    const started = await startWorkout("p-30t", "2026-12-30T09:00:00.000Z");
    expect(started.kind).toBe("outside_gym");
    expect(started.blocks.map((item) => (item.kind === "exercise" ? item.exerciseId : item.kind))).toEqual(["tapis", "traction-assistee", "tirage-vertical", "rowing-poulie-basse", "curl-marteau-halteres", "extension-triceps-poulie", "pallof-press"]);
    expect(started.blocks.some((item) => item.kind === "exercise" && item.frameVersionId !== undefined)).toBe(false);
  });

  it("la séance D du 01/01 est dans le planning du jour et démarre remplie de ses 9 exercices, hors Fitness Park", async () => {
    const template = (await db.sessionTemplates.get("libre-hors-fitness-park-seance-d"))!;
    expect(template).toMatchObject({ name: "Muscu hors Fitness Park — séance D", category: "Musculation", status: "active" });
    for (const item of template.blocks) {
      if (item.kind === "exercise") expect(await db.exercises.get(item.exerciseId), item.exerciseId).toBeDefined();
    }
    expect(await db.plannedSessions.get("manual-2027-01-01-hors-fp-seance-d")).toMatchObject({ date: "2027-01-01", status: "upcoming", source: "manual", sessionTemplateId: template.id });
    const started = await startWorkout("manual-2027-01-01-hors-fp-seance-d", "2027-01-01T10:00:00.000Z");
    expect(started.kind).toBe("outside_gym");
    expect(started.blocks.map((item) => (item.kind === "exercise" ? item.exerciseId : item.kind))).toEqual(["tapis", "pallof-press", "elevations-laterales-halteres", "pec-deck", "developpe-epaules-machine", "oiseau-pec-deck", "extension-triceps-dessus-tete", "developpe-incline-halteres", "crunch-machine"]);
    expect(started.blocks.some((item) => item.kind === "exercise" && item.frameVersionId !== undefined)).toBe(false);
  });
});

describe("crunch poulie debout (seed 68)", () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
    resumeSeedsForTests();
  });

  afterEach(async () => {
    db.close();
    await db.delete();
  });

  it("échange le crunch à genoux contre la version debout dans la séance poussée déjà installée, une seule fois", async () => {
    const { horsFpPousseeTemplate, seedCrunchDebout20261229 } = await import("../program/seedHorsFpPoussee20261229");
    await runSeeds();
    const fresh = (await db.sessionTemplates.get("libre-hors-fitness-park-poussee"))!;
    expect(fresh.blocks.find((item) => item.id.endsWith("-crunch"))).toMatchObject({ exerciseId: "crunch-poulie-debout" });

    /* L'iPhone a déjà l'ancienne version (crunch à genoux). */
    const old = horsFpPousseeTemplate("2026-12-29T08:00:00.000Z", fresh.position);
    old.blocks = old.blocks.map((item) => (item.id.endsWith("-crunch") && item.kind === "exercise" ? { ...item, exerciseId: "crunch-poulie" } : item));
    await db.sessionTemplates.put(old);
    const markers = { ...((await db.settings.get("install"))!.value as Record<string, string>) };
    delete markers.crunchDebout20261229;
    await db.settings.put({ key: "install", value: markers });

    await seedCrunchDebout20261229("2026-12-29T09:00:00.000Z");
    const after = (await db.sessionTemplates.get("libre-hors-fitness-park-poussee"))!;
    expect(after.blocks.find((item) => item.id.endsWith("-crunch"))).toMatchObject({ exerciseId: "crunch-poulie-debout" });
    expect(await db.exercises.get("crunch-poulie-debout")).toBeDefined();
  });
});
