import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router-dom";
import {
  CheckCircle2,
  Circle,
  Ellipsis,
  Info,
  MinusCircle,
  PauseCircle,
  Play,
  Plus,
} from "lucide-react";
import type {
  Exercise,
  Id,
  PerformedBlock,
  PerformedExerciseBlock,
  PerformedGroupBlock,
  PerformedNoteBlock,
  StrengthFrameVersion,
} from "../../domain";
import { fixExercisePowerUnit } from "../../db/repositories/exerciseRepository";
import { listExerciseAlternatives } from "../exercises/exerciseAlternatives";
import { calculateExecutionProgress } from "../../domain/rules/workoutRules";
import { BottomSheet } from "../../components/ui/BottomSheet";
import {
  activateBlock,
  addExerciseBlocks,
  addSeries,
  removeSeries,
  addRound,
  addStep,
  adjustRest,
  editRoundChild,
  editSeries,
  editSimpleMeasurement,
  editStep,
  finishBlock,
  pauseWorkout,
  resumeWorkout,
  skipBlock,
  discardBlock,
  skipRest,
  endSeries,
  substituteExercise,
  substituteGroupChild,
  unskipBlock,
  updateStep,
  validateRoundChild,
  validateSeries,
  validateSimpleMeasurement,
  validateStep,
} from "./engine/workoutEngine";
import { hasCompletedEntries, proposeSeriesValues } from "./engine/workoutBlocks";
import { formatSeriesLine } from "./workoutRecap";
import { formatShortDate } from "./workoutDisplay";
import { getOpenPause, getRestCountdown } from "./engine/workoutTime";
import { ExerciseBlockCard } from "./ExerciseBlockCard";
import { TestBlockCard } from "../tests/TestBlockCard";
import { GroupBlockCard } from "./GroupBlockCard";
import { RestBand } from "./RestBand";
import { cancelWorkout, isUntouchedWorkout } from "./deleteWorkout";
import { endWorkout } from "./finishWorkout";
import { betBannerFor, plannedSeriesFor } from "./betBanner";
import { withPracticeLocks } from "./practiceLocks";
import { BET_EXERCISE_ID } from "../goals/tractionBet";
import { v6State, v6StatusState } from "../goals/tractionV6";
import { findLastComparableStep, lastTimeOf } from "./lastPerformance";
import { RestBar } from "./RestBar";
import { RestCard } from "./RestCard";
import { pruneSeriesDrafts } from "./seriesDraft";
import { playRestSignal, primeRestSignal } from "./restSignal";
import { usePreferences } from "../plus/usePreferences";
import { acceptRaise } from "../strength/frameActions";
import { RaiseInset, StagnationInset } from "../strength/FrameInsets";
import { readDismissedRaises, rememberDismissedRaise } from "../strength/frameDismissal";
import { useFrameInsights } from "../strength/useFrameInsights";
import { advisedLoadOf, formatAdvisedLoad } from "./advisedLoad";
import { WorkoutStepper } from "./WorkoutStepper";
import { readWorkoutPosition, restoreWorkoutPosition } from "./workoutPosition";
import { workoutSteps } from "./workoutSteps";
import { useClock, useWorkoutSession } from "./useWorkoutSession";
import { calculatePerformedNumbering, describeNextUp } from "./workoutDisplay";
import { formatClock } from "./workoutRecap";
import "./WorkoutScreen.css";
import "./WorkoutBlocks.css";
import { paths } from "../../app/paths";
import { SessionName } from "../sessions/SessionName";
import { isOutsideGym, OUTSIDE_GYM_LABEL } from "../../domain/rules/workoutKindRules";
import { OutsideGymStartCard } from "./OutsideGymStartCard";

/** Le test traction : il part du palier A réel du pari V6. */
const TRACTION_PROTOCOL_ID = "protocol-traction";

/**
 * Séance en cours (§11, mockups 15–16) : liste déroulante de toutes les
 * briques, la brique courante dépliée, les autres repliées sur leur
 * résumé. Chaque geste passe par le moteur et est sauvegardé aussitôt ;
 * l'écran ne calcule rien lui-même.
 */
/** Aucune version de cadre tant que la séance se charge (référence stable). */
const EMPTY_VERSIONS: ReadonlyMap<Id, StrengthFrameVersion> = new Map();

