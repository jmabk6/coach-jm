import { db } from "../../db/database";
import type { InstallMarkers } from "../../domain";
import { HORS_FITNESS_PARK_TEMPLATE_ID, isHorsFitnessParkTemplate, isOutsideGym } from "../../domain/rules/workoutKindRules";

/**
 * Seed 74 — dans le planning, une séance faite hors Fitness Park s'affiche
 * « Muscu hors Fitness Park » (30/12/2026 : les 23, 25, 26 et 28/12, faites
 * en vacances sur la base de Muscu C, D, A, B). Seule l'occurrence du planning
 * change ; la séance réalisée garde son modèle de départ et ses séries. Une fois.
 */
export async function seedPlanningHorsFp20261230(now: string = new Date().toISOString()): Promise<void> {
  await db.transaction("rw", db.plannedSessions, db.workouts, db.sessionTemplates, db.settings, async () => {
    const install = (await db.settings.get("install"))?.value as InstallMarkers | undefined;
    if (install?.planningHorsFp20261230 !== undefined) return;
    if (await db.sessionTemplates.get(HORS_FITNESS_PARK_TEMPLATE_ID)) {
      const done = (await db.plannedSessions.toArray()).filter((item) => item.status === "done" && item.workoutId !== undefined && !isHorsFitnessParkTemplate(item.sessionTemplateId));
      const changed = [];
      for (const planned of done) {
        const workout = await db.workouts.get(planned.workoutId!);
        if (workout && isOutsideGym(workout)) changed.push({ ...planned, sessionTemplateId: HORS_FITNESS_PARK_TEMPLATE_ID, updatedAt: now });
      }
      if (changed.length > 0) await db.plannedSessions.bulkPut(changed);
    }
    await db.settings.put({ key: "install", value: { ...install, planningHorsFp20261230: now } });
  });
}
