import { db } from "../../db/database";
import type { ExerciseBlock, ExerciseInstructions, InstallMarkers, SessionTemplate } from "../../domain";
import { HORS_FITNESS_PARK_TEMPLATE_ID } from "../../domain/rules/workoutKindRules";

/**
 * Seed 67 — séance hors Fitness Park « poussée » préparée pour le 29/12/2026
 * (autre salle, autres machines). Un modèle dont l'id commence par celui de
 * « Muscu hors Fitness Park » : lancé, il démarre déjà rempli, en
 * `outside_gym` (jamais compté pour les charges). Ajouté s'il manque, une
 * seule fois (marqueur `install.horsFpPoussee20261229`).
 */

export const HORS_FP_POUSSEE_ID = `${HORS_FITNESS_PARK_TEMPLATE_ID}-poussee`;

const reps = (sets: number, min: number, max: number, rest: number, rpe?: { min: number; max: number }): ExerciseInstructions => ({
  shape: "reps",
  sets,
  reps: { min, max },
  restBetweenSetsSec: rest,
  ...(rpe ? { targetRpe: rpe } : {}),
});

const block = (suffix: string, exerciseId: string, instructions: ExerciseInstructions, notes: string): Omit<ExerciseBlock, "position"> => ({
  id: `${HORS_FP_POUSSEE_ID}-${suffix}`,
  kind: "exercise",
  exerciseId,
  instructions,
  notes,
});

const BLOCKS: Array<Omit<ExerciseBlock, "position">> = [
  {
    id: `${HORS_FP_POUSSEE_ID}-echauffement`,
    kind: "exercise",
    exerciseId: "tapis",
    role: "warmup",
    instructions: { shape: "steps", steps: [{ id: `${HORS_FP_POUSSEE_ID}-echauffement-p1`, position: 0, durationSec: 480, speedKmh: 5, inclinePercent: 0 }] },
    notes: "8 min, facile.",
  },
  block("developpe-epaules", "developpe-epaules-machine", reps(4, 6, 10, 150, { min: 8, max: 9 }), "Exercice prioritaire : à faire à frais. RPE 8-9."),
  block("chest-press", "chest-press", reps(3, 6, 10, 150, { min: 8, max: 9 }), "RPE 8-9. Prends plus lourd que tes 50 kg × 15 de samedi."),
  block("developpe-incline", "developpe-incline-halteres", reps(3, 8, 12, 120), "12 kg. Cible le haut des pecs. Le 25/12 : 12 kg × 9 ; vise 10 partout."),
  block("elevations", "elevations-laterales-halteres", reps(4, 12, 15, 90), "6 kg."),
  block("pec-deck", "pec-deck", reps(2, 12, 15, 90), "En finition. Repère : 50 kg × 15, mais sur une autre machine."),
  block("oiseau", "oiseau-pec-deck", reps(2, 15, 15, 60), "Ou face pull (remplacer l'exercice). Équilibre les épaules après autant de poussée."),
  block("crunch", "crunch-poulie-debout", reps(3, 12, 15, 45), "Debout, dos à la poulie haute."),
  block("pallof", "pallof-press", reps(2, 12, 12, 45), "12 par côté."),
  block("triceps-tete", "extension-triceps-dessus-tete", reps(3, 10, 15, 90), "Au-dessus de la tête, à la poulie."),
  block("triceps-corde", "extension-triceps-poulie", reps(2, 12, 15, 60), "Poulie haute, à la corde."),
];

export function horsFpPousseeTemplate(now: string, position: number): SessionTemplate {
  return {
    id: HORS_FP_POUSSEE_ID,
    name: "Muscu hors Fitness Park — poussée",
    category: "Musculation",
    subtitle: "Préparée pour le 29/12 : ne compte pas pour tes charges",
    description: "Épaules, pecs, triceps, abdos, sur d'autres machines. Elle compte dans tes séances et ton temps, jamais pour tes charges, ta progression ni tes records.",
    status: "active",
    position,
    blocks: BLOCKS.map((item, index) => ({ ...item, position: index }) as ExerciseBlock),
    estimatedMinutes: 75,
    createdAt: now,
    updatedAt: now,
  };
}

export async function seedHorsFpPoussee20261229(now: string = new Date().toISOString()): Promise<void> {
  await db.transaction("rw", db.sessionTemplates, db.settings, async () => {
    const install = (await db.settings.get("install"))?.value as InstallMarkers | undefined;
    if (install?.horsFpPoussee20261229 !== undefined) return;
    if (!(await db.sessionTemplates.get(HORS_FP_POUSSEE_ID))) {
      const position = (await db.sessionTemplates.toArray()).reduce((max, item) => Math.max(max, item.position), 0) + 1;
      await db.sessionTemplates.put(horsFpPousseeTemplate(now, position));
    }
    await db.settings.put({ key: "install", value: { ...install, horsFpPoussee20261229: now } });
  });
}

/**
 * Seed 68 — dans la séance « poussée » déjà installée, le crunch poulie (à
 * genoux) devient le crunch poulie debout (29/12/2026). Seulement si la brique
 * porte encore le crunch poulie ; une seule fois.
 */
export async function seedCrunchDebout20261229(now: string = new Date().toISOString()): Promise<void> {
  await db.transaction("rw", db.sessionTemplates, db.settings, async () => {
    const install = (await db.settings.get("install"))?.value as InstallMarkers | undefined;
    if (install?.crunchDebout20261229 !== undefined) return;
    const template = await db.sessionTemplates.get(HORS_FP_POUSSEE_ID);
    const crunchId = `${HORS_FP_POUSSEE_ID}-crunch`;
    const crunch = template?.blocks.find((item) => item.id === crunchId);
    if (template && crunch?.kind === "exercise" && crunch.exerciseId === "crunch-poulie") {
      await db.sessionTemplates.put({
        ...template,
        blocks: template.blocks.map((item) =>
          item.id === crunchId && item.kind === "exercise" ? { ...item, exerciseId: "crunch-poulie-debout", notes: "Debout, dos à la poulie haute." } : item,
        ),
        updatedAt: now,
      });
    }
    await db.settings.put({ key: "install", value: { ...install, crunchDebout20261229: now } });
  });
}
