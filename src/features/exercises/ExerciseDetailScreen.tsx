import { useEffect, useMemo, useState } from "react";
import { Link, useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { paths } from "../../app/paths";
import { ArrowDown, ArrowUp, BarChart3, ChevronRight, Dumbbell, Ellipsis, TriangleAlert, Trophy } from "lucide-react";
import { CartesianGrid, LabelList, Line, LineChart, ResponsiveContainer, XAxis, YAxis } from "recharts";
import type { Exercise, ExerciseClearanceStatus, PerformedSeries, StrengthFrameVersion, WorkoutSession } from "../../domain";
import { getActiveExercises, getExercise, saveExercise } from "../../db/repositories/exerciseRepository";
import { CLEARANCE_HINTS, CLEARANCE_LABELS, LOCKED_LABELS, clearanceStatusOf, practiceLockOf } from "../../domain/rules/exerciseClearanceRules";
import { getCompletedWorkouts } from "../../db/repositories/workoutRepository";
import { getStrengthFrameByExercise, getStrengthFrameVersions } from "../../db/repositories/strengthRepository";
import { getProgressionTracks } from "../perspectives/trackStore";
import { formatFr } from "../../domain/rules/dateFr";
import { formatClassification } from "../../domain/rules/exerciseRules";
import { loadSemanticsOf } from "../../domain/rules/loadSemanticsRules";
import { BottomSheet } from "../../components/ui/BottomSheet";
import { findLastPerformances } from "../workout/lastPerformance";
import {
  buildExercisePerformanceHistory,
  buildExercisePerformanceSummary,
  getDefaultPerformanceMetric,
  getPerformanceMetricValue,
  type ExercisePerformanceEntry,
} from "./exercisePerformance";
import {
  bestSeriesOf,
  cardioRowsOf,
  chartSpecOf,
  headerTagsOf,
  nextSessionOf,
  sentencesOf,
  sessionRowsOf,
} from "./exerciseSheet";
import { FrameSection } from "../strength/FrameSection";
import { ExerciseDemonstration } from "./ExerciseDemonstration";
import "./ExerciseDetailScreen.css";
import { progressionWorkouts } from "../../domain/rules/workoutKindRules";

/**
 * Fiche exercice (refonte du 26/09/2026, maquette validée) : en-tête,
 * image réduite, trois onglets — Progression (par défaut), Comment faire,
 * Alternatives — et un menu ⋯ : Modifier l'exercice, Réglages de
 * progression (le cadre complet : version, jalons, archiver).
 */

type LoadState =
  | { status: "loading" }
  | {
      status: "success";
      exercise: Exercise;
      allExercises: Exercise[];
      performanceHistory: ExercisePerformanceEntry[];
      /** Séances terminées : réglages de progression, cardio, dernière séance. */
      completedWorkouts: WorkoutSession[];
      /** Version active du cadre, s'il y en a une. */
      frameVersion: StrengthFrameVersion | undefined;
      /** Séries de la dernière séance de l'exercice, pour la charge conseillée. */
      lastSeries: PerformedSeries[] | undefined;
      /** Hausse suspendue (perspectives) : la carte « Prochaine séance » ne recommande rien. */
      suspension: { from: string; reason: string } | undefined;
      /** Perspectives au 31 mars de l'exercice, une par séance où il figure (lot P3). */
      perspectives: Array<{ id: string; session: string }>;
    }
  | { status: "not-found" }
  | { status: "error"; message: string };

const TABS = [
  { key: "progression", label: "Progression" },
  { key: "comment", label: "Comment faire" },
  { key: "alternatives", label: "Alternatives" },
] as const;

const chartNumber = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 });

/** Cardio par paliers ou mesure simple (tapis, vélo, rameur…) : durée, vitesse, pente, FC. */
function isCardioByCourse(exercise: Exercise): boolean {
  return exercise.mode === "steps" || (exercise.category === "Cardio" && exercise.measurementType !== "duration_power");
}

