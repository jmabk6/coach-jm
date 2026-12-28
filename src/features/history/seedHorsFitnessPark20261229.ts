import { db } from "../../db/database";
import type { Id, InstallMarkers, PerformedBlock, ProgressionTrack, SessionTemplate, StrengthFrameVersion, WorkoutSession } from "../../domain";
import { seedDetailedReferences20261022 } from "../perspectives/seedPerspectives20261022";
import { frameVersionIdsOf } from "../../domain/rules/strengthRules";
import { HORS_FITNESS_PARK_TEMPLATE_ID } from "../../domain/rules/workoutKindRules";

/**
 * Seed 66 — Muscu hors Fitness Park (29/12/2026).
 *
 * 1. Installe le modèle « Muscu hors Fitness Park » (vide : on choisit au
 *    lancement de partir de Muscu A, B, C, D ou de rien).
 * 2. Reclasse les séances faites en vacances, hors Fitness Park, les 23,
 *    25, 26 et 28/12 : `kind: "outside_gym"`, plus de version de cadre sur
 *    leurs briques, jalons de ces séances retirés, version défigée si l'une
 *    d'elles était sa seule séance, perspective détaillée fondée sur l'une
 *    d'elles recalculée sans elle. Les séries, la date, le modèle et le
 *    lien au planning ne bougent pas.
 *
 * Tout dans une seule transaction ; une séance n'est reclassée que si elle
 * est terminée, au modèle et à la date constatés. Une seule fois
 * (marqueur `install.horsFitnessPark20261229`).
 */

export const HORS_FITNESS_PARK_TEMPLATE_NAME = "Muscu hors Fitness Park";

export function horsFitnessParkTemplate(now: string, position: number): SessionTemplate {
  return {
    id: HORS_FITNESS_PARK_TEMPLATE_ID,
    name: HORS_FITNESS_PARK_TEMPLATE_NAME,
    category: "Musculation",
    subtitle: "Vacances, autre salle : ne compte pas pour tes charges",
    description:
      "Pour une séance ailleurs qu'à Fitness Park, sur d'autres machines. Au lancement, pars de Muscu A, B, C ou D, ou d'une séance vide. Elle compte dans tes séances et ton temps, mais jamais pour tes charges, ta progression ni tes records.",
    status: "active",
    position,
    blocks: [],
    estimatedMinutes: 60,
    createdAt: now,
    updatedAt: now,
  };
}

/** Les séances faites hors Fitness Park avant la fonction (sauvegarde du 28/12/2026). */
export const OUTSIDE_GYM_20261229: ReadonlyArray<{ workoutId: Id; date: string; sessionTemplateId: Id }> = [
  { workoutId: "workout-weekly-2026-12-23", date: "2026-12-23", sessionTemplateId: "v2-muscu-c" },
  { workoutId: "workout-weekly-2026-12-24", date: "2026-12-25", sessionTemplateId: "v2-muscu-d" },
  { workoutId: "workout-weekly-2026-12-20", date: "2026-12-26", sessionTemplateId: "v2-muscu-a" },
  { workoutId: "workout-weekly-2026-12-28", date: "2026-12-28", sessionTemplateId: "v2-muscu-b" },
];

/** Les enfants de groupe ne portent pas de version de cadre : seules les briques d'exercice. */
function withoutFrame(block: PerformedBlock): PerformedBlock {
  if (block.kind !== "exercise" || block.frameVersionId === undefined) return block;
  const next = { ...block };
  delete next.frameVersionId;
  return next;
}

/** La séance reclassée hors Fitness Park, ou `undefined` si elle n'est pas dans l'état constaté. */
export function toOutsideGym(workout: WorkoutSession, now: string): WorkoutSession | undefined {
  const expected = OUTSIDE_GYM_20261229.find((item) => item.workoutId === workout.id);
  if (
    !expected ||
    workout.status !== "completed" ||
    workout.kind === "outside_gym" ||
    workout.date !== expected.date ||
    workout.sessionTemplateId !== expected.sessionTemplateId
  ) {
    return undefined;
  }
  return { ...workout, kind: "outside_gym", blocks: workout.blocks.map(withoutFrame), updatedAt: now };
}

