import type { Id } from "./exercise";
import type { Weekday } from "./program";
import type { PlannedTest } from "./testProtocol";
import type { NutritionTargets } from "./nutrition";
import type { BodyCompositionTargets } from "./body";
import type { ProgressionTrack } from "./progression";

/**
 * Réglages de l'application (conception V2 § 3.9) : un enregistrement par
 * clé, store `settings` à clé primaire `key`. Chaque écriture remplace
 * l'enregistrement entier.
 */

export interface ProfileSettings {
  firstName?: string;
  /** YYYY-MM-DD, facultative (D24) ; l'âge se calcule. */
  birthDate?: string;
  heightCm?: number;
}

export interface PreferenceSettings {
  theme: "light" | "dark" | "auto";
  timerSound: boolean;
  /** Repos proposé à l'ajout d'un exercice en séance libre. */
  freeWorkoutRestSec: number;
}

export interface TestCycleSettings {
  /** Dimanche de la première semaine de tests. */
  anchorWeekStart: string;
  everyWeeks: number;
}

export interface TestScheduleEntry {
  protocolKey: string;
  weekday: Weekday;
  slot: "morning" | "day" | "evening";
  templateId?: Id;
  placement?: PlannedTest["placement"];
  targetBlockId?: Id;
  targetStepId?: Id;
  targetStepIds?: Id[];
  adjustments?: PlannedTest["adjustments"];
  /**
   * Non planifié de `suspendedFrom` à `suspendedUntil` inclus (pari
   * traction V6 : le test jambes, du 04/10/2026 au 31/03/2027). Le
   * protocole et ses résultats restent ; le test revient seul à la semaine
   * de tests suivante.
   */
  suspendedFrom?: string;
  suspendedUntil?: string;
  /**
   * Programme V4 (lot L4) : en semaine de tests, la séance de ce modèle à
   * cette date est remplacée par celle de `templateId`, qui reçoit le test
   * (le vélo côtes du mercredi cède la place au test cardio sur tapis).
   */
  insteadOfTemplateId?: Id;
}