export function ExerciseDetailScreen() {
  const navigate = useNavigate();
  const { exerciseId } = useParams<{ exerciseId: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const location = useLocation();

  const selectionMode = searchParams.get("mode") === "select";

  /* Retour vers la liste telle qu'on l'a quittée (filtres, recherche, tri). */
  const cameFrom = (location.state as { from?: string } | null)?.from;
  const exercisesBackTarget = cameFrom ?? (selectionMode ? `/exercises?${searchParams.toString()}` : "/exercises");
  /* Venue d'ailleurs que la bibliothèque (une séance, un objectif) : « Retour ». */
  const backLabel = cameFrom && !cameFrom.startsWith("/exercises") ? "← Retour" : "← Exercices";

  const [state, setState] = useState<LoadState>({ status: "loading" });
  const [menuOpen, setMenuOpen] = useState(false);
  const [showAllSessions, setShowAllSessions] = useState(false);
  /* Lot L2 : choix du statut de pratique, puis confirmation. */
  const [clearanceOpen, setClearanceOpen] = useState(false);
  const [clearanceChoice, setClearanceChoice] = useState<ExerciseClearanceStatus | undefined>(undefined);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      if (!exerciseId) {
        setState({ status: "not-found" });
        return;
      }

      try {
        const [exercise, allExercises, workouts, frame, tracks] = await Promise.all([
          getExercise(exerciseId),
          getActiveExercises(),
          getCompletedWorkouts(),
          getStrengthFrameByExercise(exerciseId),
          getProgressionTracks(),
        ]);
        const versions = frame ? await getStrengthFrameVersions(frame.id) : [];

        if (cancelled) return;

        if (!exercise || exercise.status !== "active") {
          setState({ status: "not-found" });
          return;
        }

        const active = versions.find((version) => version.id === frame?.activeVersionId && version.status === "active");

        setState({
          status: "success",
          exercise,
          allExercises,
          /* Hors Fitness Park : ni dans les dernières séances, ni dans la meilleure série, ni dans la courbe. */
          performanceHistory: buildExercisePerformanceHistory(exercise, progressionWorkouts(workouts)),
          completedWorkouts: workouts,
          frameVersion: active,
          lastSeries: findLastPerformances(workouts).get(exercise.id)?.allSeries,
          suspension: tracks.find((track) => track.exerciseId === exercise.id && track.suspension && !track.closedAt)?.suspension,
          perspectives: tracks.filter((track) => track.exerciseId === exercise.id && !track.closedAt).map((track) => ({ id: track.id, session: track.session })),
        });
      } catch (error) {
        if (!cancelled) {
          setState({
            status: "error",
            message: error instanceof Error ? error.message : "Impossible de charger l'exercice.",
          });
        }
      }
    }

    void load();

    return () => {
      cancelled = true;
    };
  }, [exerciseId]);

  const alternatives = useMemo(() => {
    if (state.status !== "success") return [];

    const pinnedIds = new Set(state.exercise.pinnedAlternativeExerciseIds ?? []);

    const pinned = state.allExercises
      .filter((candidate) => candidate.id !== state.exercise.id && pinnedIds.has(candidate.id))
      .sort((a, b) => a.name.localeCompare(b.name, "fr"));

    const automatic = state.allExercises
      .filter(
        (candidate) =>
          candidate.id !== state.exercise.id &&
          !pinnedIds.has(candidate.id) &&
          state.exercise.category === "Musculation" &&
          candidate.category === "Musculation" &&
          candidate.zone === state.exercise.zone &&
          candidate.movement === state.exercise.movement &&
          candidate.equipment !== state.exercise.equipment,
      )
      .sort((a, b) => a.name.localeCompare(b.name, "fr"));

    return [...pinned, ...automatic];
  }, [state]);

  if (state.status === "loading") {
    return (
      <section className="exercise-detail">
        <p>Chargement de l'exercice...</p>
      </section>
    );
  }

  if (state.status === "error" || state.status === "not-found") {
    return (
      <section className="exercise-detail">
        <button type="button" className="exercise-detail__back" onClick={() => navigate(exercisesBackTarget)}>
          {backLabel}
        </button>
        <h1>{state.status === "error" ? "Erreur" : "Exercice introuvable"}</h1>
        {state.status === "error" && <p>{state.message}</p>}
      </section>
    );
  }

  const { exercise, performanceHistory, completedWorkouts, frameVersion, lastSeries, suspension, perspectives } = state;
  const tab = TABS.find((item) => item.key === searchParams.get("onglet"))?.key ?? "progression";
  const clearance = clearanceStatusOf(exercise);

  async function applyClearance(status: ExerciseClearanceStatus) {
    const now = new Date().toISOString();
    const updated: Exercise = { ...exercise, clearance: { status, since: now }, updatedAt: now };
    await saveExercise(updated);
    setState((current) => (current.status === "success" ? { ...current, exercise: updated } : current));
  }
  const settingsOpen = searchParams.get("vue") === "reglages";

  function setParam(key: string, value: string | undefined) {
    setSearchParams(
      (params) => {
        const next = new URLSearchParams(params);
        if (value === undefined) next.delete(key);
        else next.set(key, value);
        return next;
      },
      { replace: key === "onglet", state: location.state },
    );
  }

  const header = (
    <>
      <button
        type="button"
        className="exercise-detail__back"
        onClick={() => (settingsOpen ? setParam("vue", undefined) : navigate(exercisesBackTarget))}
      >
        {settingsOpen ? "← Fiche" : backLabel}
      </button>
      <header className="exercise-detail__header">
        <div className="exercise-detail__title-row">
          <h1>{exercise.name}</h1>
          {!settingsOpen && (
            <button type="button" className="exercise-detail__more" aria-label="Autres actions" onClick={() => setMenuOpen(true)}>
              <Ellipsis size={20} strokeWidth={2.2} aria-hidden="true" />
            </button>
          )}
        </div>
        <div className="exercise-detail__tags">
          {headerTagsOf(exercise).map((tag) => (
            <span key={tag}>{tag}</span>
          ))}
          {clearance !== "valide" && <span className={`exercise-detail__clearance exercise-detail__clearance--${clearance}`}>{CLEARANCE_LABELS[clearance]}</span>}
        </div>
      </header>
    </>
  );

  /* ⋯ > Réglages de progression : le cadre complet (version, jalons, archiver). */
  if (settingsOpen) {
    return (
      <section className="exercise-detail">
        {header}
        {formatClassification(exercise) && (
          <p className="exercise-detail__classification">
            Classification de progression : <strong>{formatClassification(exercise)}</strong>
          </p>
        )}
        <FrameSection exercise={exercise} completedWorkouts={completedWorkouts} />
      </section>
    );
  }

  const cardio = isCardioByCourse(exercise);
  const cardioRows = cardio ? cardioRowsOf(exercise, completedWorkouts) : [];
  /* Lot L2 : un exercice « À valider » ou « Suspendu » ne recommande rien, comme une progression suspendue. */
  const lock = practiceLockOf(exercise);
  const effectiveSuspension = suspension ?? (lock ? { from: exercise.clearance!.since.slice(0, 10), reason: LOCKED_LABELS[lock] } : undefined);
  const next = cardio ? undefined : nextSessionOf(exercise, frameVersion, lastSeries, effectiveSuspension);
  const rows = sessionRowsOf(performanceHistory);
  const metric = getDefaultPerformanceMetric(exercise);
  const summary = metric ? buildExercisePerformanceSummary(performanceHistory, metric, loadSemanticsOf(exercise)) : undefined;
  const chart = metric ? chartSpecOf(exercise, metric) : undefined;
  const chartData = metric
    ? performanceHistory
        .flatMap((entry) => {
          const value = getPerformanceMetricValue(entry, metric);
          return value === undefined ? [] : [{ date: entry.date, label: formatFr(entry.date, "dd/MM"), value }];
        })
        .sort((a, b) => a.date.localeCompare(b.date))
    : [];
  const best = summary ? bestSeriesOf(summary) : undefined;
  const sessionCount = cardio ? cardioRows.length : rows.length;
  const techniquePoints = sentencesOf(exercise.technique);
  const advicePoints = sentencesOf(exercise.advice);

  return (
    <section className="exercise-detail">
      {header}

      <section className="exercise-detail__media">
        <ExerciseDemonstration exercise={exercise} />
      </section>

      <div className="exercise-detail__tabs" role="tablist" aria-label="Rubriques de la fiche">
        {TABS.map((item) => (
          <button
            key={item.key}
            type="button"
            role="tab"
            aria-selected={tab === item.key}
            className={`exercise-detail__tab${tab === item.key ? " exercise-detail__tab--active" : ""}`}
            onClick={() => setParam("onglet", item.key === "progression" ? undefined : item.key)}
          >
            {item.label}
          </button>
        ))}
      </div>

      {tab === "progression" && (
        <div className="exercise-detail__panel">
          {next && (
            <article className="exercise-detail__card">
              <h2>Prochaine séance</h2>
              <div className="exercise-detail__next">
                <span className="exercise-detail__next-icon" aria-hidden="true">
                  <Dumbbell size={22} strokeWidth={2} />
                </span>
                <div>
                  <strong>{next.headline}</strong>
                  {next.details && <p>{next.details}</p>}
                </div>
              </div>
              {next.rule && (
                <p className="exercise-detail__rule">
                  {frameVersion?.progressionType === "assistance_decroissante" ? (
                    <ArrowDown size={18} strokeWidth={2.2} aria-hidden="true" />
                  ) : (
                    <ArrowUp size={18} strokeWidth={2.2} aria-hidden="true" />
                  )}
                  <span>{next.rule}</span>
                </p>
              )}
            </article>
          )}

          {perspectives.length > 0 && (
            <article className="exercise-detail__card">
              <h2>Perspectives au 31 mars</h2>
              <p className="exercise-detail__perspectives">
                {perspectives.map((item) => (
                  <Link key={item.id} to={paths.perspective(item.id)}>
                    Muscu {item.session} ›
                  </Link>
                ))}
              </p>
            </article>
          )}

          <article className="exercise-detail__card">
            <div className="exercise-detail__card-heading">
              <h2>Dernières séances</h2>
              {sessionCount > 3 && (
                <button
                  type="button"
                  className="exercise-detail__chevron"
                  aria-label="Toutes les séances"
                  onClick={() => setShowAllSessions((value) => !value)}
                >
                  <ChevronRight size={18} strokeWidth={2.2} aria-hidden="true" />
                </button>
              )}
            </div>
            {sessionCount === 0 ? (
              <div className="exercise-detail__empty">
                <BarChart3 size={34} strokeWidth={2} aria-hidden="true" />
                <strong>Pas encore de séance</strong>
                <p>La première séance posera ta référence et affichera ici ta progression.</p>
              </div>
            ) : cardio ? (
              <ul className="exercise-detail__sessions">
                {(showAllSessions ? cardioRows : cardioRows.slice(0, 3)).map((row) => (
                  <li key={row.workoutId}>
                    <span className="exercise-detail__sessions-date">{row.date}</span>
                    <strong className="exercise-detail__sessions-main">{row.duration}</strong>
                    <span className="exercise-detail__sessions-detail">
                      {[row.speed, row.incline, row.bpm].filter((value) => value && value !== "—").join(" · ") || "—"}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              /* Deux lignes par séance (correctif du 26/09/2026) : 6 séries ne débordent plus de l'écran. */
              <ul className="exercise-detail__sessions">
                {(showAllSessions ? rows : rows.slice(0, 3)).map((row) => (
                  <li key={row.workoutId}>
                    <span className="exercise-detail__sessions-date">{row.date}</span>
                    <strong className="exercise-detail__sessions-main">{row.load || row.reps}</strong>
                    <span className="exercise-detail__sessions-detail">
                      {[row.load ? row.reps : "", row.rpe].filter((value) => value && value !== "—").join(" · ") || "—"}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {sessionCount > 3 && (
              <button type="button" className="exercise-detail__link" onClick={() => setShowAllSessions((value) => !value)}>
                {showAllSessions ? "Voir moins" : "Voir toutes les séances"}
              </button>
            )}
          </article>

          {!cardio && chart && chartData.length > 0 && (
            <article className="exercise-detail__card">
              <div className="exercise-detail__card-heading">
                <h2>{chart.title}</h2>
                <small className="exercise-detail__better">
                  <ArrowUp size={14} strokeWidth={2.4} aria-hidden="true" />
                  {chart.better}
                </small>
              </div>
              <div className="exercise-detail__chart">
                <ResponsiveContainer width="100%" height={180}>
                  <LineChart data={chartData} margin={{ top: 22, right: 18, bottom: 4, left: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} />
                    <XAxis dataKey="label" tickLine={false} axisLine={false} />
                    {/* Assistance : axe inversé, la courbe monte quand l'aide baisse. */}
                    <YAxis tickLine={false} axisLine={false} width={34} reversed={chart.reversed} domain={["auto", "auto"]} />
                    <Line type="monotone" dataKey="value" stroke="currentColor" strokeWidth={2} dot={{ r: 4 }} isAnimationActive={false}>
                      <LabelList
                        dataKey="value"
                        position="top"
                        formatter={(value: unknown) => `${chartNumber.format(Number(value))}${chart.unit ? ` ${chart.unit}` : ""}`}
                      />
                    </Line>
                  </LineChart>
                </ResponsiveContainer>
              </div>
              {best && (
                <p className="exercise-detail__best">
                  <Trophy size={20} strokeWidth={2} aria-hidden="true" />
                  <span>
                    <small>Meilleure série</small>
                    <strong>{best.text}</strong>
                  </span>
                  <small>{best.date}</small>
                </p>
              )}
            </article>
          )}
        </div>
      )}

      {tab === "comment" && (
        <div className="exercise-detail__panel">
          {techniquePoints.length > 0 && (
            <article className="exercise-detail__card">
              <h2>Technique</h2>
              <ol className="exercise-detail__steps">
                {techniquePoints.map((point) => (
                  <li key={point}>{point}</li>
                ))}
              </ol>
            </article>
          )}
          {advicePoints.length > 0 && (
            <article className="exercise-detail__card exercise-detail__card--warning">
              <h2>
                <TriangleAlert size={18} strokeWidth={2.2} aria-hidden="true" />
                Conseils / À éviter
              </h2>
              <ul>
                {advicePoints.map((point) => (
                  <li key={point}>{point}</li>
                ))}
              </ul>
            </article>
          )}
          {exercise.muscles && exercise.muscles.length > 0 && (
            <article className="exercise-detail__card">
              <h2>Muscles sollicités</h2>
              <div className="exercise-detail__chips">
                {exercise.muscles.map((muscle) => (
                  <span key={muscle}>{muscle}</span>
                ))}
              </div>
            </article>
          )}
          {techniquePoints.length === 0 && advicePoints.length === 0 && !exercise.muscles?.length && (
            <p className="exercise-detail__muted">Pas encore de consignes pour cet exercice.</p>
          )}
        </div>
      )}

      {tab === "alternatives" && (
        <div className="exercise-detail__panel">
          {alternatives.length === 0 ? (
            <p className="exercise-detail__muted">Aucune alternative pour cet exercice.</p>
          ) : (
            <div className="exercise-detail__alternatives">
              {alternatives.map((alternative) => (
                <button
                  key={alternative.id}
                  type="button"
                  className="exercise-detail__alternative"
                  onClick={() =>
                    navigate(
                      {
                        pathname: `/exercises/${alternative.id}`,
                        search: selectionMode ? searchParams.toString() : "",
                      },
                      /* La fiche de l'alternative revient elle aussi à la liste d'origine. */
                      { state: location.state },
                    )
                  }
                >
                  <span>
                    <strong>{alternative.name}</strong>
                    <small>
                      {alternative.category === "Musculation" || alternative.category === "Cardio"
                        ? `${alternative.equipment} · ${alternative.location}`
                        : `${alternative.category} · ${alternative.location}`}
                    </small>
                  </span>
                  <span aria-hidden="true">›</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {menuOpen && (
        <BottomSheet
          title={exercise.name}
          onDismiss={() => setMenuOpen(false)}
          actions={[
            { label: "Modifier l'exercice", onSelect: () => navigate(`/exercises/${exercise.id}/edit`) },
            {
              label: "Statut de pratique",
              hint: `Actuellement : ${CLEARANCE_LABELS[clearance]}`,
              onSelect: () => {
                setMenuOpen(false);
                setClearanceOpen(true);
              },
            },
            {
              label: "Réglages de progression",
              onSelect: () => {
                setMenuOpen(false);
                setParam("vue", "reglages");
              },
            },
          ]}
        />
      )}

      {clearanceOpen && (
        <BottomSheet
          title="Statut de pratique"
          message={`${exercise.name} — actuellement « ${CLEARANCE_LABELS[clearance]} ».`}
          onDismiss={() => setClearanceOpen(false)}
          actions={(["valide", "a_valider", "suspendu"] as const).map((status) => ({
            label: CLEARANCE_LABELS[status],
            hint: status === clearance ? `Statut actuel. ${CLEARANCE_HINTS[status]}` : CLEARANCE_HINTS[status],
            disabled: status === clearance,
            onSelect: () => {
              setClearanceOpen(false);
              setClearanceChoice(status);
            },
          }))}
        />
      )}

      {clearanceChoice && (
        <BottomSheet
          title={`Passer en « ${CLEARANCE_LABELS[clearanceChoice]} » ?`}
          message={
            clearanceChoice === "valide"
              ? "À confirmer seulement après l'avis du professionnel de santé. L'exercice redevient exécutable dans les prochaines séances."
              : "L'exercice sera sauté et verrouillé dans les prochaines séances. Les séances déjà faites ne changent pas."
          }
          onDismiss={() => setClearanceChoice(undefined)}
          actions={[
            {
              label: "Confirmer",
              tone: "primary",
              onSelect: () => {
                const status = clearanceChoice;
                setClearanceChoice(undefined);
                void applyClearance(status);
              },
            },
          ]}
        />
      )}
    </section>
  );
}