export function WorkoutScreen() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { state, apply, error, clearError, reload } = useWorkoutSession();
  const [busy, setBusy] = useState(false);
  /* Retour d'une perspective (P3) : l'exercice consulté était ouvert, il le reste. */
  const [peekedId, setPeekedId] = useState<Id | undefined>(() => readWorkoutPosition()?.blockId);
  const [adding, setAdding] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  /* Menu `⋯` d'une brique, puis feuille de remplacement (§13). */
  const [blockMenu, setBlockMenu] = useState<PerformedExerciseBlock | PerformedGroupBlock>();
  const [substitution, setSubstitution] = useState<{
    block: PerformedExerciseBlock | PerformedGroupBlock;
    groupChildId?: Id;
  }>();
  const [finishing, setFinishing] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [discarding, setDiscarding] = useState<PerformedExerciseBlock | PerformedGroupBlock>();
  const [finishError, setFinishError] = useState<string>();

  const workout = state.status === "ready" ? state.workout : undefined;
  const preferences = usePreferences();
  /* Lot M.1 : hausse proposée et stagnation à examiner, par cadre de la séance. */
  const frameVersions = state.status === "ready" ? state.frames.versionById : EMPTY_VERSIONS;
  const { insights, reload: reloadInsights } = useFrameInsights(workout, frameVersions);
  const [dismissedRaises, setDismissedRaises] = useState<string[]>(() => readDismissedRaises());
  const [insetBusy, setInsetBusy] = useState(false);

  function insetsFor(frameVersionId: Id | undefined): ReactNode {
    const insight = frameVersionId ? insights.get(frameVersionId) : undefined;
    if (!insight) return undefined;
    const { raise, stagnation, version } = insight;
    const showRaise = raise && !dismissedRaises.includes(raise.milestone.id);
    if (!showRaise && !stagnation) return undefined;
    return (
      <>
        {showRaise && (
          <RaiseInset
            raise={raise}
            busy={insetBusy}
            onAccept={() => {
              setInsetBusy(true);
              void acceptRaise(version, raise)
                .then(reloadInsights)
                .finally(() => setInsetBusy(false));
            }}
            onStay={() => {
              rememberDismissedRaise(raise.milestone.id);
              setDismissedRaises((items) => [...items, raise.milestone.id]);
            }}
          />
        )}
        {stagnation && <StagnationInset stagnation={stagnation} />}
      </>
    );
  }
  useClock(Boolean(workout?.activeRest));

  /* Signal au premier plan quand le compte à rebours atteint zéro (§12) :
     on observe le passage `running` → `done` du repos en cours. */
  const restPhaseRef = useRef<{ id: string; phase: "running" | "done" } | undefined>(undefined);
  const nowIso = new Date().toISOString();
  const rest = workout?.activeRest;
  const restPhase = rest ? getRestCountdown(rest, nowIso).phase : undefined;

  useEffect(() => {
    if (!rest || !restPhase) {
      restPhaseRef.current = undefined;
      return;
    }

    const previous = restPhaseRef.current;
    restPhaseRef.current = { id: rest.id, phase: restPhase };

    if (
      previous?.id === rest.id &&
      previous.phase === "running" &&
      restPhase === "done" &&
      document.visibilityState === "visible"
    ) {
      /* Réglages (lot L.2) : le son du minuteur peut être coupé. */
      if (preferences?.timerSound !== false) playRestSignal();
    }
  }, [rest, restPhase, preferences]);

  /* Clavier ouvert sur iPhone (15/10/2026) : le chrono accroché en bas se cale au-dessus du clavier. */
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const update = () => {
      const inset = Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop);
      document.documentElement.style.setProperty("--keyboard-inset", `${Math.round(inset)}px`);
    };
    update();
    viewport.addEventListener("resize", update);
    viewport.addEventListener("scroll", update);
    return () => {
      viewport.removeEventListener("resize", update);
      viewport.removeEventListener("scroll", update);
      document.documentElement.style.removeProperty("--keyboard-inset");
    };
  }, []);

  /* Retour d'une perspective (P3) : l'exercice consulté revient à sa place. */
  const ready = state.status === "ready";
  useEffect(() => {
    const position = ready ? readWorkoutPosition() : undefined;
    return position ? restoreWorkoutPosition(position) : undefined;
  }, [ready]);

  /* Brouillons de saisie (15/10/2026) : ceux d'une autre séance n'ont plus d'objet. */
  const workoutIdForDrafts = workout?.id;
  useEffect(() => {
    if (workoutIdForDrafts) pruneSeriesDrafts(workoutIdForDrafts);
  }, [workoutIdForDrafts]);

  /* Retour de la bibliothèque : `?add=<id>` dans l'ordre de sélection —
     ou, avec `substitute=<brique>[&child=<enfant>]`, le remplaçant choisi. */
  const pendingAddIds = useMemo(() => searchParams.getAll("add"), [searchParams]);
  const substituteBlockId = searchParams.get("substitute");
  const substituteChildId = searchParams.get("child");
  const handledAddKey = useRef<string | undefined>(undefined);

  useEffect(() => {
    /* Les réglages d'abord : le repos de la séance libre s'applique à l'ajout (lot L.2). */
    if (state.status !== "ready" || pendingAddIds.length === 0 || !preferences) return;

    const key = `${substituteBlockId ?? ""}:${substituteChildId ?? ""}:${pendingAddIds.join(",")}`;
    if (handledAddKey.current === key) return;
    handledAddKey.current = key;

    const exercises = pendingAddIds
      .map((id) => state.exerciseById.get(id))
      .filter((exercise): exercise is NonNullable<typeof exercise> => Boolean(exercise));

    setSearchParams(new URLSearchParams(), { replace: true });

    if (exercises.length === 0) return;

    /* Versions de cadre actives : capturées à l'ajout et à la substitution (v1.6, § 4.3). */
    const versionIdByExercise = state.frames.versionIdByExercise;

    if (substituteBlockId) {
      const replacement = exercises[0]!;
      const frameVersionId = versionIdByExercise.get(replacement.id);

      /* Lot L2 : un remplaçant « À valider » ou « Suspendu » verrouille la brique. */
      void apply((current, at) =>
        withPracticeLocks(
          substituteChildId
            ? substituteGroupChild(current, substituteBlockId, substituteChildId, replacement, at, frameVersionId)
            : substituteExercise(current, substituteBlockId, replacement, at, frameVersionId),
          state.exerciseById,
        ),
      );
      return;
    }

    /* Lot L2 : un exercice ajouté « À valider » ou « Suspendu » entre verrouillé. */
    void apply((current, at) =>
      withPracticeLocks(addExerciseBlocks(current, exercises, at, undefined, versionIdByExercise, preferences?.freeWorkoutRestSec), state.exerciseById),
    );
  }, [state, pendingAddIds, substituteBlockId, substituteChildId, apply, setSearchParams, preferences]);

  /* Une séance qui n'a pas encore de brique courante s'ouvre sur sa
     première brique exécutable (§11 : la brique active dépliée). */
  useEffect(() => {
    if (state.status !== "ready" || state.workout.currentBlockId !== undefined) return;

    const first = [...state.workout.blocks]
      .sort((a, b) => a.position - b.position)
      .find((block) => block.kind !== "note" && block.status === "not_performed");

    if (!first) return;

    void apply((current, at) =>
      current.currentBlockId === undefined ? activateBlock(current, first.id, at) : current,
    );
  }, [state, apply]);

  async function run(action: Parameters<typeof apply>[0]) {
    primeRestSignal();
    setBusy(true);
    try {
      await apply(action);
    } finally {
      setBusy(false);
    }
  }

  if (state.status === "loading") {
    return (
      <section className="workout">
        <p className="workout__message">Chargement de la séance…</p>
      </section>
    );
  }

  /* Terminée, en attente d'enregistrement : il n'y a plus de séance à
     conduire, seulement son récapitulatif (pas de « Reprendre », D21). */
  if (workout?.endedAt !== undefined) {
    return <Navigate to={paths.workoutEnd()} replace />;
  }

  if (state.status === "none" || !workout) {
    return (
      <section className="workout">
        <Link to="/" className="workout__back">‹ Accueil</Link>
        <p className="workout__message">Aucune séance en cours.</p>
      </section>
    );
  }

  const { template, exerciseById, lastByExercise, lastByOwnBlock, completedWorkouts, rpeScale, frames, testResults, weights } = state;
  const name = template?.name ?? "Séance libre";
  const blocks = [...workout.blocks].sort((a, b) => a.position - b.position);
  const numbering = calculatePerformedNumbering(blocks);
  const progress = calculateExecutionProgress(blocks);
  const counts = countBlockStatuses(blocks);
  /* Pari traction V6 (04/10/2026) : le palier A réel, d'après les autres séances et tests faits jusqu'au jour de
     celle-ci ; aussi pour le test traction, qui part de ce palier (05/10/2026). */
  const bet = blocks.some(
    (block) => (block.kind === "exercise" && block.exerciseId === BET_EXERCISE_ID) || (block.kind === "test" && block.protocolId === TRACTION_PROTOCOL_ID),
  )
    ? v6State(
        completedWorkouts.filter((item) => item.id !== workout.id),
        workout.date,
        testResults.filter((result) => result.workoutId !== workout.id),
      )
    : undefined;
  /* Statut face à la référence : le palier A du début de la semaine (V6, 05/10/2026). */
  const betStatus = bet
    ? v6StatusState(
        completedWorkouts.filter((item) => item.id !== workout.id),
        workout.date,
        testResults.filter((result) => result.workoutId !== workout.id),
      )
    : undefined;
  const dayWeightKg = weights.filter((entry) => entry.date === workout.date).sort((a, b) => a.createdAt.localeCompare(b.createdAt)).at(-1)?.kg;
  const hasAdded = blocks.some((block) => block.kind !== "note" && block.addedDuringWorkout);
  const currentNumber =
    workout.currentBlockId !== undefined ? numbering[workout.currentBlockId] : undefined;
  const openPause = getOpenPause(workout);
  const paused = openPause !== undefined;
  const locked = busy || paused;

  /* Deux échelles de repos (§12) : la carte pleine pour la fin de série
     ou de tour, la bande d'une ligne pour `Repos avant cet exercice`. */
  const intraRoundRest = workout.activeRest?.kind === "before_group_child";
  const restBand =
    workout.activeRest && intraRoundRest ? (
      <RestBand
        rest={workout.activeRest}
        now={nowIso}
        busy={busy}
        onSkip={() => void run((current, at) => skipRest(current, at))}
      />
    ) : null;

  /* Carte de repos pleine : dans la brique courante si elle est dépliée,
     sinon au-dessus de la liste. */
  /* Le chrono est au-dessus de la série suivante (15/10/2026) : « Ensuite » seulement quand on change d'exercice. */
  const restBlock = workout.activeRest ? blocks.find((block) => block.id === workout.activeRest!.afterBlockId) : undefined;
  const nextInSameBlock =
    workout.activeRest?.kind === "between_sets" &&
    restBlock?.kind === "exercise" &&
    (restBlock.series ?? []).some((series) => series.id !== workout.activeRest!.afterEntryId && (series.status === "active" || series.status === "upcoming"));
  /* Dernière série encore en saisie (15/10/2026) : « Ensuite » annonce l'exercice suivant, pas la série en cours. */
  const lastSeriesPending =
    workout.activeRest?.fromSeriesEnd === true &&
    restBlock?.kind === "exercise" &&
    !nextInSameBlock &&
    workout.currentBlockId === restBlock.id;
  const followingBlock = lastSeriesPending
    ? [...blocks]
        .filter((block) => block.kind !== "note" && block.position > restBlock!.position && block.status !== "performed" && block.status !== "skipped")
        .sort((a, b) => a.position - b.position)[0]
    : undefined;
  /* Chrono déjà en haut de l'exercice suivant : la série juste dessous suffit, pas de « Ensuite ». */
  const restInNextBlock = workout.activeRest?.fromSeriesEnd === true && restBlock !== undefined && workout.currentBlockId !== restBlock.id;
  const nextUpSource = restInNextBlock
    ? undefined
    : lastSeriesPending
      ? followingBlock
        ? { ...workout, currentBlockId: followingBlock.id }
        : undefined
      : workout;
  const restCard = workout.activeRest && !intraRoundRest ? (
    <RestCard
      rest={workout.activeRest}
      now={nowIso}
      nextUp={nextInSameBlock || !nextUpSource ? undefined : describeNextUp(
        nextUpSource,
        exerciseById,
        (block) => {
          const values = proposeSeriesValues(block, lastTimeOf(block, lastByExercise, lastByOwnBlock)?.series);
          /* Traction du pari : la série prévue par le moteur V6 (repli compris). */
          const pending = [...(block.series ?? [])].sort((a, b) => a.position - b.position).findIndex((series) => series.status !== "completed");
          /* L1 (02/11/2026) : l'échauffement ou la série de travail qui revient à cette série, pas celle de sa position. */
          const planned = bet && pending >= 0 ? plannedSeriesFor(block.series ?? [], betBannerFor(workout, block, bet))[pending] : undefined;
          return planned ? { ...values, load: { kind: "total" as const, kg: planned.assistKg }, reps: planned.reps } : values;
        },
        (block) => {
          /* Traction du pari : la charge du moteur V6. */
          const planned = bet ? betBannerFor(workout, block, bet)?.sets[0] : undefined;
          if (planned) return formatAdvisedLoad({ value: planned.assistKg, unit: "kg", assistance: true });
          const advised = advisedLoadOf(
            exerciseById.get(block.exerciseId),
            /* Hors palier : la charge de la dernière séance, jamais l'objectif du cadre. */
            block.frameVersionId && !block.outsideFrame ? frames.versionById.get(block.frameVersionId) : undefined,
            lastTimeOf(block, lastByExercise, lastByOwnBlock)?.allSeries,
          );
          return advised ? formatAdvisedLoad(advised) : undefined;
        },
      )}
      paused={paused}
      busy={busy}
      onAdjust={(delta) => void run((current, at) => adjustRest(current, delta, at))}
      onSkip={() => void run((current, at) => skipRest(current, at))}
      canSkip={!workout.activeRest.fromSeriesEnd}
      compact={workout.activeRest.kind === "between_sets"}
    />
  ) : null;
  const currentBlock = blocks.find((block) => block.id === workout.currentBlockId);
  const restCardInBlock =
    currentBlock !== undefined &&
    currentBlock.kind !== "note" &&
    isExpanded(currentBlock);

  function openLibrary() {
    setAdding(false);
    const params = new URLSearchParams();
    params.set("mode", "select");
    params.set("returnTo", paths.workoutLive());
    for (const block of blocks) {
      if (block.kind === "exercise") params.append("alreadyAdded", block.exerciseId);
      if (block.kind === "group") {
        block.children.forEach((child) => params.append("alreadyAdded", child.exerciseId));
      }
    }
    navigate(`/exercises?${params.toString()}`);
  }

  /* Bibliothèque complète, préfiltrée sur la zone du prévu (§13). */
  function openLibraryForSubstitution(
    block: PerformedExerciseBlock | PerformedGroupBlock,
    groupChildId: Id | undefined,
    planned: Exercise | undefined,
  ) {
    setSubstitution(undefined);
    const returnTo = new URLSearchParams();
    returnTo.set("substitute", block.id);
    if (groupChildId) returnTo.set("child", groupChildId);

    const params = new URLSearchParams();
    params.set("mode", "select");
    params.set("single", "1");
    params.set("returnTo", paths.workoutLive(returnTo));
    if (planned?.category === "Musculation") params.append("zone", planned.zone);
    navigate(`/exercises?${params.toString()}`);
  }

  function substitutionTarget(entry: NonNullable<typeof substitution>): {
    current: Exercise | undefined;
    original: Exercise | undefined;
  } {
    if (entry.block.kind === "exercise") {
      return {
        current: exerciseById.get(entry.block.exerciseId),
        original: exerciseById.get(entry.block.originalExerciseId ?? entry.block.exerciseId),
      };
    }

    const child = entry.block.children.find((item) => item.id === entry.groupChildId);
    const pendingRound = entry.block.rounds.find((round) => round.status !== "completed");
    const roundChild = pendingRound?.children.find((item) => item.groupChildId === entry.groupChildId);

    return {
      current: exerciseById.get(roundChild?.exerciseId ?? child?.exerciseId ?? ""),
      original: exerciseById.get(child?.exerciseId ?? ""),
    };
  }

  function describeHistory(exerciseId: Id): string {
    const last = lastByExercise.get(exerciseId);

    return last
      ? `dernière fois ${formatSeriesLine(last.series)} · ${formatShortDate(last.date)}`
      : "jamais réalisé";
  }

  function toggleBlock(block: PerformedBlock) {
    if (block.kind === "note") return;

    const isCurrent = workout!.currentBlockId === block.id;

    if (block.status === "not_performed") {
      if (isCurrent) {
        setPeekedId((value) => (value === `closed:${block.id}` ? undefined : `closed:${block.id}`));
        return;
      }
      setPeekedId(undefined);
      void run((current, at) => activateBlock(current, block.id, at));
      return;
    }

    setPeekedId((value) => (value === block.id ? undefined : block.id));
  }

  function isExpanded(block: PerformedBlock): boolean {
    if (block.kind === "note") return false;
    if (workout!.currentBlockId === block.id && block.status === "not_performed") {
      return peekedId !== `closed:${block.id}`;
    }
    return peekedId === block.id;
  }

  /* `Terminer` (D20, D21) : la séance est terminée, pas encore enregistrée ;
     l'écran de fin permet ressenti, notes et corrections, puis Enregistrer. */
  async function finish() {
    try {
      setFinishError(undefined);
      await endWorkout(workout!.id);
      navigate(paths.workoutEnd(), { replace: true });
    } catch (cause) {
      setFinishing(false);
      setFinishError(cause instanceof Error ? cause.message : "Clôture impossible");
    }
  }

  /* « Annuler cette séance » (27/09/2026) : démarrée par erreur, rien de noté. */
  async function cancel() {
    try {
      setFinishError(undefined);
      await cancelWorkout(workout!.id);
      navigate(paths.home(), { replace: true });
    } catch (cause) {
      setCancelling(false);
      setFinishError(cause instanceof Error ? cause.message : "Annulation impossible");
    }
  }

  return (
    <section className={`workout ${workout.activeRest && !intraRoundRest ? "workout--resting" : ""}`}>
      <header className="workout__header">
        <div className="workout__topline">
          <Link to="/" className="workout__back">‹ Accueil</Link>
          <button
            type="button"
            className="workout__menu"
            aria-label="Actions de la séance"
            onClick={() => setMenuOpen(true)}
          >
            <Ellipsis size={22} strokeWidth={2} aria-hidden="true" />
          </button>
        </div>
        <h1 className="workout__title">
          <SessionName name={name} suffix={` · ${paused ? "En pause" : "En cours"}`} />
        </h1>
        <p className="workout__subtitle">
          Débutée à {formatClock(workout.startedAt)}
          {workout.source === "free" && template && !isOutsideGym(workout) ? " · Séance supplémentaire" : ""}
        </p>
        {isOutsideGym(workout) && (
          <p className="workout__outside-gym">{OUTSIDE_GYM_LABEL} · ne compte pas pour tes charges</p>
        )}
      </header>

      {openPause && (
        <div className="workout-pause" role="status">
          <PauseCircle size={20} strokeWidth={2} aria-hidden="true" />
          <span className="workout-pause__text">
            <strong>En pause depuis {formatClock(openPause.startedAt)}</strong>
            <small>La durée active est suspendue ; rien n'est perdu.</small>
          </span>
          <button
            type="button"
            className="workout-pause__resume"
            disabled={busy}
            onClick={() => void run((current, at) => resumeWorkout(current, at))}
          >
            <Play size={16} strokeWidth={2.4} aria-hidden="true" />
            Reprendre la séance
          </button>
        </div>
      )}

      {restCard && !restCardInBlock && restCard}

      {/* Frise des étapes (M9, lot M.3) : 0 = test, puis chaque exercice. */}
      <WorkoutStepper
        steps={workoutSteps(blocks, numbering, workout.currentBlockId, exerciseById)}
        onSelect={(id) => {
          const target = blocks.find((block) => block.id === id);
          if (!target) return;
          if (!isExpanded(target)) toggleBlock(target);
          requestAnimationFrame(() => document.querySelector(`[data-block-id="${id}"]`)?.scrollIntoView?.({ block: "start", behavior: "smooth" }));
        }}
      />

      {progress.total > 0 && (
        <div className="workout__progress">
          <span className="workout__progress-label">
            {currentNumber !== undefined && progress.completed < progress.total
              ? `Exercice ${Math.min(currentNumber, progress.total)} sur ${progress.total}`
              : `${progress.completed} sur ${progress.total}`}
          </span>
          <div
            className="workout__bar"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={progress.total}
            aria-valuenow={progress.completed}
          >
            <span style={{ width: `${Math.round((progress.completed / progress.total) * 100)}%` }} />
          </div>
          <span className="workout__progress-count">
            {progress.completed}/{progress.total}
          </span>
        </div>
      )}

      {(error || finishError) && (
        <p className="workout__message workout__message--error" onClick={clearError}>
          {error ?? finishError}
        </p>
      )}

      {blocks.length === 0 && isOutsideGym(workout) ? (
        <OutsideGymStartCard workoutId={workout.id} onFilled={reload} />
      ) : blocks.length === 0 ? (
        <div className="workout__empty">
          <h2>Aucun exercice pour le moment</h2>
          <p>Ajoute les exercices au fil de la séance, selon les machines disponibles.</p>
        </div>
      ) : (
        <ol className="workout__blocks">
          {blocks.map((block) => {
            if (block.kind === "note") {
              return <NoteRow key={block.id} block={block} />;
            }

            if (block.kind === "test") {
              return (
                <TestBlockCard
                  key={block.id}
                  block={block}
                  number={numbering[block.id]}
                  expanded={isExpanded(block)}
                  busy={locked}
                  editable
                  onToggle={() => toggleBlock(block)}
                  apply={(action) => run(action)}
                  onFinish={() => void run((current, at) => finishBlock(current, block.id, at))}
                  onSkip={() => void run((current, at) => skipBlock(current, block.id, at))}
                  onUnskip={() => void run((current, at) => unskipBlock(current, block.id, at))}
                  trialStart={
                    block.protocolId === TRACTION_PROTOCOL_ID && bet
                      ? { startKg: bet.aKg, ...(dayWeightKg !== undefined ? { weightKg: dayWeightKg } : {}) }
                      : undefined
                  }
                />
              );
            }

            if (block.kind === "group") {
              return (
                <GroupBlockCard
                  key={block.id}
                  block={block}
                  number={numbering[block.id]}
                  exerciseById={exerciseById}
                  lastByExercise={lastByExercise}
                  expanded={isExpanded(block)}
                  busy={locked}
                  restCard={block.id === currentBlock?.id && restCardInBlock ? restCard : undefined}
                  restBand={block.id === currentBlock?.id ? restBand : undefined}
                  rpeTable={rpeScale?.table}
                  versionById={frames.versionById}
                  onToggle={() => toggleBlock(block)}
                  onOpenMenu={() => setBlockMenu(block)}
                  onUnskip={() => void run((current, at) => unskipBlock(current, block.id, at))}
                  onValidateChild={(roundId, childId, values) =>
                    void run((current, at) =>
                      validateRoundChild(current, block.id, roundId, childId, values, at),
                    )
                  }
                  onEditChild={(roundId, childId, values) =>
                    void run((current, at) =>
                      editRoundChild(current, block.id, roundId, childId, values, at),
                    )
                  }
                  onAddRound={() => void run((current, at) => addRound(current, block.id, at))}
                />
              );
            }

            return (
              <ExerciseBlockCard
                key={block.id}
                block={block}
                number={numbering[block.id]}
                exercise={exerciseById.get(block.exerciseId)}
                lastTime={lastTimeOf(block, lastByExercise, lastByOwnBlock)}
                expanded={isExpanded(block)}
                busy={locked}
                restCard={block.id === currentBlock?.id && restCardInBlock ? restCard : undefined}
                restAfterEntryId={workout.activeRest?.kind === "between_sets" && workout.activeRest.afterBlockId === block.id ? workout.activeRest.afterEntryId : undefined}
                workoutId={workout.id}
                originalName={
                  block.originalExerciseId
                    ? exerciseById.get(block.originalExerciseId)?.name ?? "exercice supprimé"
                    : undefined
                }
                rpeTable={rpeScale?.table}
                frameVersion={block.frameVersionId && !block.outsideFrame ? frames.versionById.get(block.frameVersionId) : undefined}
                /* Pari V6 : le palier de la traction vient du moteur V6, jamais d'une hausse ou d'une stagnation du cadre. */
                insets={block.exerciseId === BET_EXERCISE_ID ? undefined : insetsFor(block.frameVersionId)}
                bet={bet ? betBannerFor(workout, block, bet, betStatus) : undefined}
                onToggle={() => toggleBlock(block)}
                onOpenMenu={() => setBlockMenu(block)}
                onUnskip={() => void run((current, at) => unskipBlock(current, block.id, at))}
                onValidateSeries={(seriesId, values) =>
                  void run((current, at) => validateSeries(current, block.id, seriesId, values, at)).then(() =>
                    /* Première saisie d'un effort en puissance : l'unité est fixée (D17). */
                    values.result ? fixExercisePowerUnit(block.exerciseId, values.result.unit) : undefined,
                  )
                }
                onEndSeries={(seriesId) => void run((current, at) => endSeries(current, block.id, seriesId, at))}
                onEditSeries={(seriesId, values) =>
                  void run((current, at) => editSeries(current, block.id, seriesId, values, at))
                }
                onAddSeries={() => void run((current, at) => addSeries(current, block.id, at))}
                onRemoveSeries={(seriesId) => void run((current, at) => removeSeries(current, block.id, seriesId, at))}
                onFinishBlock={() => void run((current, at) => finishBlock(current, block.id, at))}
                onValidateStep={(stepId, values) =>
                  void run((current, at) => validateStep(current, block.id, stepId, values, at))
                }
                onUpdateStep={(stepId, settings) =>
                  void run((current, at) => updateStep(current, block.id, stepId, settings, at))
                }
                onEditStep={(stepId, values) =>
                  void run((current, at) => editStep(current, block.id, stepId, values, at))
                }
                onAddStep={() => void run((current, at) => addStep(current, block.id, at))}
                onValidateSimple={(values) =>
                  void run((current, at) => validateSimpleMeasurement(current, block.id, values, at))
                }
                onEditSimple={(values) =>
                  void run((current, at) => editSimpleMeasurement(current, block.id, values, at))
                }
                lastComparableStep={(settings) =>
                  findLastComparableStep(block.exerciseId, settings, completedWorkouts, workout.id)
                }
              />
            );
          })}
        </ol>
      )}

      <button type="button" className="workout__add" onClick={() => setAdding(true)} disabled={locked}>
        <Plus size={18} strokeWidth={2.2} aria-hidden="true" />
        Ajouter un exercice
      </button>

      {hasAdded && (
        <p className="workout-notice">
          <Info size={18} strokeWidth={2} aria-hidden="true" />
          <span>
            {template
              ? `Les exercices ajoutés pendant la séance n'apparaissent pas au modèle ${template.name}. Ils sont enregistrés uniquement dans cette séance.`
              : "Les exercices ajoutés sont enregistrés dans cette séance ; aucun modèle n'est modifié."}
          </span>
        </p>
      )}

      <button type="button" className="workout__finish" onClick={() => setFinishing(true)}>
        Terminer la séance
      </button>

      {/* Un seul chrono (15/10/2026) : plus de barre basse pour le repos entre séries, qui est au-dessus de la série suivante. */}
      {workout.activeRest && !intraRoundRest && workout.activeRest.kind !== "between_sets" && (
        <RestBar
          rest={workout.activeRest}
          now={nowIso}
          busy={busy}
          paused={paused}
          onSkip={() => void run((current, at) => skipRest(current, at))}
        />
      )}

      {blockMenu && (
        <BottomSheet
          title={
            blockMenu.kind === "exercise"
              ? exerciseById.get(blockMenu.exerciseId)?.name ?? "Exercice"
              : blockMenu.name?.trim() || "Groupe"
          }
          message={
            blockMenu.kind === "exercise"
              ? "Sauter n'est ni destructeur ni irréversible ; remplacer garde les consignes prévues."
              : "Remplacer un exercice vaut pour le tour courant et les suivants, jamais pour un tour terminé."
          }
          actions={[
            ...(blockMenu.kind === "exercise"
              ? [
                  {
                    label: blockMenu.originalExerciseId
                      ? "Changer le remplacement"
                      : "Remplacer l'exercice",
                    hint: hasCompletedEntries(blockMenu)
                      ? "Non disponible : un exercice commencé ne se remplace plus, ajoutez-en un à la place"
                      : "Les consignes prévues sont conservées",
                    disabled: hasCompletedEntries(blockMenu),
                    onSelect: () => {
                      const target = blockMenu;
                      setBlockMenu(undefined);
                      setSubstitution({ block: target });
                    },
                  },
                  {
                    label: "Voir la fiche",
                    onSelect: () => navigate(`/exercises/${blockMenu.exerciseId}`, { state: { from: paths.workoutLive() } }),
                  },
                ]
              : [...blockMenu.children]
                  .sort((a, b) => a.position - b.position)
                  .map((child, index) => ({
                    label: `Remplacer ${numbering[blockMenu.id] ?? ""}${String.fromCharCode(97 + index)} ${
                      exerciseById.get(child.exerciseId)?.name ?? "Exercice"
                    }`,
                    hint: "À partir du tour courant",
                    onSelect: () => {
                      const target = blockMenu;
                      setBlockMenu(undefined);
                      setSubstitution({ block: target, groupChildId: child.id });
                    },
                  }))),
            {
              label: blockMenu.kind === "exercise" ? "Sauter l'exercice" : "Sauter le groupe",
              hint: "Reste visible, sort du compteur ; annulable jusqu'à la clôture",
              onSelect: () => {
                const target = blockMenu;
                setBlockMenu(undefined);
                void run((current, at) => skipBlock(current, target.id, at));
              },
            },
            {
              label: "Retirer ce bloc",
              hint: "Bloc non utilisé : supprimé de la séance",
              tone: "danger" as const,
              onSelect: () => {
                const target = blockMenu;
                setBlockMenu(undefined);
                setDiscarding(target);
              },
            },
          ]}
          onDismiss={() => setBlockMenu(undefined)}
        />
      )}

      {discarding && (
        <BottomSheet
          title="Retirer ce bloc ?"
          message="Il est supprimé de la séance, avec ce qui y a été validé par erreur. Il ne compte ni dans la durée, ni dans les records."
          actions={[
            {
              label: "Retirer ce bloc",
              tone: "danger",
              hint: "Les autres blocs ne changent pas",
              onSelect: () => {
                const target = discarding;
                setDiscarding(undefined);
                void run((current, at) => discardBlock(current, target.id, at));
              },
            },
          ]}
          onDismiss={() => setDiscarding(undefined)}
        />
      )}

      {substitution &&
        (() => {
          const { current, original } = substitutionTarget(substitution);
          const alternatives = current
            ? listExerciseAlternatives(current, [...exerciseById.values()])
            : [];
          const applyReplacement = (replacement: Exercise) => {
            const target = substitution;
            const frameVersionId = frames.versionIdByExercise.get(replacement.id);
            setSubstitution(undefined);
            void run((now, at) =>
              withPracticeLocks(
                target.groupChildId
                  ? substituteGroupChild(now, target.block.id, target.groupChildId, replacement, at, frameVersionId)
                  : substituteExercise(now, target.block.id, replacement, at, frameVersionId),
                exerciseById,
              ),
            );
          };

          return (
            <BottomSheet
              title={`Remplacer ${current?.name ?? "l'exercice"}`}
              message="Les consignes prévues sont conservées ; Dernière fois et Conseillé viendront du nouvel exercice."
              actions={[
                ...alternatives.map((alternative) => ({
                  label: alternative.name,
                  hint: `${alternative.equipment ?? ""} · ${alternative.location} · ${describeHistory(alternative.id)}`,
                  onSelect: () => applyReplacement(alternative),
                })),
                {
                  label: "Choisir dans la bibliothèque",
                  hint: original?.category === "Musculation" ? `Préfiltrée sur la zone ${original.zone}` : "Bibliothèque complète",
                  tone: "primary" as const,
                  onSelect: () => openLibraryForSubstitution(substitution.block, substitution.groupChildId, original),
                },
                ...(original && current && original.id !== current.id
                  ? [
                      {
                        label: `Revenir à ${original.name}`,
                        hint: "Sans réécrire ce qui est déjà fait",
                        onSelect: () => applyReplacement(original),
                      },
                    ]
                  : []),
              ]}
              onDismiss={() => setSubstitution(undefined)}
            />
          );
        })()}

      {menuOpen && (
        <BottomSheet
          title={name}
          message={paused ? "Séance en pause" : "Séance en cours"}
          actions={[
            paused
              ? {
                  label: "Reprendre la séance",
                  hint: "La durée active repart de maintenant",
                  tone: "primary",
                  onSelect: () => {
                    setMenuOpen(false);
                    void run((current, at) => resumeWorkout(current, at));
                  },
                }
              : {
                  label: "Mettre en pause",
                  hint: "Suspend la durée active ; un repos en cours continue mais ne comptera pas dans le repos moyen",
                  onSelect: () => {
                    setMenuOpen(false);
                    void run((current, at) => pauseWorkout(current, at));
                  },
                },
            {
              label: "Terminer la séance",
              hint: "Les exercices restants seront « non réalisés »",
              onSelect: () => {
                setMenuOpen(false);
                setFinishing(true);
              },
            },
            ...(isUntouchedWorkout(workout)
              ? [
                  {
                    label: "Annuler cette séance",
                    hint: "Démarrée par erreur : rien n'est noté, elle redevient « À venir »",
                    tone: "danger" as const,
                    onSelect: () => {
                      setMenuOpen(false);
                      setCancelling(true);
                    },
                  },
                ]
              : []),
          ]}
          dismissLabel="Fermer"
          onDismiss={() => setMenuOpen(false)}
        />
      )}

      {adding && (
        <BottomSheet
          title="Ajouter un exercice"
          message="Il rejoint cette séance seulement ; le modèle n'est pas modifié."
          actions={[
            {
              label: "Choisir dans la bibliothèque",
              hint: "Ajouter un ou plusieurs exercices",
              tone: "primary",
              onSelect: openLibrary,
            },
            {
              label: "Créer un exercice rapide",
              hint: "Nom, zone, mouvement, équipement, type de mesure — il rejoint la bibliothèque",
              onSelect: () => {
                setAdding(false);
                navigate(paths.quickExercise());
              },
            },
          ]}
          onDismiss={() => setAdding(false)}
        />
      )}

      {cancelling && (
        <BottomSheet
          title={`Annuler ${name} ?`}
          message={
            workout.plannedSessionId
              ? "Rien n'est noté dans cette séance. Elle disparaît et la séance prévue redevient « À venir », tests compris."
              : "Rien n'est noté dans cette séance. Elle disparaît, sans trace dans l'historique."
          }
          actions={[
            {
              label: "Annuler la séance",
              tone: "danger",
              onSelect: () => void cancel(),
            },
          ]}
          dismissLabel="Continuer la séance"
          onDismiss={() => setCancelling(false)}
        />
      )}

      {finishing && (
        <BottomSheet
          title={`Terminer ${name} ?`}
          message="Vous pourrez encore noter votre ressenti et corriger une série avant d'enregistrer. La séance ne pourra pas reprendre."
          actions={[
            {
              label: "Terminer la séance",
              tone: "primary",
              onSelect: () => void finish(),
            },
          ]}
          dismissLabel="Continuer la séance"
          onDismiss={() => setFinishing(false)}
        >
          <ul className="workout-finish__counts">
            <li>
              <CheckCircle2 size={20} strokeWidth={2} aria-hidden="true" />
              {plural(counts.performed, "exercice réalisé", "exercices réalisés")}
            </li>
            <li>
              <MinusCircle size={20} strokeWidth={2} aria-hidden="true" />
              {plural(counts.skipped, "exercice sauté", "exercices sautés")}
            </li>
            <li>
              <Circle size={20} strokeWidth={2} aria-hidden="true" />
              {plural(counts.notPerformed, "exercice non réalisé", "exercices non réalisés")}
            </li>
          </ul>
          <p className="workout-notice">
            <Info size={18} strokeWidth={2} aria-hidden="true" />
            <span>
              Les exercices non réalisés resteront enregistrés comme « non réalisés » dans cette
              séance.
              {template
                ? ` Le modèle ${template.name} n'est pas modifié : il sera proposé tel quel lors d'une prochaine séance.`
                : ""}
            </span>
          </p>
        </BottomSheet>
      )}
    </section>
  );
}

function plural(count: number, singular: string, pluralForm: string): string {
  return `${count} ${count <= 1 ? singular : pluralForm}`;
}

/**
 * Les trois statuts tels que la clôture les fixera (§14) : une brique
 * commencée compte déjà comme réalisée, avec ses données.
 */
function countBlockStatuses(blocks: PerformedBlock[]) {
  const counts = { performed: 0, skipped: 0, notPerformed: 0 };

  for (const block of blocks) {
    if (block.kind === "note") continue;

    if (block.status === "skipped") counts.skipped += 1;
    else if (block.status === "performed" || hasCompletedEntries(block)) counts.performed += 1;
    else counts.notPerformed += 1;
  }

  return counts;
}

function NoteRow({ block }: { block: PerformedNoteBlock }) {
  return (
    <li className="wblock wblock--note">
      <div className="wblock__head wblock__head--static">
        <span className="wblock__body">
          <span className="wblock__name">{block.title?.trim() || "Note"}</span>
          <span className="wblock__meta wblock__meta--wrap">{block.text}</span>
        </span>
      </div>
    </li>
  );
}
