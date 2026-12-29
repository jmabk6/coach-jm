// @vitest-environment jsdom
import "fake-indexeddb/auto";

import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "../../db/database";
import type { Exercise, PerformedExerciseBlock, WorkoutSession } from "../../domain";
import { resumeSeedsForTests, runSeeds } from "../seed/runSeeds";
import { WorkoutScreen } from "./WorkoutScreen";

/**
 * Écran de séance (15/10/2026) : « Série terminée · Démarrer le repos »,
 * saisie pendant le repos, « Enregistrer » sans remise à zéro, un seul
 * chrono placé sous la série terminée et au-dessus de la suivante, sans
 * `Passer` ni « Démarrer la série suivante » (22/10/2026 : −30 s / +30 s
 * seulement, pas de repos réel), saisie retrouvée après un rechargement,
 * dernière série.
 *
 * Délai de 20 s par test (22/10/2026) : deux rendus complets de l'écran de
 * séance et des attentes de 5 s ; sous la charge de la suite complète, le
 * délai par défaut de 5 s était dépassé (échecs intermittents « Test timed
 * out »), sans lien avec le parcours lui-même.
 */

const T0 = new Date(Date.now() - 60_000).toISOString();

async function exercises(): Promise<Exercise[]> {
  const all = (await db.exercises.toArray()) as Exercise[];
  return all.filter((exercise) => exercise.measurementType === "load_reps" && exercise.status === "active").slice(0, 2);
}

function block(id: string, exerciseId: string, position: number, sets: number): PerformedExerciseBlock {
  return {
    id, kind: "exercise", position, addedDuringWorkout: false, exerciseId, status: position === 0 ? "not_performed" : "not_performed",
    snapshotInstructions: { shape: "reps", sets, reps: { min: 8, max: 10 }, restBetweenSetsSec: 120 },
    series: Array.from({ length: sets }, (_, index) => ({
      id: `${id}-s${index + 1}`, position: index, status: position === 0 && index === 0 ? ("active" as const) : ("upcoming" as const),
    })),
  };
}

async function seedWorkout(sets = 3): Promise<WorkoutSession> {
  const [first, second] = await exercises();
  const workout: WorkoutSession = {
    id: "w-repos", source: "free", status: "in_progress", date: T0.slice(0, 10), startedAt: T0, lastActionAt: T0, lastSeenAt: new Date().toISOString(),
    activeDurationSec: 0, blocks: [block("a", first!.id, 0, sets), block("b", second!.id, 1, 2)], currentBlockId: "a", currentEntryId: "a-s1",
    createdAt: T0, updatedAt: T0,
  };
  await db.workouts.put(workout);
  return workout;
}

const stored = async () => (await db.workouts.get("w-repos")) as WorkoutSession;
const seriesOf = (w: WorkoutSession, blockId: string, index: number) => (w.blocks.find((item) => item.id === blockId) as PerformedExerciseBlock).series![index]!;

function renderLive() {
  return render(
    <MemoryRouter initialEntries={["/seance-en-cours"]}>
      <Routes>
        <Route path="/seance-en-cours" element={<WorkoutScreen />} />
      </Routes>
    </MemoryRouter>,
  );
}

/** Le chrono et ses voisins dans la liste des séries. */
function restSlot() {
  const slots = document.querySelectorAll(".wseries__rest-slot");
  expect(slots).toHaveLength(1);
  return slots[0] as HTMLElement;
}

beforeEach(async () => {
  await db.delete();
  await db.open();
  resumeSeedsForTests();
  await runSeeds();
  localStorage.clear();
});

afterEach(async () => {
  cleanup();
  await new Promise((resolve) => setTimeout(resolve, 50));
  db.close();
  await db.delete();
});

