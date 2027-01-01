import { db } from "../../db/database";
import { seedExerciseCatalog } from "../exercises/seedExerciseCatalog";
import { seedProgramV1, seedRoutines, seedRoutinesContent } from "../program/seedProgramV1";
import { seedCardioASingleBlock } from "../program/seedCardioASingleBlock";
import { seedFixWorkout20260924, seedRemoveSkipped20260924 } from "../workout/seedFixWorkout20260924";
import { seedWorkout20260925 } from "../history/seedWorkout20260925";
import { seedLegCurlCouche20260927 } from "../history/seedLegCurlCouche20260927";
import { seedProgramFrames } from "../strength/seedProgramFrames";
import { seedRpeScale } from "../strength/seedRpeScale";
import { seedFrameTargets20260925, seedTractionIncrement20261003, seedTractionTarget20261003 } from "../strength/seedFrameTargets20260925";
import { seedChair90 } from "../exercises/seedChair90";
import { seedTestsWeek20260927 } from "../program/seedTestsWeek20260927";
import { seedRemoveOldMuscuA } from "../sessions/seedRemoveOldMuscuA";
import { seedArchiveProgramV1, seedProgramV2 } from "../program/seedProgramV2";
import { seedTractionPriority20261003 } from "../program/seedTractionPriority";
import { seedTractionV620261004 } from "../program/seedTractionV6";
import { seedNegativesMuscuC20261005 } from "../program/seedNegativesMuscuC";
import { seedLegPressMuscuA20261005 } from "../program/seedLegPressMuscuA";
import { seedCurlHalteresMuscuA20261004 } from "../program/seedCurlHalteresMuscuA";
import { seedTractionLightNote20261005 } from "../program/seedTractionLightNote";
import { seedLegacyComposition20261005 } from "../body/seedLegacyComposition";
import { seedBodyTargets20261005 } from "../body/seedBodyTargets";
import { seedWeightGoal8020261005 } from "../goals/seedWeightGoal80";
import { seedProgramMuscu20261005 } from "../program/seedProgramMuscu20261005";
import { seedProgramMuscuC20261009 } from "../program/seedProgramMuscuC20261009";
import { seedWeightGoalStart20261015 } from "../goals/seedWeightGoalStart";
import { seedFixTractionRpe20261004, seedFixWorkout20261004 } from "../history/seedFixWorkout20261004";
import { seedFixTractionRpe20261019 } from "../history/seedFixTractionRpe20261019";
import { seedFixElevations20261023 } from "../history/seedFixElevations20261023";
import { seedFixDeveloppeEpaules20261110 } from "../history/seedFixDeveloppeEpaules20261110";
import { seedCalendrier20261115, seedCardiosLibres20261115, seedProgramMuscu20261115 } from "../program/seedProgram20261115";
import { seedNow20261115 } from "../program/program20261115";
import { seedTestJambesV2 } from "../tests/seedTestJambesV2";
import { seedFixExercices20261228 } from "../history/seedFixExercices20261228";
import { seedFixSaisies20261228 } from "../history/seedFixSaisies20261228";
import { seedHorsFitnessPark20261229 } from "../history/seedHorsFitnessPark20261229";
import { seedCrunchMachine20261229, seedFixSaisies20261229, seedRetraitChestPress20261229 } from "../history/seedFixSaisies20261229";
import { seedPlanningHorsFp20261230 } from "../history/seedPlanningHorsFp20261230";
import { seedHorsFpTirage20261230, seedPlanningTirage20261230 } from "../program/seedHorsFpTirage20261230";
import { seedHorsFpSeanceD20270101 } from "../program/seedHorsFpSeanceD20270101";
import { seedCrunchDebout20261229, seedHorsFpPoussee20261229 } from "../program/seedHorsFpPoussee20261229";
import { seedTractionTestV420261025 } from "../tests/seedTractionTestV4";
import { seedAddNegatives20261029 } from "../history/seedAddNegatives20261029";
import { seedWorkout20261101 } from "../history/seedWorkout20261101";
import { seedProgramMuscuV4 } from "../program/seedProgramMuscuV4";
import { seedCalendrierV4, seedSansPadel20261102 } from "../program/seedCalendrierV4";
import { seedRoutineBEpaule20261102, seedRoutinesV4 } from "../program/seedRoutinesV4";
import { v4SeedNow } from "../program/programV4";
import { seedDetailedReferences20261022, seedLoadSteps20261022, seedPerspectiveTracks20261022, seedShoulderRpe20261022 } from "../perspectives/seedPerspectives20261022";
import { seedJambesSuspended20261005 } from "../tests/seedJambesSuspended";
import { seedTractionTest7kg20261003 } from "../tests/seedTractionTest7kg";
import { seedTractionTestV320261005 } from "../tests/seedTractionTestV3";
import { seedGoals } from "../goals/seedGoals";
import { seedTestProtocols } from "../tests/seedTestProtocols";
import { seedSettingsDefaults, seedThemeLight } from "./seedSettingsDefaults";
import { v5SeedNow } from "../program/programV5";
import { seedCalendrierV5, seedProgramMuscuV5, seedRoutineDosComplete20261122, seedRoutinesV5 } from "../program/seedProgramV5";

