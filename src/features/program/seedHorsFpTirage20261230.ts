import { db } from "../../db/database";
import type { ExerciseBlock, ExerciseInstructions, InstallMarkers, SessionTemplate } from "../../domain";
import { HORS_FITNESS_PARK_TEMPLATE_ID } from "../../domain/rules/workoutKindRules";

/**
 * Seed 72 — séance hors Fitness Park « tirage » préparée pour le 30/12/2026
 * (Séance C, autre salle). Même principe que la séance « poussée » (seed 67) :
 * lancée, elle démarre remplie, en `outside_gym`. Ajoutée si elle manque, une
 * seule fois (marqueur `install.horsFpTirage20261230`).
 */

export const HORS_FP_TIRAGE_ID = `${HORS_FITNESS_PARK_TEMPLATE_ID}-tirage`;

const reps = (sets: number, min: number, max: number, rest: number, rpe?: { min: number; max: number }): ExerciseInstructions => ({
  shape: "reps",
  sets,
  reps: { min, max },
  restBetweenSetsSec: rest,
  ...(rpe ? { targetRpe: rpe } : {}),
});

const block = (suffix: string, exerciseId: string, instructions: ExerciseInstructions, notes: string): Omit<ExerciseBlock, "position"> => ({
  id: `${HORS_FP_TIRAGE_ID}-${suffix}`,
  kind: "exercise",
  exerciseId,
  instructions,
  notes,
});

const BLOCKS: Array<Omit<ExerciseBlock, "position">> = [
  {
    id: `${HORS_FP_TIRAGE_ID}-echauffement`,
    kind: "exercise",
    exerciseId: "tapis",
    role: "warmup",
    instructions: { shape: "steps", steps: [{ id: `${HORS_FP_TIRAGE_ID}-echauffement-p1`, position: 0, durationSec: 480, speedKmh: 5, inclinePercent: 0 }] },
    notes: "8 min à 5 km/h.",
  },
  block("traction", "traction-assistee", reps(3, 6, 8, 150, { min: 8, max: 8 }), "D'abord 1 série d'échauffement de 6 reps avec plus d'aide : marque-la « Échauffement », l'appli rajoute une série. Puis 3 × 6-8, RPE 8."),
  block("tirage-vertical", "tirage-vertical", reps(3, 10, 12, 120, { min: 8, max: 8 }), "RPE 8."),
  block("rowing", "rowing-poulie-basse", reps(3, 10, 12, 120, { min: 8, max: 8 }), "Charge à trouver sur la 1re série, buste immobile. RPE 8."),
  block("curl-marteau", "curl-marteau-halteres", reps(3, 10, 12, 120), "8 kg. Vise 10 sur chaque série."),
  block("triceps", "extension-triceps-poulie", reps(3, 12, 15, 90, { min: 7, max: 8 }), "Poulie haute, RPE 7-8, sans aller à l'échec. Dernière référence 15 kg × 12, mais sur la machine de Paris."),
  block("pallof", "pallof-press", reps(2, 12, 12, 60), "12 par côté."),
];

export function horsFpTirageTemplate(now: string, position: number): SessionTemplate {
  return {
    id: HORS_FP_TIRAGE_ID,
    name: "Muscu hors Fitness Park — tirage",
    category: "Musculation",
    subtitle: "Préparée pour le 30/12 : ne compte pas pour tes charges",
    description: "Dos, biceps, triceps, gainage, sur d'autres machines. Elle compte dans tes séances et ton temps, jamais pour tes charges, ta progression ni tes records.",
    status: "active",
    position,
    blocks: BLOCKS.map((item, index) => ({ ...item, position: index }) as ExerciseBlock),
    estimatedMinutes: 60,
    createdAt: now,
    updatedAt: now,
  };
}

export async function seedHorsFpTirage20261230(now: string = new Date().toISOString()): Promise<void> {
  await db.transaction("rw", db.sessionTemplates, db.settings, async () => {
    const install = (await db.settings.get("install"))?.value as InstallMarkers | undefined;
    if (install?.horsFpTirage20261230 !== undefined) return;
    if (!(await db.sessionTemplates.get(HORS_FP_TIRAGE_ID))) {
      const position = (await db.sessionTemplates.toArray()).reduce((max, item) => Math.max(max, item.position), 0) + 1;
      await db.sessionTemplates.put(horsFpTirageTemplate(now, position));
    }
    await db.settings.put({ key: "install", value: { ...install, horsFpTirage20261230: now } });
  });
}

/**
 * Seed 73 — la séance du 30/12 dans le planning (Muscu C) devient la séance
 * hors Fitness Park « tirage », comme un « Remplacer par » fait à la main.
 * Seulement si elle est encore à venir, sur Muscu C, jamais commencée. Une fois.
 */
export const PLANNED_20261230_ID = "weekly-2026-12-30";

export async function seedPlanningTirage20261230(now: string = new Date().toISOString()): Promise<void> {
  await db.transaction("rw", db.plannedSessions, db.sessionTemplates, db.settings, async () => {
    const install = (await db.settings.get("install"))?.value as InstallMarkers | undefined;
    if (install?.planningTirage20261230 !== undefined) return;
    const planned = await db.plannedSessions.get(PLANNED_20261230_ID);
    if (
      planned &&
      planned.status === "upcoming" &&
      planned.sessionTemplateId === "v2-muscu-c" &&
      planned.workoutId === undefined &&
      planned.removedAt === undefined &&
      (await db.sessionTemplates.get(HORS_FP_TIRAGE_ID))
    ) {
      await db.plannedSessions.put({ ...planned, sessionTemplateId: HORS_FP_TIRAGE_ID, updatedAt: now });
    }
    await db.settings.put({ key: "install", value: { ...install, planningTirage20261230: now } });
  });
}
