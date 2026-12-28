import { useEffect, useState } from "react";
import type { Id, SessionTemplate } from "../../domain";
import { fillOutsideGymFrom, outsideGymBases } from "./outsideGymStart";

/**
 * Séance hors Fitness Park encore vide : partir de Muscu A, B, C ou D
 * (copie des exercices, sans charges proposées), ou ajouter ses exercices
 * un par un.
 */
export function OutsideGymStartCard({ workoutId, onFilled }: { workoutId: Id; onFilled: () => void }) {
  const [bases, setBases] = useState<SessionTemplate[]>([]);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void outsideGymBases().then((items) => {
      if (!cancelled) setBases(items);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  async function choose(templateId: Id) {
    setBusy(true);
    setError(undefined);
    try {
      await fillOutsideGymFrom(workoutId, templateId);
      onFilled();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Copie impossible");
      setBusy(false);
    }
  }

  return (
    <div className="workout__empty outside-gym-start">
      <h2>Partir de…</h2>
      <p>Les exercices de la séance choisie, sans charges proposées. Tu adaptes aux machines sur place.</p>
      <div className="outside-gym-start__choices">
        {bases.map((template) => (
          <button key={template.id} type="button" className="outside-gym-start__choice" disabled={busy} onClick={() => void choose(template.id)}>
            {template.name}
          </button>
        ))}
      </div>
      <p className="outside-gym-start__empty">Ou ajoute tes exercices un par un, avec le bouton en bas.</p>
      {error && <p className="workout__message workout__message--error">{error}</p>}
    </div>
  );
}