/**
 * Seeds du lancement (SCHEMA_DEXIE_V3_MIGRATION.md § 5) : exécutés après
 * une ouverture réussie, séquentiellement, dans l'ordre du § 5.2 —
 * `settingsDefaults` avant tout, pour que les suivants trouvent
 * l'enregistrement `install` où poser leur marqueur. Chaque seed est une
 * transaction : ses données et son marqueur sont écrits ensemble ou pas
 * du tout. Un seed qui lève est journalisé, ceux qui en dépendent ne
 * s'exécutent pas, et l'application démarre quand même ; il sera retenté
 * au lancement suivant.
 *
 * Le seed 8 (objectifs, lot H) vient en dernier : il lit exercices et protocoles.
 */

export interface SeedStep {
  name: string;
  dependsOn?: string[];
  run: () => Promise<void>;
}

export const SEEDS: SeedStep[] = [
  { name: "settingsDefaults", run: () => seedSettingsDefaults() },
  { name: "exerciseCatalog", run: () => db.transaction("rw", db.exercises, () => seedExerciseCatalog()) },
  { name: "rpeScale", run: () => db.transaction("rw", db.rpeScaleVersions, () => seedRpeScale()) },
  { name: "testProtocols", dependsOn: ["exerciseCatalog"], run: () => seedTestProtocols() },
  { name: "programV1", dependsOn: ["exerciseCatalog"], run: () => seedProgramV1() },
  { name: "routines", run: () => seedRoutines() },
  { name: "frames", dependsOn: ["exerciseCatalog", "programV1"], run: () => seedProgramFrames() },
  { name: "goals", dependsOn: ["exerciseCatalog", "testProtocols"], run: () => seedGoals() },
  /* Seed 13 (lot K.1) : le contenu des routines du soir, les exercices liés de Tronc et Souplesse. */
  { name: "routinesContent", dependsOn: ["exerciseCatalog", "routines", "goals"], run: () => seedRoutinesContent() },
  /* Seed 9 (24/09/2026) : Cardio A en un seul bloc, le test sur le palier principal. */
  { name: "cardioASingleBlock", dependsOn: ["programV1", "testProtocols"], run: () => seedCardioASingleBlock() },
  /* Seed 10 : la Cardio A du 24/09, enregistrée avec deux blocs validés à vide. */
  { name: "fixWorkout20260924", run: () => seedFixWorkout20260924() },
  /* Seed 11 : « Retirer ce bloc » supprime ; les blocs sautés de cette séance aussi. */
  { name: "removeSkipped20260924", run: () => seedRemoveSkipped20260924() },
  /* Seed 12 : la séance du 25/09, que l'utilisateur n'a pas pu saisir. */
  { name: "addWorkout20260925", dependsOn: ["exerciseCatalog"], run: () => seedWorkout20260925() },
  /* Seed 14 : thème Clair par défaut. */
  { name: "themeLight", dependsOn: ["settingsDefaults"], run: () => seedThemeLight() },
  /* Seed 15 : premières cibles de trois cadres de Muscu B, d'après la séance du 25/09. */
  { name: "frameTargets20260925", dependsOn: ["frames"], run: () => seedFrameTargets20260925() },
  /* Seed 16 : la chaise contre le mur à 90° (nom, technique, test Jambes, Muscu C). */
  { name: "chair90", dependsOn: ["exerciseCatalog", "testProtocols", "programV1"], run: () => seedChair90() },
  /* Seed 17 : les tests de la semaine du 27/09 sur les séances de journée générées avant le lot G. */
  { name: "testsWeek20260927", dependsOn: ["testProtocols", "programV1"], run: () => seedTestsWeek20260927() },
  /* Seed 18 : l'ancien modèle « Muscu A » du 17/09, jamais utilisé, supprimé. */
  { name: "removeOldMuscuA", run: () => seedRemoveOldMuscuA() },
  /* Seed 21 (27/09/2026) : le leg curl couché et la durée de la Muscu A du 27/09. */
  { name: "legCurlCouche20260927", dependsOn: ["exerciseCatalog"], run: () => seedLegCurlCouche20260927() },
  /* Seed 19 : le programme V2, à partir du 04/10/2026 (la semaine de tests reste en V1). */
  { name: "programV2", dependsOn: ["exerciseCatalog", "programV1", "frames", "goals", "testProtocols"], run: () => seedProgramV2() },
  /* Seed 20 : les modèles V1 archivés, pas avant le 04/10. */
  { name: "archiveProgramV1", dependsOn: ["programV2"], run: () => seedArchiveProgramV1() },
  /* Seed 22 (03/10/2026) : la traction assistée recalée à 42 kg d'aide. */
  { name: "tractionTarget20261003", dependsOn: ["frames"], run: () => seedTractionTarget20261003() },
  /* Seed 23 (03/10/2026) : le cran de 7 kg de la machine de traction. */
  { name: "tractionIncrement20261003", dependsOn: ["frames"], run: () => seedTractionIncrement20261003() },
  /* Seed 24 (03/10/2026) : traction légère en premier en Muscu B, suspension en Muscu C. */
  { name: "tractionPriority20261003", dependsOn: ["programV2"], run: () => seedTractionPriority20261003() },
  /* Seed 25 (03/10/2026) : le test traction par paliers de 7 kg (version 2). */
  { name: "tractionTest7kg20261003", dependsOn: ["testProtocols"], run: () => seedTractionTest7kg20261003() },
  /* Seed 26 (04/10/2026) : pari traction V6 — Muscu A, Muscu B et le cadre de la traction. */
  { name: "tractionV620261004", dependsOn: ["programV2", "tractionIncrement20261003"], run: () => seedTractionV620261004() },
  /* Seed 27 (05/10/2026) : test traction V3 — départ au palier A réel, remplace la traction de Muscu A. */
  { name: "tractionTestV320261005", dependsOn: ["testProtocols", "programV2", "tractionTest7kg20261003"], run: () => seedTractionTestV320261005() },
  /* Seed 28 (05/10/2026) : tractions négatives en Muscu C, après la suspension. */
  { name: "negativesMuscuC20261005", dependsOn: ["programV2", "tractionPriority20261003"], run: () => seedNegativesMuscuC20261005() },
  /* Seed 29 (05/10/2026) : le test jambes non planifié pendant le pari V6. */
  { name: "jambesSuspended20261005", dependsOn: ["testProtocols", "programV2"], run: () => seedJambesSuspended20261005() },
  /* Seed 30 (05/10/2026) : la leg press en Muscu A, entre le curl EZ et le leg curl. */
  { name: "legPressMuscuA20261005", dependsOn: ["programV2", "legCurlCouche20260927"], run: () => seedLegPressMuscuA20261005() },
  /* Seed 31 (04/10/2026) : la Muscu A du 04/10 corrigée (traction 28 kg × 3, curl haltères). */
  { name: "fixWorkout20261004", dependsOn: ["exerciseCatalog"], run: () => seedFixWorkout20261004() },
  /* Seed 32 (04/10/2026) : curl haltères à la place du curl barre EZ dans Muscu A. */
  { name: "curlHalteresMuscuA20261004", dependsOn: ["programV2", "exerciseCatalog"], run: () => seedCurlHalteresMuscuA20261004() },
  /* Seed 33 (04/10/2026) : RPE 8 sur la 3e série de traction de la Muscu A du 04/10. */
  { name: "fixTractionRpe20261004", dependsOn: ["fixWorkout20261004"], run: () => seedFixTractionRpe20261004() },
  /* Seed 34 (05/10/2026) : la consigne de la traction de Muscu B suit la nouvelle règle B du pari V6. */
  { name: "tractionLightNote20261005", dependsOn: ["programV2", "tractionV620261004"], run: () => seedTractionLightNote20261005() },
  /* Seed 35 (05/10/2026) : la composition Withings des pesées passe dans les mesures corporelles (option C). */
  { name: "legacyComposition20261005", run: () => seedLegacyComposition20261005() },
  /* Seed 36 (05/10/2026) : la cible personnelle indicative de composition, valeurs initiales. */
  { name: "bodyTargets20261005", run: () => seedBodyTargets20261005() },
  /* Seed 37 (05/10/2026) : l'objectif Poids passe de 75 à 80 kg, échéance gardée. */
  { name: "weightGoalTarget20261005", dependsOn: ["goals"], run: () => seedWeightGoal8020261005() },
  /* Seed 38 (05/10/2026) : programme muscu — A force sans tirage vertical, B volume, C sans pullover ; trois cadres. */
  {
    name: "programmeMuscu20261005",
    dependsOn: ["programV2", "tractionPriority20261003", "tractionV620261004", "negativesMuscuC20261005", "legPressMuscuA20261005", "curlHalteresMuscuA20261004", "tractionLightNote20261005"],
    run: () => seedProgramMuscu20261005(),
  },
  /* Seed 39 (09/10/2026) : Muscu C haut du corps, jambes padel dans la Routine A, cadre de l'écarté à la poulie. */
  { name: "programmeMuscuC20261009", dependsOn: ["programmeMuscu20261005", "routinesContent", "goals"], run: () => seedProgramMuscuC20261009() },
  /* Seed 40 (15/10/2026) : le départ fixe de l'objectif Poids. */
  { name: "weightGoalStart20261015", dependsOn: ["goals"], run: () => seedWeightGoalStart20261015() },
  /* Seed 41 (19/10/2026) : RPE 9 sur la dernière traction de la Muscu A du 19/10. */
  { name: "fixTractionRpe20261019", dependsOn: ["exerciseCatalog"], run: () => seedFixTractionRpe20261019() },
  { name: "fixElevations20261023", dependsOn: ["exerciseCatalog"], run: () => seedFixElevations20261023() },
  { name: "tractionTestV420261025", dependsOn: ["tractionTestV320261005"], run: () => seedTractionTestV420261025() },
  { name: "addNegatives20261029", dependsOn: ["exerciseCatalog"], run: () => seedAddNegatives20261029() },
  /* Seeds 42 à 44 (22/10/2026) : perspectives au 31 mars — crans réels, épaules RPE 9, pistes A/B/C. */
  { name: "loadSteps20261022", dependsOn: ["exerciseCatalog"], run: () => seedLoadSteps20261022() },
  { name: "shoulderRpe20261022", dependsOn: ["programmeMuscu20261005"], run: () => seedShoulderRpe20261022() },
  { name: "perspectiveTracks20261022", dependsOn: ["loadSteps20261022", "shoulderRpe20261022", "programmeMuscuC20261009"], run: () => seedPerspectiveTracks20261022() },
  { name: "perspectiveDetailed20261022", dependsOn: ["perspectiveTracks20261022"], run: () => seedDetailedReferences20261022() },
  /* Seed 49 (01/11/2026) : la Muscu A du 01/11, faite sans téléphone ; après les pistes (objectifs du jour). */
  { name: "addWorkout20261101", dependsOn: ["exerciseCatalog", "programmeMuscu20261005", "perspectiveDetailed20261022"], run: () => seedWorkout20261101() },
  /* Seed 50 (programme V4, lot L3) : Muscu A, B et C de la V4, rien avant le dimanche d'activation ; en dernier, pour que les seeds d'avant (séance du 01/11 d'une ancienne sauvegarde) trouvent les modèles V2. La référence détaillée du leg curl et des élévations de C est recalculée au lancement suivant. */
  { name: "programmeMuscuV4", dependsOn: ["programmeMuscu20261005", "programmeMuscuC20261009", "perspectiveTracks20261022"], run: () => seedProgramMuscuV4(v4SeedNow()) },
  /* Seed 52 (programme V4, lot L5) : les routines du soir V4, avant le calendrier qui les affecte aux soirs ; rien avant le dimanche d'activation. */
  { name: "routinesV4", dependsOn: ["programmeMuscuV4", "routinesContent"], run: () => seedRoutinesV4(v4SeedNow()) },
  /* Seed 51 (programme V4, lot L4) : le calendrier V4 (vélo, routine par soir, samedi facultatif), rien avant le dimanche d'activation. */
  { name: "calendrierV4", dependsOn: ["programmeMuscuV4", "routinesV4", "programV2", "testProtocols"], run: () => seedCalendrierV4(v4SeedNow()) },
  /* Seed 53 (02/11/2026) : Routine B V4, l'étirement de l'épaule main dans le dos à la place de l'extension du haut du dos. */
  { name: "routineBEpaule20261102", dependsOn: ["routinesV4"], run: () => seedRoutineBEpaule20261102() },
  /* Seed 54 (02/11/2026) : le padel retiré (séance et exercice archivés, plus de carte le samedi). */
  { name: "sansPadel20261102", run: () => seedSansPadel20261102() },
  /* Seed 55 (programme V5) : Muscu A, B et C de la V5, rien avant le dimanche d'activation. */
  { name: "programmeMuscuV5", dependsOn: ["programmeMuscuV4"], run: () => seedProgramMuscuV5(v5SeedNow()) },
  /* Seed 56 (programme V5) : la routine dos + abdos, avant le calendrier qui l'affecte aux soirs. */
  { name: "routinesV5", dependsOn: ["routinesV4"], run: () => seedRoutinesV5(v5SeedNow()) },
  /* Seed 57 (programme V5) : cardios sur tapis et calendrier V5. */
  { name: "calendrierV5", dependsOn: ["programmeMuscuV5", "routinesV5", "calendrierV4", "sansPadel20261102"], run: () => seedCalendrierV5(v5SeedNow()) },
  /* Seed 58 : la routine dos complète à partir du 22/11/2026. */
  { name: "routineDosComplete20261122", dependsOn: ["calendrierV5"], run: () => seedRoutineDosComplete20261122(v5SeedNow()) },
  /* Seed 59 (12/11/2026) : 20 kg (et non 10 kg) sur la dernière série de développé épaules de la Muscu B du 10/11. */
  { name: "fixDeveloppeEpaules20261110", dependsOn: ["exerciseCatalog"], run: () => seedFixDeveloppeEpaules20261110() },
  /* Seed 60 (programme 4+2, lot 1) : Muscu A, B, C et D, rien avant le dimanche 15/11/2026 ; après la V5 et la correction du 10/11. */
  { name: "programmeMuscu20261115", dependsOn: ["programmeMuscuV5", "fixDeveloppeEpaules20261110"], run: () => seedProgramMuscu20261115(seedNow20261115()) },
  /* Seed 61 (programme 4+2, lot 2) : cardios, bloc jambes, séances libres Souplesse et Abdos, rien avant le 15/11/2026. */
  { name: "cardiosLibres20261115", dependsOn: ["calendrierV5", "routinesV5"], run: () => seedCardiosLibres20261115(seedNow20261115()) },
  /* Seed 62 (programme 4+2, lot 3) : calendrier du 15/11, tests, plus de routine du soir ; après les modèles (D, cardios, séances libres). */
  { name: "calendrier20261115", dependsOn: ["programmeMuscu20261115", "cardiosLibres20261115", "calendrierV5"], run: () => seedCalendrier20261115(seedNow20261115()) },
  /* Seed 63 (13/11/2026) : test jambes V2, après le calendrier 4+2 (le mardi de test vit dans le Cardio A). */
  { name: "testJambesV2_20261113", dependsOn: ["calendrier20261115", "testProtocols"], run: () => seedTestJambesV2(seedNow20261115()) },
  /* Seed 64 (28/12/2026) : exercices saisis sous un autre nom, passés sur l'exercice réellement fait ; après le catalogue (3 nouveaux exercices). */
  { name: "fixExercices20261228", dependsOn: ["exerciseCatalog"], run: () => seedFixExercices20261228() },
  /* Seed 65 (28/12/2026) : erreurs de saisie relevées sur la sauvegarde du 28/12, après le seed 64 (mêmes séances possibles). */
  { name: "fixSaisies20261228", dependsOn: ["fixExercices20261228"], run: () => seedFixSaisies20261228() },
  { name: "horsFitnessPark20261229", dependsOn: ["fixSaisies20261228"], run: () => seedHorsFitnessPark20261229() },
  { name: "horsFpPoussee20261229", dependsOn: ["horsFitnessPark20261229", "exerciseCatalog"], run: () => seedHorsFpPoussee20261229() },
  { name: "crunchDebout20261229", dependsOn: ["horsFpPoussee20261229", "exerciseCatalog"], run: () => seedCrunchDebout20261229() },
  { name: "fixSaisies20261229", run: () => seedFixSaisies20261229() },
  { name: "retraitChestPress20261229", dependsOn: ["fixSaisies20261229"], run: () => seedRetraitChestPress20261229() },
  { name: "crunchMachine20261229", dependsOn: ["exerciseCatalog"], run: () => seedCrunchMachine20261229() },
  { name: "horsFpTirage20261230", dependsOn: ["horsFitnessPark20261229", "exerciseCatalog"], run: () => seedHorsFpTirage20261230() },
  { name: "planningTirage20261230", dependsOn: ["horsFpTirage20261230"], run: () => seedPlanningTirage20261230() },
  { name: "planningHorsFp20261230", dependsOn: ["horsFitnessPark20261229"], run: () => seedPlanningHorsFp20261230() },
  { name: "horsFpSeanceD20270101", dependsOn: ["horsFitnessPark20261229", "exerciseCatalog"], run: () => seedHorsFpSeanceD20270101() },
];