export async function seedHorsFitnessPark20261229(now: string = new Date().toISOString()): Promise<void> {
  const ran = await db.transaction("rw", [db.sessionTemplates, db.workouts, db.strengthMilestones, db.strengthFrameVersions, db.settings], async () => {
    const install = (await db.settings.get("install"))?.value as InstallMarkers | undefined;
    if (install?.horsFitnessPark20261229 !== undefined) return false;

    /* 1. Le modèle. */
    if (!(await db.sessionTemplates.get(HORS_FITNESS_PARK_TEMPLATE_ID))) {
      const templates = await db.sessionTemplates.toArray();
      const position = templates.reduce((max, item) => Math.max(max, item.position), 0) + 1;
      await db.sessionTemplates.put(horsFitnessParkTemplate(now, position));
    }

    /* 2. Les séances des 23, 25, 26 et 28/12. */
    const reclassed: WorkoutSession[] = [];
    for (const { workoutId } of OUTSIDE_GYM_20261229) {
      const workout = await db.workouts.get(workoutId);
      const next = workout ? toOutsideGym(workout, now) : undefined;
      if (!workout || !next) continue;
      await db.workouts.put(next);
      reclassed.push(workout);
    }

    if (reclassed.length > 0) {
      const reclassedIds = new Set(reclassed.map((workout) => workout.id));
      const milestones = (await db.strengthMilestones.toArray()).filter((milestone) => reclassedIds.has(milestone.workoutId));
      const removedMilestoneIds = new Set(milestones.map((milestone) => milestone.id));
      await db.strengthMilestones.bulkDelete([...removedMilestoneIds]);

      const remaining = (await db.workouts.where("status").equals("completed").toArray())
        .filter((workout) => workout.kind !== "outside_gym")
        .sort((a, b) => a.startedAt.localeCompare(b.startedAt));
      const touched = new Set<Id>(reclassed.flatMap((workout) => [...frameVersionIdsOf(workout)]));

      for (const version of await db.strengthFrameVersions.toArray()) {
        const fromRemoved = version.currentTarget?.fromMilestoneId !== undefined && removedMilestoneIds.has(version.currentTarget.fromMilestoneId);
        if (!touched.has(version.id) && !fromRemoved) continue;

        const next: StrengthFrameVersion = { ...version };
        let changed = false;
        if (fromRemoved) {
          delete next.currentTarget;
          changed = true;
        }
        if (next.firstOfficialWorkoutId !== undefined && reclassedIds.has(next.firstOfficialWorkoutId)) {
          const first = remaining.find((workout) => frameVersionIdsOf(workout).has(version.id));
          if (first) {
            next.firstOfficialWorkoutId = first.id;
          } else {
            delete next.firstOfficialWorkoutId;
            delete next.frozenAt;
          }
          changed = true;
        }
        if (changed) await db.strengthFrameVersions.put({ ...next, updatedAt: now });
      }

      /* Les perspectives détaillées se calculent au lancement, avant ce seed :
         celle fondée sur une séance reclassée est effacée, puis recalculée ci-dessous. */
      const tracks = (await db.settings.get("progressionTracks"))?.value as ProgressionTrack[] | undefined;
      if (tracks?.some((track) => track.detailed && reclassedIds.has(track.detailed.basis?.workoutId ?? ""))) {
        const next = tracks.map((track) => {
          if (!track.detailed || !reclassedIds.has(track.detailed.basis?.workoutId ?? "")) return track;
          const copy = { ...track };
          delete copy.detailed;
          return copy;
        });
        await db.settings.put({ key: "progressionTracks", value: next });
      }
    }

    await db.settings.put({ key: "install", value: { ...install, horsFitnessPark20261229: now } });
    return true;
  });

  if (ran) await seedDetailedReferences20261022(now);
}
