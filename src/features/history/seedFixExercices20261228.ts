import { db } from "../../db/database";
import type { Id, InstallMarkers, PerformedExerciseBlock, WorkoutSession } from "../../domain";

/**
 * Seed 64 — exercices faits en salle mais saisis sous un autre nom (relevé
 * du 28/12/2026 sur la sauvegarde du 28/12 à 12:16, validé par
 * l'utilisateur). Six briques passent sur l'exercice réellement fait, comme
 * le ferait un remplacement en séance (`substituteExercise`) : l'exercice
 * prévu reste connu (`originalExerciseId`) et la brique perd la version de
 * cadre de l'exercice noté par erreur. Séries, charges, répétitions, RPE,
 * heures et notes des séries sont inchangés.
 *
 * - 08/11 Muscu A : curl haltères → curl incliné haltères (banc à 45°) ;
 * - 19/11 Muscu D : abdos machine → crunch poulie ; rotary → Pallof press poulie ;
 * - 26/12 Muscu A : écarté à la poulie (ajouté en séance) → écarté au pec
 *   deck ; le jalon « validé » de l'écarté à la poulie à 50 kg créé à la
 *   clôture est retiré (la version de cadre, figée depuis le 19/11, ne
 *   bouge pas) ;
 * - 28/12 Muscu B : extension triceps poulie haute → oiseau au pec deck ;
 *   curl haltères (déjà à la place de l'abdos machine) → curl incliné haltères.
 *
 * Une seule fois (marqueur `install.fixExercices20261228`). Chaque brique
 * n'est corrigée que si elle est **exactement** dans l'état constaté
 * (exercice, heure de la 1re série) ; sinon elle n'est pas touchée.
 */

interface BlockFix {
  workoutId: Id;
  blockId: Id;
  /** Exercice noté par erreur. */
  from: Id;
  /** Exercice réellement fait. */
  to: Id;
  /** Heure de validation de la 1re série, telle que constatée. */
  firstSetCompletedAt: string;
  /** L'exercice prévu par la séance (absent pour une brique ajoutée en séance). */
  planned?: Id;
  /** Date affichée dans la note de correction. */
  label: string;
}

export const FIX_EXERCICES_20261228: readonly BlockFix[] = [
  {
    workoutId: "workout-weekly-2026-11-08", blockId: "workout-block-v2-muscu-a-curl",
    from: "curl-halteres", to: "curl-incline-halteres", planned: "curl-halteres",
    firstSetCompletedAt: "2026-11-08T18:24:20.603Z", label: "curl haltères",
  },
  {
    workoutId: "workout-weekly-2026-11-19", blockId: "workout-block-v2-muscu-d-crunch",
    from: "crunch-machine", to: "crunch-poulie", planned: "crunch-machine",
    firstSetCompletedAt: "2026-11-19T15:40:40.111Z", label: "abdos machine",
  },
  {
    workoutId: "workout-weekly-2026-11-19", blockId: "workout-block-v2-muscu-d-rotary",
    from: "rotary", to: "pallof-press", planned: "rotary",
    firstSetCompletedAt: "2026-11-19T15:47:49.835Z", label: "rotary",
  },
  {
    workoutId: "workout-weekly-2026-12-20", blockId: "added-97554ee7-9627-4642-b009-dc372a43bf24",
    from: "ecarte-poulie", to: "pec-deck",
    firstSetCompletedAt: "2026-12-26T21:38:39.075Z", label: "écarté à la poulie",
  },
  {
    workoutId: "workout-weekly-2026-12-28", blockId: "workout-block-v2-muscu-b-extension-triceps",
    from: "extension-triceps-poulie", to: "oiseau-pec-deck", planned: "extension-triceps-poulie",
    firstSetCompletedAt: "2026-12-28T07:47:49.414Z", label: "extension triceps poulie haute",
  },
  {
    workoutId: "workout-weekly-2026-12-28", blockId: "workout-block-v2-muscu-b-crunch",
    from: "curl-halteres", to: "curl-incline-halteres", planned: "crunch-machine",
    firstSetCompletedAt: "2026-12-28T08:10:10.429Z", label: "curl haltères",
  },
];

