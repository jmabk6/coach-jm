import { db } from "../../db/database";
import type { ExerciseBlock, ExerciseInstructions, InstallMarkers, SessionTemplate } from "../../domain";
import { HORS_FITNESS_PARK_TEMPLATE_ID } from "../../domain/rules/workoutKindRules";

/**
 * Seed 75 — séance hors Fitness Park « D » préparée pour le 01/01/2027
 * (avec le copain, autre salle), et placée directement dans le planning du
 * jour : la Muscu D déplacée du 31/12 au 01/01 devient cette séance ; s'il
 * n'y avait aucune séance ce jour-là, elle est ajoutée. Même principe que les séances
 * « poussée » et « tirage » : lancée, elle démarre remplie, en `outside_gym`.
 * Une seule fois (marqueur `install.horsFpSeanceD20270101`).
 */

export const HORS_FP_SEANCE_D_ID = `${HORS_FITNESS_PARK_TEMPLATE_ID}-seance-d`;
export const PLANNED_20270101_ID = "manual-2027-01-01-hors-fp-seance-d";
export const MOVED_MUSCU_D_ID = "weekly-2026-12-31";

const reps = (sets: number, min: number, max: number, rest: number, rpe?: { min: number; max: number }): ExerciseInstructions => ({
  shape: "reps",
  sets,
  reps: { min, max },
  restBetweenSetsSec: rest,
  ...(rpe ? { targetRpe: rpe } : {}),
});

const block = (suffix: string, exerciseId: string, instructions: ExerciseInstructions, notes: string): Omit<ExerciseBlock, "position"> => ({
  id: `${HORS_FP_SEANCE_D_ID}-${suffix}`,
  kind: "exercise",
  exerciseId,
  instructions,
  notes,
});

const BLOCKS: Array<Omit<ExerciseBlock, "position">> = [
  {
    id: `${HORS_FP_SEANCE_D_ID}-echauffement`,
    kind: "exercise",
    exerciseId: "tapis",
    role: "warmup",
    instructions: { shape: "steps", steps: [{ id: `${HORS_FP_SEANCE_D_ID}-echauffement-p1`, position: 0, durationSec: 480, speedKmh: 5, inclinePercent: 0 }] },
    notes: "8 min, facile.",
  },
  block("pallof", "pallof-press", reps(2, 12, 12, 45, { min: 7, max: 7 }), "12 par côté, RPE 7."),
  block("elevations", "elevations-laterales-halteres", reps(3, 10, 12, 90), "6,8 kg."),
  block("pec-deck", "pec-deck", reps(3, 12, 15, 90), "41 kg."),
  block("developpe-epaules", "developpe-epaules-machine", reps(2, 10, 12, 120), "27 kg."),
  block("oiseau", "oiseau-pec-deck", reps(3, 15, 15, 90), "27 kg."),
  block("triceps", "extension-triceps-dessus-tete", reps(2, 12, 12, 90, { min: 7, max: 7 }), "Poulie, au-dessus de la tête. RPE 7."),
  block("incline", "developpe-incline-halteres", reps(3, 8, 12, 120), "Seul, pour finir. Pecs et épaules déjà fatigués : commence à 10 kg ; si tu dépasses 12 reps sur la 1re série, passe à 12 kg."),
  block("crunch", "crunch-machine", reps(3, 15, 15, 45), "59 kg."),
];

export function horsFpSeanceDTemplate(now: string, position: number): SessionTemplate {
  return {
    id: HORS_FP_SEANCE_D_ID,
    name: "Muscu hors Fitness Park — séance D",
    category: "Musculation",
    subtitle: "Préparée pour le 01/01 : ne compte pas pour tes charges",
    description: "Épaules, pecs, triceps, gainage, avec le copain puis seul. Elle compte dans tes séances et ton temps, jamais pour tes charges, ta progression ni tes records.",
    status: "active",
    position,
    blocks: BLOCKS.map((item, index) => ({ ...item, position: index }) as ExerciseBlock),
    estimatedMinutes: 70,
    createdAt: now,
    updatedAt: now,
  };
}

export async function seedHorsFpSeanceD20270101(now: string = new Date().toISOString()): Promise<void> {
  await db.transaction("rw", db.sessionTemplates, db.plannedSessions, db.settings, async () => {
    const install = (await db.settings.get("install"))?.value as InstallMarkers | undefined;
    if (install?.horsFpSeanceD20270101 !== undefined) return;
    if (!(await db.sessionTemplates.get(HORS_FP_SEANCE_D_ID))) {
      const position = (await db.sessionTemplates.toArray()).reduce((max, item) => Math.max(max, item.position), 0) + 1;
      await db.sessionTemplates.put(horsFpSeanceDTemplate(now, position));
    }
    const sameDay = (await db.plannedSessions.where("date").equals("2027-01-01").toArray()).filter((item) => item.removedAt === undefined);
    /* La Muscu D du 31/12, déplacée par JM au 01/01 : elle devient la séance D, comme un « Remplacer par ». */
    const muscuD = sameDay.find((item) => item.id === MOVED_MUSCU_D_ID && item.status === "upcoming" && item.sessionTemplateId === "v2-muscu-d" && item.workoutId === undefined);
    if (muscuD) {
      await db.plannedSessions.put({ ...muscuD, sessionTemplateId: HORS_FP_SEANCE_D_ID, updatedAt: now });
    } else if (sameDay.length === 0 && !(await db.plannedSessions.get(PLANNED_20270101_ID))) {
      await db.plannedSessions.put({
        id: PLANNED_20270101_ID,
        date: "2027-01-01",
        sessionTemplateId: HORS_FP_SEANCE_D_ID,
        status: "upcoming",
        source: "manual",
        createdAt: now,
        updatedAt: now,
      });
    }
    await db.settings.put({ key: "install", value: { ...install, horsFpSeanceD20270101: now } });
  });
}
