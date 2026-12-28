import { useCallback, useEffect, useState } from "react";
import type {
  Exercise,
  Id,
  RpeScaleVersion,
  SessionTemplate,
  TestResult,
  WeightEntry,
  WorkoutSession,
} from "../../domain";
import { getAllTestResults } from "../../db/repositories/testRepository";
import { getWeightEntries } from "../../db/repositories/weightRepository";
import { getAllExercises } from "../../db/repositories/exerciseRepository";
import { getActiveRpeScaleVersion, getRpeScaleVersion } from "../../db/repositories/rpeScaleRepository";
import { getSessionTemplate } from "../../db/repositories/sessionTemplateRepository";
import {
  getCompletedWorkouts,
  getInProgressWorkout,
} from "../../db/repositories/workoutRepository";
import { loadActiveFrameVersions, type ActiveFrameVersions } from "../strength/activeFrameVersions";
import { applyWorkoutAction, type WorkoutAction } from "./engine/persistWorkout";
import { findLastOwnBlockPerformances, findLastPerformances, type LastPerformance } from "./lastPerformance";
import { freezeDayTargets } from "../perspectives/dayTargets";
import { isOutsideGym, progressionWorkouts } from "../../domain/rules/workoutKindRules";

export interface WorkoutSessionData {
  workout: WorkoutSession;
  template: SessionTemplate | undefined;
  exerciseById: Map<Id, Exercise>;
  lastByExercise: Map<Id, LastPerformance>;
  /** Briques à référence propre (option B) : leur `Dernière fois`, par brique du modèle. */
  lastByOwnBlock: Map<Id, LastPerformance>;
  /**
   * Réalisations terminées, pour les références calculées à la demande
   * (`Dernière fois comparable` d'un palier).
   */
  completedWorkouts: WorkoutSession[];
  /**
   * Échelle de RPE de la séance (v1.6, § 4.5) : celle capturée au
   * démarrage, sinon la version active pour une séance antérieure au
   * seed ; absente si aucune n'existe. Sert à l'aide dépliable.
   */
  rpeScale: RpeScaleVersion | undefined;
  /**
   * Cadres de progression (v1.6, § 4.3) : versions actives par exercice
   * pour les captures en séance (ajout, substitution) et toutes les
   * versions par identifiant pour lire celle qu'une brique porte.
   */
  frames: ActiveFrameVersions;
  /** Pari traction V6 : les tests (victoire à 0 kg) et le poids du jour du test. */
  testResults: TestResult[];
  weights: WeightEntry[];
}

export type WorkoutSessionState =
  | { status: "loading" }
  | { status: "none" }
  | ({ status: "ready" } & WorkoutSessionData);

/**
 * La séance en cours et son contexte de lecture (exercices, modèle,
 * `Dernière fois`). `apply` fait passer un geste par le moteur puis
 * reflète la séance sauvegardée : l'écran ne calcule jamais lui-même.
 */
export function useWorkoutSession(): {
  state: WorkoutSessionState;
  apply: (action: WorkoutAction) => Promise<WorkoutSession | undefined>;
  reload: () => void;
  error: string | undefined;
  clearError: () => void;
} {
  const [state, setState] = useState<WorkoutSessionState>({ status: "loading" });
  const [error, setError] = useState<string>();
  const [version, setVersion] = useState(0);
  const reload = useCallback(() => setVersion((value) => value + 1), []);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      const [workout, exercises, completed, testResults, weights] = await Promise.all([
        getInProgressWorkout(),
        getAllExercises(),
        getCompletedWorkouts(),
        getAllTestResults(),
        getWeightEntries(),
      ]);

      if (cancelled) return;

      if (!workout) {
        setState({ status: "none" });
        return;
      }

      /* Hors Fitness Park (29/12/2026) : aucune référence de performance pour une séance faite ailleurs
         (pas de « Dernière fois », pas d'objectif du jour, pas de cadre sur un exercice ajouté) ;
         pour une séance normale, les séances faites ailleurs ne servent jamais de référence. */
      const outside = isOutsideGym(workout);
      const history = outside ? [] : progressionWorkouts(completed);

      /* Perspectives (22/10/2026) : l'objectif du jour se fige à l'ouverture, avant tout geste ; sans effet sur le chrono. */
      const withTargets = outside ? workout : ((await freezeDayTargets(workout.id, history).catch(() => undefined)) ?? workout);
      if (cancelled) return;

      const [template, rpeScale, activeFrames] = await Promise.all([
        workout.sessionTemplateId ? getSessionTemplate(workout.sessionTemplateId) : undefined,
        workout.rpeScaleVersionId ? getRpeScaleVersion(workout.rpeScaleVersionId) : getActiveRpeScaleVersion(),
        loadActiveFrameVersions(),
      ]);

      if (cancelled) return;

      const frames: ActiveFrameVersions = outside ? { ...activeFrames, versionIdByExercise: new Map() } : activeFrames;

      setState({
        status: "ready",
        workout: withTargets,
        template,
        exerciseById: new Map(exercises.map((exercise) => [exercise.id, exercise])),
        lastByExercise: findLastPerformances(history, workout.id),
        lastByOwnBlock: findLastOwnBlockPerformances(history, workout.sessionTemplateId, workout.id),
        completedWorkouts: history,
        rpeScale,
        frames,
        testResults,
        weights,
      });
    }

    void load();

    return () => {
      cancelled = true;
    };
  }, [version]);

  const apply = useCallback(
    async (action: WorkoutAction) => {
      if (state.status !== "ready") return undefined;

      try {
        setError(undefined);
        const next = await applyWorkoutAction(state.workout.id, action);
        setState({ ...state, workout: next });

        return next;
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : "Geste impossible");

        return undefined;
      }
    },
    [state],
  );

  return { state, apply, reload, error, clearError: () => setError(undefined) };
}

/**
 * Un battement d'affichage par seconde : chaque rendu relit l'horloge et
 * recalcule le restant depuis l'heure de fin cible, jamais par
 * décrément (§12). Rend le numéro du battement, pas une heure figée.
 */
export function useClock(enabled: boolean): number {
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!enabled) return;

    const bump = () => setTick((value) => value + 1);
    const timer = window.setInterval(bump, 1000);

    /* Au retour au premier plan, l'intervalle a pu être ralenti :
       on relit l'horloge tout de suite. */
    const onVisible = () => {
      if (document.visibilityState === "visible") bump();
    };

    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);

    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
    };
  }, [enabled]);

  return tick;
}