describe("repos depuis la fin de série, à l'écran", () => {
  it("série terminée → chrono sous la saisie et au-dessus de la série 2 ; enregistrement sans remise à zéro ; un seul chrono, −30 s / +30 s seulement ; la série suivante clôt le repos, sans repos réel affiché", async () => {
    await seedWorkout();
    renderLive();

    fireEvent.click(await screen.findByRole("button", { name: /Série terminée/ }, { timeout: 5000 }));
    const save = await screen.findByRole("button", { name: "Enregistrer la série 1" }, { timeout: 5000 });
    const restBefore = (await stored()).activeRest!;
    expect(restBefore).toMatchObject({ fromSeriesEnd: true, plannedDurationSec: 120, afterEntryId: "a-s1" });
    expect(seriesOf(await stored(), "a", 0).endedAt).toBe(restBefore.startedAt);

    /* Préremplissage : la cible du programme (10 répétitions) ; le ressenti jamais. */
    expect((screen.getByLabelText("Reps") as HTMLInputElement).value).toBe("10");
    /* Le chrono : juste sous la série en saisie, juste au-dessus de la série 2. */
    const slot = restSlot();
    expect(slot.previousElementSibling?.contains(save)).toBe(true);
    expect(slot.nextElementSibling?.textContent).toMatch(/Retirer/);  /* La série 2 est à venir : elle se retire (29/12/2026). */
    /* Deux commandes seulement : −30 s et +30 s ; ni « Passer » ni « Démarrer la série suivante ». */
    expect(within(slot).getAllByRole("button").map((button) => button.getAttribute("aria-label"))).toEqual(["Réduire le repos de 30 secondes", "Prolonger le repos de 30 secondes"]);
    expect(screen.queryByText("Démarrer la série suivante")).toBeNull();
    expect(document.querySelector(".rest-bar")).toBeNull();
    expect(slot.querySelector(".rest-card__next-line")).toBeNull();

    fireEvent.click(save);
    await waitFor(async () => expect(seriesOf(await stored(), "a", 0).status).toBe("completed"), { timeout: 5000 });
    const after = await stored();
    /* Même repos, même départ : le chrono continue. */
    expect(after.activeRest).toEqual(restBefore);
    expect(seriesOf(after, "a", 0).completedAt! >= seriesOf(after, "a", 0).endedAt!).toBe(true);
    /* Toujours un seul chrono, toujours sous la série 1 et au-dessus de la série 2, qui attend son « Série terminée ». */
    await waitFor(() => expect(restSlot().nextElementSibling?.querySelector(".wseries__end")).not.toBeNull(), { timeout: 5000 });

    /* « +30 s » prolonge le décompte en cours. */
    fireEvent.click(within(restSlot()).getByRole("button", { name: "Prolonger le repos de 30 secondes" }));
    await waitFor(async () => expect((await stored()).activeRest?.adjustmentSec).toBe(30), { timeout: 5000 });

    /* Série 2 terminée : nouveau décompte, sous la série 2 ; le repos de la série 1 n'affiche aucun « repos réel ». */
    fireEvent.click(restSlot().nextElementSibling!.querySelector(".wseries__end")!);
    await waitFor(async () => expect((await stored()).activeRest?.afterEntryId).toBe("a-s2"), { timeout: 5000 });
    expect(seriesOf(await stored(), "a", 0)).toMatchObject({ restUnmeasured: true });
    expect(seriesOf(await stored(), "a", 0).actualRestAfterSec).toBeUndefined();
    expect(screen.queryByText(/Repos réel|non mesuré/)).toBeNull();
    expect(document.querySelectorAll(".wseries__rest-slot")).toHaveLength(1);
  }, 20000);

  it("double appui sur « Série terminée » : un seul repos", async () => {
    await seedWorkout();
    renderLive();
    const button = await screen.findByRole("button", { name: /Série terminée/ }, { timeout: 5000 });
    fireEvent.click(button);
    fireEvent.click(button);
    await screen.findByRole("button", { name: "Enregistrer la série 1" }, { timeout: 5000 });
    const first = (await stored()).activeRest!;
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect((await stored()).activeRest).toEqual(first);
    expect(document.querySelectorAll(".wseries__rest-slot")).toHaveLength(1);
  }, 20000);

  it("saisie non enregistrée retrouvée après un rechargement, chrono recalculé depuis la fin de série", async () => {
    await seedWorkout();
    const first = renderLive();
    fireEvent.click(await screen.findByRole("button", { name: /Série terminée/ }, { timeout: 5000 }));
    await screen.findByRole("button", { name: "Enregistrer la série 1" }, { timeout: 5000 });
    fireEvent.change(screen.getByLabelText("Reps"), { target: { value: "7" } });
    const rest = (await stored()).activeRest!;
    first.unmount();

    renderLive();
    await screen.findByRole("button", { name: "Enregistrer la série 1" }, { timeout: 5000 });
    expect((screen.getByLabelText("Reps") as HTMLInputElement).value).toBe("7");
    expect((await stored()).activeRest).toEqual(rest);
    fireEvent.click(screen.getByRole("button", { name: "Enregistrer la série 1" }));
    await waitFor(async () => expect(seriesOf(await stored(), "a", 0).reps).toBe(7), { timeout: 5000 });
    expect(Object.keys(localStorage).filter((key) => key.startsWith("coach-jm:series-draft:"))).toEqual([]);
  }, 20000);

  it("dernière série : repos prévu conservé ; après « Enregistrer », le chrono passe au-dessus de la série 1 de l'exercice suivant, avec « Ensuite »", async () => {
    await seedWorkout(1);
    renderLive();
    fireEvent.click(await screen.findByRole("button", { name: /Série terminée/ }, { timeout: 5000 }));
    const save = await screen.findByRole("button", { name: "Enregistrer la série 1" }, { timeout: 5000 });
    expect((await stored()).activeRest).toMatchObject({ plannedDurationSec: 120 });
    /* « Ensuite » annonce l'exercice suivant, jamais la série encore en saisie. */
    const [, second] = await exercises();
    expect(restSlot().querySelector(".rest-card__next-line")?.textContent).toContain(second!.name);
    fireEvent.click(save);
    await waitFor(async () => expect((await stored()).currentBlockId).toBe("b"), { timeout: 5000 });
    await waitFor(() => expect(restSlot().nextElementSibling?.querySelector(".wseries__end")).not.toBeNull(), { timeout: 5000 });
    /* Déjà au-dessus de la série suivante : pas de « Ensuite » en double. */
    expect(restSlot().querySelector(".rest-card__next-line")).toBeNull();
    /* Dans la carte du second exercice, au-dessus de sa première série. */
    const cards = [...document.querySelectorAll<HTMLElement>(".wblock")];
    expect(cards.findIndex((card) => card.contains(restSlot()))).toBe(1);
    expect(restSlot().parentElement?.querySelector(".wseries__row:not(.wseries__head)")).toBe(restSlot().nextElementSibling);
    expect((await stored()).activeRest).toMatchObject({ afterBlockId: "a", afterEntryId: "a-s1" });
  }, 20000);
});

describe("Retirer une série pas encore faite, à l'écran (29/12/2026)", () => {
  it("la série 3 à venir se retire d'un geste ; il reste 2 séries", async () => {
    await seedWorkout(3);
    renderLive();

    fireEvent.click(await screen.findByRole("button", { name: "Retirer la série 3" }, { timeout: 5000 }));
    await waitFor(async () => expect((await stored()).blocks[0]!.kind === "exercise" && (await stored()).blocks.find((item) => item.id === "a")).toMatchObject({ series: [{ id: "a-s1" }, { id: "a-s2" }] }), { timeout: 5000 });
    expect(screen.queryByRole("button", { name: "Retirer la série 3" })).toBeNull();
    /* La série en cours se retire aussi, tant qu'elle n'est pas terminée. */
    expect(screen.getByRole("button", { name: "Retirer la série 1" })).toBeTruthy();
  }, 20_000);
});