/** Dates ISO d'installation : un seed dont le marqueur est posé ne se rejoue plus. */
export interface InstallMarkers {
  settingsDefaults?: string;
  testProtocols?: string;
  programV1?: string;
  routines?: string;
  routinesContent?: string;
  frames?: string;
  goals?: string;
  /** Cardio A en un seul bloc (décision du 24/09/2026). */
  cardioASingleBlock?: string;
  /** Correction ponctuelle de la Cardio A du 24/09/2026 (seed 10). */
  fixWorkout20260924?: string;
  /** Les blocs « sautés » de cette séance supprimés (seed 11). */
  removeSkipped20260924?: string;
  /** La séance du 25/09/2026, transcrite de la feuille de l'utilisateur (seed 12). */
  addWorkout20260925?: string;
  /** Thème Clair par défaut : l'ancien « Auto » par défaut passe à « Clair » (seed 14). */
  themeLight?: string;
  /** Premières cibles de trois cadres de Muscu B recalées d'après le 25/09 (seed 15). */
  frameTargets20260925?: string;
  /** Chaise contre le mur à 90° : nom, technique, consigne du test Jambes et de Muscu C (seed 16). */
  chair90?: string;
  /** Tests de la semaine du 27/09 attachés aux séances de journée générées avant le lot G (seed 17). */
  testsWeek20260927?: string;
  /** Ancien modèle « Muscu A » du 17/09, jamais utilisé, supprimé (seed 18). */
  removeOldMuscuA?: string;
  /** Muscu A du 27/09/2026 : le leg curl couché fait à la place du leg curl assis, ajouté (seed 21). */
  legCurlCouche20260927?: string;
  /** Traction assistée : cible 52 → 42 kg d'aide, d'après la séance du 02/10 (seed 22). */
  tractionTarget20261003?: string;
  /** Traction assistée : cran de 7 kg, celui de la machine (seed 23). */
  tractionIncrement20261003?: string;
  /** Muscu B : traction légère en premier ; Muscu C : suspension + omoplates (seed 24). */
  tractionPriority20261003?: string;
  /** Test traction, version 2 par paliers de 7 kg (seed 25). */
  tractionTest7kg20261003?: string;
  /** Seed 26 : pari traction V6 (Muscu A 3 × jusqu'à 5, Muscu B 3 × 8-10 hors palier, cadre 3 × 1-5). */
  tractionV620261004?: string;
  /** Seed 27 : test traction V3 (départ au palier A réel, remplace la traction de Muscu A). */
  tractionTestV320261005?: string;
  /** Seed 28 : tractions négatives en Muscu C (présentes dans la séance à partir du 01/11/2026). */
  negativesMuscuC20261005?: string;
  /** Seed 29 : le test jambes non planifié pendant le pari V6 (jusqu'au 31/03/2027). */
  jambesSuspended20261005?: string;
  /** Seed 30 : la leg press en Muscu A, entre le curl EZ et le leg curl. */
  legPressMuscuA20261005?: string;
  /** Seed 31 : correction de la Muscu A du 04/10 (traction 28 kg × 3 oubliée, curl haltères au lieu du curl EZ). */
  fixWorkout20261004?: string;
  /** Seed 32 : le curl haltères remplace le curl barre EZ dans Muscu A. */
  curlHalteresMuscuA20261004?: string;
  /** Seed 33 : RPE 8 sur la 3e série de traction de la Muscu A du 04/10. */
  fixTractionRpe20261004?: string;
  /** Seed 34 : consigne de la traction de Muscu B sans « A + 7 kg » (palier de volume du dernier A validé). */
  tractionLightNote20261005?: string;
  /** Seed 35 : compositions Withings des pesées déplacées vers les mesures corporelles (module Corps, option C). */
  legacyComposition20261005?: string;
  /** Seed 36 : cible personnelle indicative de composition (valeurs initiales, phase 2.1). */
  bodyTargets20261005?: string;
  /** Seed 37 : objectif Poids 75 → 80 kg, échéance gardée (phase 2.1). */
  weightGoalTarget20261005?: string;
  /** Seed 38 : programme muscu du 05/10/2026 (A force, B volume, C sans pullover ; cadres rowing, chest press, tirage vertical). */
  programmeMuscu20261005?: string;
  /** Seed 39 : Muscu C haut du corps (écarté, élévations, tapis incliné), jambes padel dans la Routine A, cadre de l'écarté. */
  programmeMuscuC20261009?: string;
  /** Seed 40 : départ fixe de l'objectif Poids (première mesure de la balance de référence). */
  weightGoalStart20261015?: string;
  /** Seed 41 : RPE 9 (et non 5) sur la dernière traction de la Muscu A du 19/10. */
  fixTractionRpe20261019?: string;
  /** Seed 46 : élévations latérales du 23/10, dernière série 11 rép. à RPE 9. */
  fixElevations20261023?: string;
  /** Seed 47 : test traction V4, 2 séries de complément après le test. */
  tractionTestV420261025?: string;
  /** Seed 48 : tractions négatives de la Muscu C du 29/10, 2 × 2, descente 5 s, RPE 9. */
  addNegatives20261029?: string;
  /** Seed 49 : la Muscu A du 01/11, faite sans téléphone, saisie après coup. */
  addWorkout20261101?: string;
  /** Seed 50 (programme V4, lot L3) : Muscu A, B et C de la V4, posé à partir du dimanche d'activation. */
  programmeMuscuV4?: string;
  /** Seed 51 (programme V4, lot L4) : calendrier V4, posé à partir du dimanche d'activation. */
  calendrierV4?: string;
  /** Seed 52 (programme V4, lot L5) : routines du soir V4, posées à partir du dimanche d'activation. */
  routinesV4?: string;
  /** Seed 53 : Routine B V4, l'étirement de l'épaule main dans le dos à la place de l'extension du haut du dos. */
  routineBEpaule20261102?: string;
  /** Seed 54 : le padel retiré (séance et exercice archivés, plus de carte le samedi). */
  sansPadel20261102?: string;
  /** Seed 55 (programme V5) : Muscu A, B et C de la V5, posé à partir du dimanche d'activation. */
  programmeMuscuV5?: string;
  /** Seed 56 (programme V5) : routine dos + abdos (complète et légère), pont fessier. */
  routinesV5?: string;
  /** Seed 57 (programme V5) : cardios sur tapis, calendrier V5, vélos et routines V4 archivés. */
  calendrierV5?: string;
  /** Seed 58 : routine dos complète du dimanche au vendredi, à partir du 22/11/2026. */
  routineDosComplete20261122?: string;
  /** Seed 59 : développé épaules machine du 10/11, dernière série à 20 kg (et non 10 kg). */
  fixDeveloppeEpaules20261110?: string;
  /** Seed 60 : programme 4+2, Muscu A, B, C et D (à partir du 15/11/2026). */
  programmeMuscu20261115?: string;
  /** Seed 61 : programme 4+2, cardios (fractionné + jambes, endurance longue), séances libres Souplesse et Abdos. */
  cardiosLibres20261115?: string;
  /** Seed 62 : programme 4+2, calendrier du 15/11/2026, tests, fin des routines du soir. */
  calendrier20261115?: string;
  /** Seed 63 : test jambes V2 (endurance), au mardi de la semaine de tests ; objectif Jambes sur les squats sur chaise. */
  testJambesV2_20261113?: string;
  /** Seed 64 : six briques saisies sous un autre exercice passent sur l'exercice réellement fait (relevé du 28/12/2026). */
  fixExercices20261228?: string;
  /** Seed 65 : erreurs de saisie relevées le 28/12/2026, corrigées une par une. */
  fixSaisies20261228?: string;
  /** Seed 66 : modèle « Muscu hors Fitness Park » et séances des 23, 25, 26 et 28/12 reclassées (29/12/2026). */
  horsFitnessPark20261229?: string;
  /** Seed 67 : séance hors Fitness Park « poussée » préparée pour le 29/12/2026. */
  horsFpPoussee20261229?: string;
  /** Seed 68 : crunch poulie debout dans la séance « poussée » (29/12/2026). */
  crunchDebout20261229?: string;
  /** Seed 69 : saisies de la séance « poussée » du 29/12 (pec deck, série vide). */
  fixSaisies20261229?: string;
  /** Seed 70 : chest press non fait retiré de la séance du 29/12. */
  retraitChestPress20261229?: string;
  /** Seed 71 : le crunch du 29/12 était à la machine. */
  crunchMachine20261229?: string;
  /** Seed 72 : séance hors Fitness Park « tirage » du 30/12. */
  horsFpTirage20261230?: string;
  /** Seed 73 : la séance tirage à la place de Muscu C le 30/12 dans le planning. */
  planningTirage20261230?: string;
  /** Seed 74 : séances faites hors Fitness Park affichées comme telles dans le planning. */
  planningHorsFp20261230?: string;
  /** Seed 75 : séance hors Fitness Park « D » du 01/01/2027, mise dans le planning. */
  horsFpSeanceD20270101?: string;
  /** Seed 42 : crans réels des équipements (perspectives). */
  loadSteps20261022?: string;
  /** Seed 43 : développé épaules machine, plafond RPE 9. */
  shoulderRpe20261022?: string;
  /** Seed 44 : pistes des perspectives au 31 mars et trajectoires initiales. */
  perspectiveTracks20261022?: string;
  /** Seed 45 : référence détaillée datée des pistes (objectif de chaque série). */
  perspectiveDetailed20261022?: string;
  /** Programme V2 : modèles, règle, tests, séances du 04/10, cadres, objectifs (seed 19). */
  programV2?: string;
  /** Modèles V1 de musculation et de cardio archivés à partir du 04/10 (seed 20). */
  archiveProgramV1?: string;
}