export const FIX_EXERCICES_20261228_WORKOUT_IDS: readonly Id[] = [...new Set(FIX_EXERCICES_20261228.map((fix) => fix.workoutId))];

/** Le jalon de l'écarté à la poulie du 26/12, à retirer si sa brique est corrigée. */
export const ECARTE_20261226_MILESTONE_ID = "milestone-workout-weekly-2026-12-20-frame-v2-ecarte-poulie-v3";
const ECARTE_BLOCK_ID = "added-97554ee7-9627-4642-b009-dc372a43bf24";

function matches(block: PerformedExerciseBlock, fix: BlockFix): boolean {
  return (
    block.exerciseId === fix.from &&
    block.originalExerciseId === (fix.planned === fix.from ? undefined : fix.planned) &&
    block.series?.[0]?.completedAt === fix.firstSetCompletedAt
  );
}

function fixedBlock(block: PerformedExerciseBlock, fix: BlockFix): PerformedExerciseBlock {
  const updated: PerformedExerciseBlock = {
    ...block,
    exerciseId: fix.to,
    note: `Corrigé le 28/12 : noté par erreur en ${fix.label}.`,
  };
  if (fix.planned !== undefined && fix.planned !== fix.to) updated.originalExerciseId = fix.planned;
  else delete updated.originalExerciseId;
  /* Le nouvel exercice n'a pas de cadre : la brique perd celui de l'exercice noté par erreur. */
  delete updated.frameVersionId;
  return updated;
}

/** La séance corrigée, ou `undefined` si aucune de ses briques n'est dans l'état constaté. */
export function fixExercices20261228(workout: WorkoutSession, now: string): WorkoutSession | undefined {
  if (workout.status !== "completed") return undefined;
  const fixes = FIX_EXERCICES_20261228.filter((fix) => fix.workoutId === workout.id);
  let changed = false;
  const blocks = workout.blocks.map((block) => {
    if (block.kind !== "exercise") return block;
    const fix = fixes.find((item) => item.blockId === block.id);
    if (!fix || !matches(block, fix)) return block;
    changed = true;
    return fixedBlock(block, fix);
  });
  return changed ? { ...workout, blocks, updatedAt: now } : undefined;
}

/** Vrai si la séance corrigée a changé l'exercice de la brique d'écarté du 26/12. */
export function ecarteBlockFixed(before: WorkoutSession, after: WorkoutSession | undefined): boolean {
  const was = before.blocks.find((block) => block.id === ECARTE_BLOCK_ID);
  const now = after?.blocks.find((block) => block.id === ECARTE_BLOCK_ID);
  return was?.kind === "exercise" && now?.kind === "exercise" && was.exerciseId === "ecarte-poulie" && now.exerciseId === "pec-deck";
}

export async function seedFixExercices20261228(now: string = new Date().toISOString()): Promise<void> {
  await db.transaction("rw", [db.workouts, db.strengthMilestones, db.settings], async () => {
    const install = (await db.settings.get("install"))?.value as InstallMarkers | undefined;
    if (install?.fixExercices20261228 !== undefined) return;

    for (const id of FIX_EXERCICES_20261228_WORKOUT_IDS) {
      const workout = await db.workouts.get(id);
      const fixed = workout ? fixExercices20261228(workout, now) : undefined;
      if (!workout || !fixed) continue;
      await db.workouts.put(fixed);
      if (ecarteBlockFixed(workout, fixed)) {
        const milestone = await db.strengthMilestones.get(ECARTE_20261226_MILESTONE_ID);
        if (milestone?.workoutId === workout.id) await db.strengthMilestones.delete(ECARTE_20261226_MILESTONE_ID);
      }
    }

    await db.settings.put({ key: "install", value: { ...install, fixExercices20261228: now } });
  });
}