/**
 * Pour les tests qui figent l'état d'avant le programme V2 (modèles,
 * cadres et objectifs V1) : tous les seeds sauf 19 et 20.
 */
export const SEEDS_BEFORE_PROGRAM_V2: SeedStep[] = SEEDS.filter((seed) => !["programV2", "archiveProgramV1", "tractionPriority20261003", "tractionV620261004", "tractionTestV320261005", "negativesMuscuC20261005", "jambesSuspended20261005", "legPressMuscuA20261005", "curlHalteresMuscuA20261004", "tractionLightNote20261005", "programmeMuscu20261005", "programmeMuscuC20261009", "loadSteps20261022", "shoulderRpe20261022", "perspectiveTracks20261022", "perspectiveDetailed20261022", "tractionTestV420261025", "addWorkout20261101", "programmeMuscuV4", "routinesV4", "calendrierV4", "routineBEpaule20261102", "sansPadel20261102", "programmeMuscuV5", "routinesV5", "calendrierV5", "routineDosComplete20261122", "programmeMuscu20261115", "cardiosLibres20261115", "calendrier20261115", "testJambesV2_20261113"].includes(seed.name));

export interface SeedReport {
  ran: string[];
  failed: string[];
  skipped: string[];
  suspended: boolean;
}

/* Drapeau en mémoire (§ 7.4, étape 3) : entre l'effacement de la base et
   le rechargement qui suit une restauration, aucun seed ne doit écrire
   dans la base vide. Le rechargement le remet à zéro. */
let suspended = false;

export function suspendSeeds(): void {
  suspended = true;
}

export function seedsSuspended(): boolean {
  return suspended;
}

/** Réservé aux tests : lève la suspension sans recharger. */
export function resumeSeedsForTests(): void {
  suspended = false;
}

export async function runSeeds(steps: SeedStep[] = SEEDS): Promise<SeedReport> {
  const report: SeedReport = { ran: [], failed: [], skipped: [], suspended };
  if (suspended) return report;

  for (const step of steps) {
    const blockedBy = (step.dependsOn ?? []).find((name) => report.failed.includes(name) || report.skipped.includes(name));
    if (blockedBy !== undefined) {
      report.skipped.push(step.name);
      continue;
    }

    try {
      await step.run();
      report.ran.push(step.name);
    } catch (error) {
      console.error(`[coach-jm] le seed « ${step.name} » a échoué ; il sera retenté au prochain lancement`, error);
      report.failed.push(step.name);
    }
  }

  return report;
}