export type SettingsRecord =
  | { key: "profile"; value: ProfileSettings }
  | { key: "preferences"; value: PreferenceSettings }
  | { key: "testCycle"; value: TestCycleSettings }
  | { key: "testSchedule"; value: TestScheduleEntry[] }
  | { key: "install"; value: InstallMarkers }
  /** Repères nutritionnels configurables (module Alimentation) ; aucun seuil codé en dur. */
  | { key: "nutritionTargets"; value: NutritionTargets }
  /**
   * Appareil de référence du poids du jour (Corps, phase 2) : une mesure
   * de cet appareil est éligible à l'enregistrement. Absent : RENPHO
   * (`DEFAULT_WEIGHT_REFERENCE_DEVICE`).
   */
  | { key: "weightReferenceDevice"; value: string }
  /** Cible personnelle indicative de composition corporelle (phase 2.1). */
  | { key: "bodyCompositionTargets"; value: BodyCompositionTargets }
  /** Perspectives au 31 mars (22/10/2026) : une piste par exercice des séances Muscu A, B, C. */
  | { key: "progressionTracks"; value: ProgressionTrack[] };

export type SettingsKey = SettingsRecord["key"];

export type SettingsValue<K extends SettingsKey> = Extract<SettingsRecord, { key: K }>["value"];
